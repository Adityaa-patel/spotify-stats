import { createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { config } from "./config";
import {
  addLoved,
  addShout,
  countLoved,
  follow,
  followCounts,
  getPlays,
  getUser,
  getUserBySpotifyId,
  insertPlays,
  isFollowing,
  leaderboard,
  listFollowing,
  listLovedIds,
  listShouts,
  listUsers,
  unfollow,
  type LeaderboardMetric,
} from "./db";
import { summarizeHistory, weeklyChart } from "./history";
import { compareTaste } from "./social";
import { listeningAge, obscurity, topGenre } from "./stats";
import {
  getRecent,
  getTop,
  NotLinkedError,
  recentToPlayRows,
  SpotifyApiError,
} from "./spotify";
import type { Range, UserRow } from "./types";

class ApiError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const RANGES = new Set<Range>(["short_term", "medium_term", "long_term"]);
const METRICS = new Set<LeaderboardMetric>(["scrobbles", "hours", "loved"]);

const tokenCache = new Map<string, { spotifyId: string; name: string; expiresAt: number }>();
const negativeTokenCache = new Map<string, number>();
const verifyInFlight = new Map<
  string,
  Promise<{ spotifyId: string; name: string }>
>();
const rateLimits = new Map<string, { count: number; resetAt: number }>();
const authAttempts = new Map<string, { count: number; resetAt: number }>();

const VERIFY_TTL_MS = 60_000;
const NEGATIVE_TTL_MS = 60_000;

function checkWindow(
  buckets: Map<string, { count: number; resetAt: number }>,
  key: string,
  limit: number,
  windowMs: number,
  message: string
): void {
  const now = Date.now();
  const entry = buckets.get(key);
  if (!entry || entry.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
  } else if (entry.count >= limit) {
    throw new ApiError(message, 429);
  } else {
    entry.count += 1;
  }
  if (buckets.size > 1000) {
    for (const [name, value] of buckets) {
      if (value.resetAt <= now) buckets.delete(name);
    }
  }
}

function applyCors(request: IncomingMessage, response: ServerResponse): void {
  const origin = request.headers.origin;
  if (typeof origin !== "string") return;
  response.setHeader("Vary", "Origin");
  if (config.webOrigins.includes(origin)) {
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    response.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
    response.setHeader("Access-Control-Max-Age", "600");
  }
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
  });
  response.end(JSON.stringify(body));
}

async function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > 4096) throw new ApiError("Body is too large.", 413);
    chunks.push(buffer);
  }
  if (!size) return {};
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new ApiError("Body must be a JSON object.", 400);
    }
    return parsed as Record<string, unknown>;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError("Body is not valid JSON.", 400);
  }
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

async function verifySpotifyToken(token: string): Promise<{ spotifyId: string; name: string }> {
  const hash = hashToken(token);
  const cached = tokenCache.get(hash);
  if (cached && cached.expiresAt > Date.now()) {
    return { spotifyId: cached.spotifyId, name: cached.name };
  }

  const negativeUntil = negativeTokenCache.get(hash);
  if (negativeUntil && negativeUntil > Date.now()) {
    throw new ApiError("Spotify session expired.", 401);
  }

  const inFlight = verifyInFlight.get(hash);
  if (inFlight) return inFlight;

  const task = (async (): Promise<{ spotifyId: string; name: string }> => {
    const response = await fetch("https://api.spotify.com/v1/me", {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 401) {
      // Remember bogus tokens briefly so a flood of random Bearer values
      // cannot turn this endpoint into an unauthenticated Spotify proxy.
      negativeTokenCache.set(hash, Date.now() + NEGATIVE_TTL_MS);
      throw new ApiError("Spotify session expired.", 401);
    }
    if (response.status === 429) {
      throw new ApiError("Spotify is rate limited right now. Try again shortly.", 429);
    }
    if (!response.ok) throw new ApiError("Could not verify the Spotify token.", 503);

    const data = (await response.json()) as { id: string; display_name?: string };
    const name = data.display_name?.trim() || "Spotify listener";
    negativeTokenCache.delete(hash);
    tokenCache.set(hash, { spotifyId: data.id, name, expiresAt: Date.now() + VERIFY_TTL_MS });
    if (tokenCache.size > 500) {
      const oldest = tokenCache.keys().next().value;
      if (oldest) tokenCache.delete(oldest);
    }
    return { spotifyId: data.id, name };
  })().finally(() => {
    verifyInFlight.delete(hash);
  });

  verifyInFlight.set(hash, task);
  return task;
}

function checkRate(spotifyId: string): void {
  checkWindow(rateLimits, spotifyId, 60, 60_000, "Too many requests. Slow down for a minute.");
}

function rangeFrom(url: URL): Range {
  const value = url.searchParams.get("range");
  if (value === null) return "medium_term";
  if (!RANGES.has(value as Range)) throw new ApiError("Invalid range.", 400);
  return value as Range;
}

function metricFrom(url: URL): LeaderboardMetric {
  const value = url.searchParams.get("metric");
  if (value === null) return "scrobbles";
  if (!METRICS.has(value as LeaderboardMetric)) throw new ApiError("Invalid metric.", 400);
  return value as LeaderboardMetric;
}

function pathParam(url: URL, prefix: string): string {
  const raw = url.pathname.slice(prefix.length);
  try {
    return decodeURIComponent(raw);
  } catch {
    throw new ApiError("Malformed user id.", 400);
  }
}

async function profileFor(user: UserRow, range: Range) {
  let top: Awaited<ReturnType<typeof getTop>> = { tracks: [], artists: [] };
  try {
    top = await getTop(user.discordId, range);
  } catch {
    /* history and social data still work when their token is stale */
  }

  const summary = summarizeHistory(getPlays(user.discordId), range);
  const counts = followCounts(user.discordId);
  const score = obscurity(top.tracks);
  const shouts = listShouts(user.discordId, 3).map((shout) => ({
    authorName: getUser(shout.authorId)?.displayName ?? "Unknown listener",
    message: shout.message,
    createdAt: shout.createdAt,
  }));

  return {
    linked: true as const,
    discordId: user.discordId,
    name: user.displayName,
    range,
    topArtist: top.artists[0]?.name ?? "n/a",
    topTrack: top.tracks[0]?.name ?? "n/a",
    genre: topGenre(top.artists),
    age: listeningAge(top.tracks),
    obscurity: score.score,
    obscurityLabel: score.label,
    plays: summary.plays,
    hoursMilliseconds: summary.hoursMilliseconds,
    currentStreak: summary.currentStreak,
    longestStreak: summary.longestStreak,
    peakHour: summary.peakHour,
    lateNightPlays: summary.lateNightPlays,
    followers: counts.followers,
    following: counts.following,
    loved: countLoved(user.discordId),
    shouts,
    albums: summary.albums.map((album) => ({
      name: album.name,
      artist: album.artist,
      count: album.count,
      image: album.image,
    })),
    onRepeat: summary.onRepeat
      ? {
          name: summary.onRepeat.play.name,
          artist: summary.onRepeat.play.artist,
          count: summary.onRepeat.count,
        }
      : null,
    topArtists: top.artists.slice(0, 5).map((artist) => ({
      name: artist.name,
      url: artist.url,
      image: artist.image,
    })),
    topTracks: top.tracks.slice(0, 5).map((track) => ({
      name: track.name,
      artist: track.artist,
      url: track.url,
      image: track.image,
    })),
  };
}

export async function handleSocialApi(
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
  verifiedIdentity?: { spotifyId: string; name: string }
): Promise<void> {
  applyCors(request, response);

  if (request.method === "OPTIONS") {
    response.writeHead(204);
    response.end();
    return;
  }

  try {
    let identity = verifiedIdentity;
    if (!identity) {
      const header = request.headers.authorization ?? "";
      if (!header.toLowerCase().startsWith("bearer ")) {
        throw new ApiError("Missing Spotify token.", 401);
      }
      const token = header.slice(7).trim();
      if (!token) throw new ApiError("Missing Spotify token.", 401);

      // Pre-auth budget per IP, checked before any upstream Spotify call, so
      // random-token floods cannot use this endpoint as a proxy.
      checkWindow(
        authAttempts,
        request.socket.remoteAddress ?? "unknown",
        300,
        60_000,
        "Too many sign-in attempts. Slow down for a minute."
      );

      identity = await verifySpotifyToken(token);
    }
    checkRate(identity.spotifyId);
    const self = getUserBySpotifyId(identity.spotifyId);

    if (url.pathname === "/api/social/me" && request.method === "GET") {
      if (!self) {
        sendJson(response, 200, { linked: false, spotifyName: identity.name });
        return;
      }
      sendJson(response, 200, { ...(await profileFor(self, rangeFrom(url))), isSelf: true });
      return;
    }

    if (url.pathname === "/api/social/leaderboard" && request.method === "GET") {
      // Any valid Spotify token is not enough to list linked users.
      if (!self) throw new ApiError("This Spotify account is not linked in Discord yet.", 403);
      const metric = metricFrom(url);
      const rows = leaderboard(metric, 10).map((row) => ({
        name: getUser(row.discordId)?.displayName ?? "Unknown listener",
        value: row.value,
      }));
      sendJson(response, 200, { metric, rows });
      return;
    }

    if (url.pathname === "/api/social/users" && request.method === "GET") {
      if (!self) throw new ApiError("This Spotify account is not linked in Discord yet.", 403);
      const following = new Set(listFollowing(self.discordId));
      const users = listUsers().map((user) => ({
        discordId: user.discordId,
        displayName: user.displayName,
        following: following.has(user.discordId),
        isSelf: Boolean(self && self.discordId === user.discordId),
      }));
      sendJson(response, 200, { users });
      return;
    }

    if (url.pathname.startsWith("/api/social/profile/") && request.method === "GET") {
      const targetId = pathParam(url, "/api/social/profile/");
      if (!targetId) throw new ApiError("Missing user id.", 400);
      if (!self) throw new ApiError("This Spotify account is not linked in Discord yet.", 403);
      const target = getUser(targetId);
      if (!target) throw new ApiError("That user is not linked.", 404);

      const profile = await profileFor(target, rangeFrom(url));
      sendJson(response, 200, {
        ...profile,
        isSelf: self.discordId === target.discordId,
        isFollowing: isFollowing(self.discordId, target.discordId),
      });
      return;
    }

    if (url.pathname.startsWith("/api/social/follow/") && request.method === "POST") {
      const targetId = pathParam(url, "/api/social/follow/");
      if (!self) throw new ApiError("This Spotify account is not linked in Discord yet.", 403);
      if (!targetId || targetId === self.discordId) throw new ApiError("Invalid follow target.", 400);
      if (!getUser(targetId)) throw new ApiError("That user is not linked.", 404);
      follow(self.discordId, targetId);
      sendJson(response, 200, { following: true });
      return;
    }

    if (url.pathname.startsWith("/api/social/unfollow/") && request.method === "POST") {
      const targetId = pathParam(url, "/api/social/unfollow/");
      if (!self) throw new ApiError("This Spotify account is not linked in Discord yet.", 403);
      if (!targetId || targetId === self.discordId) throw new ApiError("Invalid follow target.", 400);
      unfollow(self.discordId, targetId);
      sendJson(response, 200, { following: false });
      return;
    }

    if (url.pathname.startsWith("/api/social/shout/") && request.method === "POST") {
      const targetId = pathParam(url, "/api/social/shout/");
      if (!self) throw new ApiError("This Spotify account is not linked in Discord yet.", 403);
      if (!targetId || targetId === self.discordId) throw new ApiError("Invalid shout target.", 400);
      const target = getUser(targetId);
      if (!target) throw new ApiError("That user is not linked.", 404);

      const body = await readJson(request);
      const message = typeof body.message === "string" ? body.message.trim() : "";
      if (!message || message.length > 140) {
        throw new ApiError("Message must be between 1 and 140 characters.", 400);
      }
      addShout(targetId, self.discordId, message);
      sendJson(response, 200, { ok: true });
      return;
    }

    if (url.pathname === "/api/social/weekly" && request.method === "GET") {
      if (!self) throw new ApiError("This Spotify account is not linked in Discord yet.", 403);
      try {
        const recent = await getRecent(self.discordId);
        insertPlays(self.discordId, recentToPlayRows(recent));
      } catch {
        /* keep the stored chart */
      }
      sendJson(response, 200, { chart: weeklyChart(getPlays(self.discordId)) });
      return;
    }

    if (url.pathname === "/api/social/recent" && request.method === "GET") {
      if (!self) throw new ApiError("This Spotify account is not linked in Discord yet.", 403);
      const recent = await getRecent(self.discordId);
      insertPlays(self.discordId, recentToPlayRows(recent));
      const loved = listLovedIds(self.discordId);
      sendJson(response, 200, {
        recent: recent.map(({ track, playedAt }) => ({
          playedAt,
          loved: loved.has(track.id),
          track: {
            id: track.id,
            name: track.name,
            artist: track.artist,
            album: track.album,
            image: track.image,
            url: track.url,
            durationMs: track.durationMs,
            releaseYear: track.releaseYear,
          },
        })),
      });
      return;
    }

    if (url.pathname === "/api/social/love" && request.method === "POST") {
      if (!self) throw new ApiError("This Spotify account is not linked in Discord yet.", 403);
      const body = await readJson(request);
      const trackId = typeof body.trackId === "string" ? body.trackId : "";
      if (!trackId) throw new ApiError("Missing trackId.", 400);

      const recent = await getRecent(self.discordId);
      const match = recent.find((entry) => entry.track.id === trackId);
      if (!match) throw new ApiError("That track is not in your recent plays.", 404);

      addLoved(self.discordId, {
        trackId: match.track.id,
        name: match.track.name,
        artist: match.track.artist,
        album: match.track.album,
        image: match.track.image,
        url: match.track.url,
      });
      sendJson(response, 200, { loved: true });
      return;
    }

    if (url.pathname.startsWith("/api/social/compare/") && request.method === "GET") {
      const targetId = pathParam(url, "/api/social/compare/");
      if (!targetId) throw new ApiError("Missing user id.", 400);

      if (!self) throw new ApiError("This Spotify account is not linked in Discord yet.", 403);
      const target = getUser(targetId);
      if (!target) throw new ApiError("That user is not linked.", 404);

      const range = rangeFrom(url);
      const [selfTop, targetTop] = await Promise.all([
        getTop(self.discordId, range),
        getTop(target.discordId, range),
      ]);
      const result = compareTaste(
        { artists: selfTop.artists, tracks: selfTop.tracks },
        { artists: targetTop.artists, tracks: targetTop.tracks }
      );
      sendJson(response, 200, {
        range,
        target: { discordId: target.discordId, name: target.displayName },
        ...result,
      });
      return;
    }

    sendJson(response, 404, { error: "Unknown endpoint." });
  } catch (error) {
    if (error instanceof ApiError) {
      sendJson(response, error.status, { error: error.message });
      return;
    }
    if (error instanceof NotLinkedError) {
      sendJson(response, 403, { error: error.message });
      return;
    }
    if (error instanceof SpotifyApiError) {
      sendJson(response, error.status === 429 ? 429 : 502, { error: error.message });
      return;
    }
    console.error("[api] social request failed", error);
    sendJson(response, 500, { error: "Something went wrong." });
  }
}

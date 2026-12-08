import { createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { config } from "./config";
import {
  countLoved,
  followCounts,
  getPlays,
  getUser,
  getUserBySpotifyId,
  leaderboard,
  listShouts,
  listUsers,
  type LeaderboardMetric,
} from "./db";
import { summarizeHistory } from "./history";
import { compareTaste } from "./social";
import { listeningAge, obscurity, topGenre } from "./stats";
import { getTop } from "./spotify";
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
const rateLimits = new Map<string, { count: number; resetAt: number }>();

function applyCors(request: IncomingMessage, response: ServerResponse): void {
  const origin = request.headers.origin;
  if (typeof origin !== "string") return;
  response.setHeader("Vary", "Origin");
  if (config.webOrigins.includes(origin)) {
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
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

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

async function verifySpotifyToken(token: string): Promise<{ spotifyId: string; name: string }> {
  const hash = hashToken(token);
  const cached = tokenCache.get(hash);
  if (cached && cached.expiresAt > Date.now()) {
    return { spotifyId: cached.spotifyId, name: cached.name };
  }

  const response = await fetch("https://api.spotify.com/v1/me", {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 401) throw new ApiError("Spotify session expired.", 401);
  if (!response.ok) throw new ApiError("Could not verify the Spotify token.", 401);

  const data = (await response.json()) as { id: string; display_name?: string };
  const name = data.display_name?.trim() || "Spotify listener";
  tokenCache.set(hash, { spotifyId: data.id, name, expiresAt: Date.now() + 5 * 60_000 });
  if (tokenCache.size > 500) {
    const oldest = tokenCache.keys().next().value;
    if (oldest) tokenCache.delete(oldest);
  }
  return { spotifyId: data.id, name };
}

function checkRate(spotifyId: string): void {
  const now = Date.now();
  const entry = rateLimits.get(spotifyId);
  if (!entry || entry.resetAt <= now) {
    rateLimits.set(spotifyId, { count: 1, resetAt: now + 60_000 });
    return;
  }
  if (entry.count >= 60) throw new ApiError("Too many requests. Slow down for a minute.", 429);
  entry.count += 1;
}

function rangeFrom(url: URL): Range {
  const value = url.searchParams.get("range") ?? "medium_term";
  return RANGES.has(value as Range) ? (value as Range) : "medium_term";
}

function metricFrom(url: URL): LeaderboardMetric {
  const value = url.searchParams.get("metric") ?? "scrobbles";
  return METRICS.has(value as LeaderboardMetric) ? (value as LeaderboardMetric) : "scrobbles";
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
    followers: counts.followers,
    following: counts.following,
    loved: countLoved(user.discordId),
    shouts,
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
  url: URL
): Promise<void> {
  applyCors(request, response);

  if (request.method === "OPTIONS") {
    response.writeHead(204);
    response.end();
    return;
  }
  if (request.method !== "GET") {
    sendJson(response, 405, { error: "Use GET." });
    return;
  }

  try {
    const header = request.headers.authorization ?? "";
    if (!header.toLowerCase().startsWith("bearer ")) {
      throw new ApiError("Missing Spotify token.", 401);
    }
    const token = header.slice(7).trim();
    if (!token) throw new ApiError("Missing Spotify token.", 401);

    const identity = await verifySpotifyToken(token);
    checkRate(identity.spotifyId);

    if (url.pathname === "/api/social/me") {
      const user = getUserBySpotifyId(identity.spotifyId);
      if (!user) {
        sendJson(response, 200, { linked: false, spotifyName: identity.name });
        return;
      }
      sendJson(response, 200, await profileFor(user, rangeFrom(url)));
      return;
    }

    if (url.pathname === "/api/social/leaderboard") {
      const metric = metricFrom(url);
      const rows = leaderboard(metric, 10).map((row) => ({
        name: getUser(row.discordId)?.displayName ?? "Unknown listener",
        value: row.value,
      }));
      sendJson(response, 200, { metric, rows });
      return;
    }

    if (url.pathname === "/api/social/users") {
      const users = listUsers().map((user) => ({
        discordId: user.discordId,
        displayName: user.displayName,
      }));
      sendJson(response, 200, { users });
      return;
    }

    if (url.pathname.startsWith("/api/social/compare/")) {
      const targetId = decodeURIComponent(url.pathname.slice("/api/social/compare/".length));
      if (!targetId) throw new ApiError("Missing user id.", 400);

      const self = getUserBySpotifyId(identity.spotifyId);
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
    console.error("[api] social request failed", error);
    sendJson(response, 500, { error: "Something went wrong." });
  }
}

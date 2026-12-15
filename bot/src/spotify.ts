import { randomBytes } from "node:crypto";
import {
  config,
  spotifyConfigured,
  spotifyRedirectUri,
} from "./config";
import { createSealer } from "./crypto";
import {
  consumeState,
  createState,
  getUser,
  getUserBySpotifyId,
  linkUser,
  listSecrets,
  updateUserSecret,
} from "./db";
import type {
  Artist,
  PlayRow,
  Range,
  SpotifyProfile,
  Tokens,
  Track,
} from "./types";

const ACCOUNTS = "https://accounts.spotify.com";
const API = "https://api.spotify.com/v1";
const SCOPES = ["user-top-read", "user-read-recently-played", "user-read-private"];

const sealer = createSealer(config.tokenKey);
type CacheEntry =
  | { expiresAt: number; value: unknown }
  | { expiresAt: number; promise: Promise<unknown> };
const cache = new Map<string, CacheEntry>();

export class SpotifyApiError extends Error {
  status: number;
  retryAfter: number;

  constructor(message: string, status = 0, retryAfter = 0) {
    super(message);
    this.name = "SpotifyApiError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export class NotLinkedError extends Error {
  constructor(message = "Link your Spotify account first with /link.") {
    super(message);
    this.name = "NotLinkedError";
  }
}

function requireSpotifyConfig(): void {
  if (!spotifyConfigured()) {
    throw new SpotifyApiError(
      "Spotify is not configured on this bot. Set SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET and PUBLIC_BASE_URL.",
      0
    );
  }
}

export function buildAuthorizeUrl(discordId: string): string {
  requireSpotifyConfig();
  const state = randomBytes(24).toString("hex");
  createState(state, discordId, 10 * 60 * 1000);

  const params = new URLSearchParams({
    client_id: config.spotifyClientId,
    response_type: "code",
    redirect_uri: spotifyRedirectUri,
    scope: SCOPES.join(" "),
    state,
    show_dialog: "true",
  });

  return `${ACCOUNTS}/authorize?${params.toString()}`;
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}

function basicAuth(): string {
  return Buffer.from(`${config.spotifyClientId}:${config.spotifyClientSecret}`).toString("base64");
}

export async function requestTokens(body: Record<string, string>): Promise<Tokens> {
  const response = await fetch(`${ACCOUNTS}/api/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basicAuth()}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(body).toString(),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    let message = "Spotify rejected the token request.";
    try {
      const data = (await response.json()) as { error_description?: string };
      if (data.error_description) message = data.error_description;
    } catch {
      /* keep the generic message */
    }
    throw new SpotifyApiError(message, response.status);
  }

  const data = (await response.json()) as TokenResponse;
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? null,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
}

export async function fetchProfile(accessToken: string): Promise<SpotifyProfile> {
  const response = await fetch(`${API}/me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    let message = "Could not read the Spotify profile.";
    try {
      const data = (await response.json()) as { error?: { message?: string } };
      if (data.error?.message) message = data.error.message;
    } catch {
      /* keep the generic message */
    }
    throw new SpotifyApiError(message, response.status);
  }

  const data = (await response.json()) as {
    id: string;
    display_name?: string;
    images?: Array<{ url: string }>;
  };

  return {
    id: data.id,
    displayName: data.display_name?.trim() || "Spotify listener",
    image: data.images?.[0]?.url ?? null,
  };
}

export async function completeLink(code: string, state: string): Promise<SpotifyProfile> {
  requireSpotifyConfig();
  const discordId = consumeState(state);
  if (!discordId) throw new SpotifyApiError("This link expired. Run /link again.", 400);

  const tokens = await requestTokens({
    grant_type: "authorization_code",
    code,
    redirect_uri: spotifyRedirectUri,
  });

  const profile = await fetchProfile(tokens.accessToken);

  const clash = getUserBySpotifyId(profile.id);
  if (clash && clash.discordId !== discordId) {
    throw new SpotifyApiError(
      "That Spotify account is already linked to a different Discord account.",
      409
    );
  }

  const existing = getUser(discordId);
  // Keep Discord-level social data, but do not mix two Spotify accounts'
  // plays. Clear + upsert run in one transaction (linkUser). The clash
  // check above happens first, so a refused link never wipes history.
  linkUser(
    discordId,
    profile.id,
    profile.displayName,
    sealer.seal(tokens),
    Boolean(existing && existing.spotifyId !== profile.id)
  );
  clearCache(discordId);
  return profile;
}

/** Consume (invalidate) a pending link state without completing it. */
export function discardState(state: string): void {
  consumeState(state);
}

/** Re-seal any legacy plain-text secrets now that a TOKEN_KEY is set.
 *  Returns how many rows were migrated. Safe to run on every startup. */
export function migratePlainSecrets(): number {
  if (!sealer.hasKey) return 0;
  let migrated = 0;
  for (const { discordId, secret } of listSecrets()) {
    if (!secret.startsWith("plain:")) continue;
    const resealed = sealer.reseal(secret);
    if (resealed && resealed !== secret && updateUserSecret(discordId, secret, resealed)) {
      migrated += 1;
    }
  }
  return migrated;
}

export function clearCache(discordId: string): void {
  for (const key of [...cache.keys()]) {
    if (key.startsWith(`${discordId}:`)) cache.delete(key);
  }
}

const refreshInFlight = new Map<string, Promise<Tokens>>();

/** Single-flight refresh per user, saved compare-and-swap style: concurrent
 *  commands (or /top's parallel tracks+artists) share one token request, and
 *  the result is only written back if the stored secret is still the one we
 *  refreshed from — an unlink/relink in between wins. */
function refreshTokensFor(user: { discordId: string; spotifyId: string; secret: string }, tokens: Tokens): Promise<Tokens> {
  const existing = refreshInFlight.get(user.discordId);
  if (existing) return existing;

  const task = (async (): Promise<Tokens> => {
    const refreshed = await requestTokens({
      grant_type: "refresh_token",
      refresh_token: tokens.refreshToken as string,
    });
    const next: Tokens = {
      ...refreshed,
      refreshToken: refreshed.refreshToken ?? tokens.refreshToken,
    };

    if (updateUserSecret(user.discordId, user.secret, sealer.seal(next))) {
      return next;
    }

    // Secret changed under us. Same Spotify account (a parallel refresh by
    // another path) is fine to adopt; a different account is not ours.
    const current = getUser(user.discordId);
    if (!current || current.spotifyId !== user.spotifyId) {
      throw new NotLinkedError("Spotify session expired. Run /link again.");
    }
    const currentTokens = sealer.open<Tokens>(current.secret);
    if (currentTokens && Date.now() < currentTokens.expiresAt - 60_000) return currentTokens;
    return next;
  })().finally(() => {
    refreshInFlight.delete(user.discordId);
  });

  refreshInFlight.set(user.discordId, task);
  return task;
}

async function getTokens(discordId: string): Promise<Tokens> {
  const user = getUser(discordId);
  if (!user) throw new NotLinkedError();

  const tokens = sealer.open<Tokens>(user.secret);
  if (!tokens) throw new NotLinkedError("Stored Spotify session could not be read. Run /link again.");

  if (Date.now() < tokens.expiresAt - 60_000) return tokens;
  if (!tokens.refreshToken) {
    throw new NotLinkedError("Spotify session expired. Run /link again.");
  }

  try {
    return await refreshTokensFor(user, tokens);
  } catch (error) {
    if (error instanceof SpotifyApiError) {
      if (error.message.toLowerCase().includes("invalid_client")) {
        throw new SpotifyApiError("Spotify client credentials are invalid.", 403);
      }
      throw new NotLinkedError("Spotify session expired. Run /link again.");
    }
    throw error;
  }
}

async function spotifyFetch<T>(discordId: string, path: string): Promise<T> {
  const tokens = await getTokens(discordId);
  const response = await fetch(`${API}${path}`, {
    headers: { Authorization: `Bearer ${tokens.accessToken}` },
    signal: AbortSignal.timeout(15_000),
  });

  if (response.status === 401) {
    throw new NotLinkedError("Spotify session expired. Run /link again.");
  }
  if (response.status === 429) {
    const retryAfter = Number(response.headers.get("retry-after") ?? "2");
    throw new SpotifyApiError(
      `Spotify rate limit hit. Try again in ${retryAfter}s.`,
      429,
      Number.isFinite(retryAfter) ? retryAfter : 2
    );
  }
  if (!response.ok) {
    let message = `Spotify returned ${response.status}.`;
    try {
      const data = (await response.json()) as { error?: { message?: string } };
      if (data.error?.message) message = data.error.message;
    } catch {
      /* keep the status message */
    }
    throw new SpotifyApiError(message, response.status);
  }

  return (await response.json()) as T;
}

/* ---------------------------------------------------------------- mapping */

interface ApiImage {
  url: string;
}

interface ApiArtist {
  id: string;
  name: string;
  images?: ApiImage[];
  genres?: string[];
  popularity?: number;
  external_urls?: { spotify?: string };
}

interface ApiTrack {
  id: string;
  name: string;
  artists: ApiArtist[];
  album: { name: string; images?: ApiImage[]; release_date?: string };
  popularity?: number;
  duration_ms?: number;
  external_urls?: { spotify?: string };
  preview_url: string | null;
}

interface TopTracks {
  items: ApiTrack[];
}

interface TopArtists {
  items: ApiArtist[];
}

interface SearchArtists {
  artists?: { items?: ApiArtist[] };
}

interface RecentResponse {
  items: Array<{ track: ApiTrack; played_at: string }>;
}

const imageOf = (images?: ApiImage[]): string | null => images?.[0]?.url ?? null;

function yearOf(value?: string): number | null {
  if (!value) return null;
  const year = Number.parseInt(value.slice(0, 4), 10);
  return Number.isFinite(year) ? year : null;
}

function normalizeTrack(track: ApiTrack): Track {
  return {
    id: track.id,
    name: track.name,
    artist: track.artists[0]?.name ?? "Unknown artist",
    artistId: track.artists[0]?.id ?? "unknown",
    album: track.album.name,
    image: imageOf(track.album.images),
    url: spotifyUrl(track.external_urls?.spotify, `https://open.spotify.com/track/${track.id}`),
    releaseYear: yearOf(track.album.release_date),
    durationMs: track.duration_ms ?? 0,
    popularity: track.popularity ?? 0,
  };
}

function normalizeArtist(artist: ApiArtist): Artist {
  return {
    id: artist.id,
    name: artist.name,
    image: imageOf(artist.images),
    url: spotifyUrl(artist.external_urls?.spotify, `https://open.spotify.com/artist/${artist.id}`),
    genres: artist.genres ?? [],
    popularity: artist.popularity ?? 0,
  };
}

export interface TopData {
  tracks: Track[];
  artists: Artist[];
}

function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.expiresAt > Date.now()) {
    // Dedupe concurrent loads too, not just completed ones.
    return "value" in hit ? Promise.resolve(hit.value as T) : (hit.promise as Promise<T>);
  }

  const promise = load()
    .then((value) => {
      cache.set(key, { expiresAt: Date.now() + ttlMs, value });
      return value;
    })
    .catch((error: unknown) => {
      cache.delete(key);
      throw error;
    });
  cache.set(key, { expiresAt: Date.now() + ttlMs, promise });
  return promise;
}

const RANGES = new Set<string>(["short_term", "medium_term", "long_term"]);

function assertRange(range: Range): Range {
  if (!RANGES.has(range)) throw new SpotifyApiError("Invalid range.", 400);
  return range;
}

function spotifyUrl(value: string | undefined, fallback: string): string {
  if (value) {
    try {
      const parsed = new URL(value);
      if (parsed.protocol === "https:" && parsed.hostname === "open.spotify.com") return value;
    } catch {
      /* fall through to the constructed URL */
    }
  }
  return fallback;
}

export function getTop(discordId: string, range: Range): Promise<TopData> {
  const validRange = assertRange(range);
  return cached(`${discordId}:top:${validRange}`, 60_000, async () => {
    const [tracks, artists] = await Promise.all([
      spotifyFetch<TopTracks>(discordId, `/me/top/tracks?limit=50&time_range=${encodeURIComponent(validRange)}`),
      spotifyFetch<TopArtists>(discordId, `/me/top/artists?limit=50&time_range=${encodeURIComponent(validRange)}`),
    ]);

    return {
      tracks: tracks.items.map(normalizeTrack),
      artists: artists.items.map(normalizeArtist),
    };
  });
}

export interface RecentPlay {
  track: Track;
  playedAt: number;
}

export function getRecent(discordId: string): Promise<RecentPlay[]> {
  return cached(`${discordId}:recent`, 30_000, async () => {
    const data = await spotifyFetch<RecentResponse>(
      discordId,
      "/me/player/recently-played?limit=50"
    );
    return data.items.flatMap((item) => {
      const playedAt = Date.parse(item.played_at);
      return Number.isFinite(playedAt)
        ? [{ track: normalizeTrack(item.track), playedAt }]
        : [];
    });
  });
}

export function getProfile(discordId: string): Promise<SpotifyProfile> {
  return cached(`${discordId}:me`, 5 * 60_000, async () => {
    const data = await spotifyFetch<{
      id: string;
      display_name?: string;
      images?: ApiImage[];
    }>(discordId, "/me");

    return {
      id: data.id,
      displayName: data.display_name?.trim() || "Spotify listener",
      image: imageOf(data.images),
    };
  });
}

export function searchArtists(discordId: string, query: string, limit = 10): Promise<Artist[]> {
  // Keyed per user: the loader spends the caller's token, so one user's
  // cached results must never be served to another (possibly dead) token.
  return cached(`search:${discordId}:${query}:${limit}`, 5 * 60_000, async () => {
    const data = await spotifyFetch<SearchArtists>(
      discordId,
      `/search?type=artist&limit=${limit}&q=${encodeURIComponent(query)}`
    );
    return (data.artists?.items ?? []).map(normalizeArtist);
  });
}

export function recentToPlayRows(recent: RecentPlay[]): PlayRow[] {
  return recent.map(({ track, playedAt }) => ({
    trackId: track.id,
    playedAt,
    name: track.name,
    artist: track.artist,
    album: track.album,
    image: track.image,
    durationMs: track.durationMs,
    releaseYear: track.releaseYear,
  }));
}

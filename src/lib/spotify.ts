import type { Artist, AudioFeatures, Dataset, HistoryEntry, Range, Tokens, Track } from "../types";
import { yearOf } from "./format";
import { entryFromTrack, loadStoredHistory, mergeHistory, saveStoredHistory } from "./history";

const API_BASE = "https://api.spotify.com/v1";
const ACCOUNTS_BASE = "https://accounts.spotify.com";
const TOKEN_KEY = "spotify-stats:tokens";
const VERIFIER_KEY = "spotify-stats:verifier";
const STATE_KEY = "spotify-stats:state";
const CLIENT_KEY = "spotify-stats:client-id";
const REQUEST_TIMEOUT = 15_000;

const SCOPES = [
  "user-top-read",
  "user-read-recently-played",
  "user-read-private",
];

export class SpotifyError extends Error {
  status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = "SpotifyError";
    this.status = status;
  }
}

export function describeSpotifyError(error: unknown): string {
  if (!(error instanceof Error)) return "Something went wrong. Try again.";

  const message = error.message;
  const lower = message.toLowerCase();
  const status = error instanceof SpotifyError ? error.status : 0;

  if (lower.includes("invalid_client")) {
    return "Spotify rejected the client ID. Check it in the login setup.";
  }
  if (lower.includes("redirect_uri")) {
    return "The redirect URI does not match the one registered in the Spotify app.";
  }
  if (lower.includes("invalid_grant") || lower.includes("expired")) {
    return "Spotify sign-in expired. Start the login again.";
  }
  if (lower.includes("access_denied")) {
    return "Spotify access was cancelled.";
  }
  if (
    status === 403 ||
    lower.includes("not registered") ||
    lower.includes("developer dashboard") ||
    lower.includes("allowlist")
  ) {
    return "Spotify refused this account. If the app is in Development Mode, add this user in the Spotify developer dashboard (25 people max).";
  }
  if (status === 401) {
    return "Your Spotify session expired. Connect again.";
  }
  return message || "Something went wrong. Try again.";
}

async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new SpotifyError("Spotify did not respond in time. Check your connection.", 0);
    }
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}

/* ------------------------------------------------------------------ config */

function storageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage may be unavailable; the session just won't persist */
  }
}

function storageRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

function sessionSet(key: string, value: string): void {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    throw new Error("Browser storage is unavailable. Enable storage or cookies to sign in.");
  }
}

function sessionGet(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

export function getClientId(): string {
  const stored = storageGet(CLIENT_KEY)?.trim();
  return stored || (import.meta.env.VITE_SPOTIFY_CLIENT_ID ?? "").trim();
}

export function setClientId(value: string): void {
  const trimmed = value.trim();
  if (trimmed) storageSet(CLIENT_KEY, trimmed);
  else storageRemove(CLIENT_KEY);
}

export function redirectUri(): string {
  return `${window.location.origin}/callback`;
}

export function isConfigured(): boolean {
  return getClientId().length > 0;
}

/* -------------------------------------------------------------------- auth */

function randomString(bytes = 48): string {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return Array.from(buffer, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function base64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function beginLogin(): Promise<void> {
  const clientId = getClientId();
  if (!clientId) {
    throw new Error("Add a Spotify client ID before connecting.");
  }
  if (!window.crypto?.subtle) {
    throw new Error("Spotify login needs HTTPS or localhost.");
  }

  const verifier = randomString();
  const state = randomString(16);
  sessionSet(VERIFIER_KEY, verifier);
  sessionSet(STATE_KEY, state);

  const challenge = base64Url(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))
  );

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirectUri(),
    code_challenge_method: "S256",
    code_challenge: challenge,
    state,
    scope: SCOPES.join(" "),
    show_dialog: "true",
  });

  window.location.assign(`${ACCOUNTS_BASE}/authorize?${params.toString()}`);
}

interface TokenPayload {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}

async function requestTokens(body: Record<string, string>): Promise<Tokens> {
  const response = await fetchWithTimeout(`${ACCOUNTS_BASE}/api/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
  });

  if (!response.ok) {
    let message = "Spotify rejected the login. Check the client ID and redirect URI.";
    try {
      const data = (await response.json()) as { error?: string; error_description?: string };
      const parts = [data.error, data.error_description].filter(Boolean);
      if (parts.length) message = parts.join(": ");
    } catch {
      /* keep the friendly default */
    }
    throw new SpotifyError(message, response.status);
  }

  const payload = (await response.json()) as TokenPayload;
  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token ?? null,
    expiresAt: Date.now() + payload.expires_in * 1000,
  };
}

function equalStrings(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) {
    diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return diff === 0;
}

export async function handleCallback(): Promise<boolean> {
  const params = new URLSearchParams(window.location.search);
  const error = params.get("error");
  const code = params.get("code");

  // The verifier is single-use: clear it on every path out, not just success,
  // so a failed exchange cannot leave a reusable code+verifier pair behind.
  const cleanup = (): void => {
    try {
      sessionStorage.removeItem(VERIFIER_KEY);
      sessionStorage.removeItem(STATE_KEY);
    } catch {
      /* ignore */
    }
  };

  if (error) {
    cleanup();
    throw new Error(
      error === "access_denied" ? "Spotify access was cancelled." : `Spotify login failed: ${error}`
    );
  }
  if (!code) return false;

  const verifier = sessionGet(VERIFIER_KEY);
  const expectedState = sessionGet(STATE_KEY);
  const state = params.get("state");

  if (!verifier || !expectedState || !state || !equalStrings(state, expectedState)) {
    cleanup();
    throw new Error("Login state did not match. Start the login again.");
  }

  try {
    const tokens = await requestTokens({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri(),
      client_id: getClientId(),
      code_verifier: verifier,
    });

    saveTokens(tokens);
    window.history.replaceState({}, "", "/");
    return true;
  } finally {
    cleanup();
  }
}

function saveTokens(tokens: Tokens): void {
  storageSet(TOKEN_KEY, JSON.stringify(tokens));
}

export function hasTokens(): boolean {
  const tokens = readTokens();
  return Boolean(tokens?.accessToken);
}

function readTokens(): Tokens | null {
  const raw = storageGet(TOKEN_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<Tokens>;
    if (!parsed.accessToken || !parsed.expiresAt) return null;
    return {
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken ?? null,
      expiresAt: parsed.expiresAt,
    };
  } catch {
    return null;
  }
}

let refreshInFlight: Promise<Tokens> | null = null;

async function refreshTokens(tokens: Tokens): Promise<Tokens> {
  if (!tokens.refreshToken) throw new SpotifyError("Your Spotify session expired.", 401);

  if (!refreshInFlight) {
    refreshInFlight = requestTokens({
      grant_type: "refresh_token",
      refresh_token: tokens.refreshToken,
      client_id: getClientId(),
    }).finally(() => {
      refreshInFlight = null;
    });
  }

  return refreshInFlight;
}

/** Only a 400/401 from the token endpoint means the grant is dead. Timeouts,
 *  DNS failures, 429s and 5xx are transient and must not delete a still-valid
 *  refresh token. */
function isFatalAuthError(error: unknown): boolean {
  return error instanceof SpotifyError && (error.status === 400 || error.status === 401);
}

/** Save only if storage still holds the refresh token we started from.
 *  Another tab may have rotated it meanwhile; overwriting would resurrect
 *  the dead token and lose the live one. */
function saveTokensIfUnchanged(expectedRefreshToken: string | null, next: Tokens): void {
  const current = readTokens();
  if (current && current.refreshToken !== expectedRefreshToken) return;
  saveTokens(next);
}

function logoutIfUnchanged(expectedRefreshToken: string | null): void {
  const current = readTokens();
  if (current && current.refreshToken !== expectedRefreshToken) return;
  storageRemove(TOKEN_KEY);
}

/** If another tab refreshed successfully while we were failing, prefer its
 *  tokens over erroring out. */
function freshStoredAccessToken(exceptRefreshToken: string | null): string | null {
  const stored = readTokens();
  if (!stored || stored.refreshToken === exceptRefreshToken) return null;
  return Date.now() < stored.expiresAt - 60_000 ? stored.accessToken : null;
}

export async function getAccessToken(options: { forceRefresh?: boolean } = {}): Promise<string> {
  const tokens = readTokens();
  if (!tokens) throw new SpotifyError("Connect Spotify to continue.", 401);

  if (!options.forceRefresh && Date.now() < tokens.expiresAt - 60_000) return tokens.accessToken;

  try {
    const refreshed = await refreshTokens(tokens);
    const next: Tokens = {
      ...refreshed,
      refreshToken: refreshed.refreshToken ?? tokens.refreshToken,
    };
    saveTokensIfUnchanged(tokens.refreshToken, next);
    return freshStoredAccessToken(tokens.refreshToken) ?? next.accessToken;
  } catch (error) {
    const otherTab = freshStoredAccessToken(tokens.refreshToken);
    if (otherTab) return otherTab;
    if (isFatalAuthError(error)) logoutIfUnchanged(tokens.refreshToken);
    throw error;
  }
}

export function logout(): void {
  storageRemove(TOKEN_KEY);
}

/* --------------------------------------------------------------------- api */

async function spotifyFetch<T>(path: string): Promise<T> {
  let token = await getAccessToken();
  let response = await fetchWithTimeout(`${API_BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (response.status === 401) {
    // Rejected despite the local expiry check (clock skew, revocation).
    // Force one refresh and retry once instead of destroying the session
    // on the first 401; getAccessToken logs out only on a fatal grant error.
    token = await getAccessToken({ forceRefresh: true });
    response = await fetchWithTimeout(`${API_BASE}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.status === 401) {
      throw new SpotifyError("Spotify session expired. Connect again.", 401);
    }
  }
  if (response.status === 429) {
    const retry = Number(response.headers.get("Retry-After") ?? "2");
    throw new SpotifyError(
      `Spotify rate limit hit. Try again in ${Number.isFinite(retry) ? retry : 2}s.`,
      429
    );
  }
  if (!response.ok) {
    let message = `Spotify request failed (${response.status}).`;
    try {
      const data = (await response.json()) as { error?: { message?: string } };
      if (data.error?.message) message = data.error.message;
    } catch {
      /* keep the status message */
    }
    throw new SpotifyError(message, response.status);
  }

  return (await response.json()) as T;
}

/* ---------------------------------------------------------------- mapping */

interface ApiImage {
  url: string;
  width?: number;
  height?: number;
}

interface ApiArtist {
  id: string;
  name: string;
  images?: ApiImage[];
  genres?: string[];
  popularity?: number;
  followers?: { total: number };
}

interface ApiTrack {
  id: string;
  name: string;
  artists: ApiArtist[];
  album: { name: string; images?: ApiImage[]; release_date?: string };
  popularity?: number;
  preview_url: string | null;
  duration_ms?: number;
}

interface TopTracks {
  items: ApiTrack[];
}

interface TopArtists {
  items: ApiArtist[];
}

interface RecentlyPlayed {
  items: Array<{ track: ApiTrack; played_at: string }>;
}

interface Profile {
  id: string;
  display_name?: string;
  images?: ApiImage[];
}

interface AudioFeaturesResponse {
  audio_features: Array<(AudioFeatures & { id: string }) | null>;
}

interface ArtistsResponse {
  artists: Array<ApiArtist | null>;
}

const imageUrl = (images?: ApiImage[]): string | null => images?.[0]?.url ?? null;

function toAudio(feature: AudioFeatures | null): AudioFeatures | null {
  if (!feature) return null;
  return {
    energy: feature.energy,
    danceability: feature.danceability,
    valence: feature.valence,
    acousticness: feature.acousticness,
    instrumentalness: feature.instrumentalness,
    speechiness: feature.speechiness,
    liveness: feature.liveness,
    tempo: feature.tempo,
  };
}

async function fetchAudioFeatures(
  ids: string[]
): Promise<{ features: Map<string, AudioFeatures>; available: boolean }> {
  const features = new Map<string, AudioFeatures>();
  let available = true;

  for (let index = 0; index < ids.length; index += 100) {
    const chunk = ids.slice(index, index + 100);
    try {
      const data = await spotifyFetch<AudioFeaturesResponse>(
        `/audio-features?ids=${chunk.join(",")}`
      );
      chunk.forEach((id, position) => {
        const feature = toAudio(data.audio_features?.[position] ?? null);
        if (feature) features.set(id, feature);
      });
    } catch (error) {
      if (error instanceof SpotifyError && (error.status === 403 || error.status === 404)) {
        // Spotify retired audio features for new apps; the UI falls back to
        // estimates derived from genres and release years.
        available = false;
        break;
      }
      throw error;
    }
  }

  return { features, available: available && features.size > 0 };
}

async function fetchArtists(ids: string[]): Promise<Map<string, ApiArtist>> {
  const found = new Map<string, ApiArtist>();
  for (let index = 0; index < ids.length; index += 50) {
    const chunk = ids.slice(index, index + 50);
    const data = await spotifyFetch<ArtistsResponse>(`/artists?ids=${chunk.join(",")}`);
    for (const artist of data.artists ?? []) {
      if (artist) found.set(artist.id, artist);
    }
  }
  return found;
}

function normalizeArtist(artist: ApiArtist): Artist {
  return {
    id: artist.id,
    name: artist.name,
    image: imageUrl(artist.images),
    popularity: artist.popularity ?? 0,
    followers: artist.followers?.total ?? 0,
    genres: artist.genres ?? [],
  };
}

export async function loadLiveDataset(): Promise<Dataset> {
  const [profile, shortTracks, shortArtists, mediumTracks, mediumArtists, longTracks, longArtists, recent] =
    await Promise.all([
      spotifyFetch<Profile>("/me"),
      spotifyFetch<TopTracks>("/me/top/tracks?limit=50&time_range=short_term"),
      spotifyFetch<TopArtists>("/me/top/artists?limit=50&time_range=short_term"),
      spotifyFetch<TopTracks>("/me/top/tracks?limit=50&time_range=medium_term"),
      spotifyFetch<TopArtists>("/me/top/artists?limit=50&time_range=medium_term"),
      spotifyFetch<TopTracks>("/me/top/tracks?limit=50&time_range=long_term"),
      spotifyFetch<TopArtists>("/me/top/artists?limit=50&time_range=long_term"),
      spotifyFetch<RecentlyPlayed>("/me/player/recently-played?limit=50"),
    ]);

  const artistMap = new Map<string, ApiArtist>();
  for (const artist of [...shortArtists.items, ...mediumArtists.items, ...longArtists.items]) {
    artistMap.set(artist.id, artist);
  }

  const shortTrackItems = shortTracks.items ?? [];
  const mediumTrackItems = mediumTracks.items ?? [];
  const longTrackItems = longTracks.items ?? [];
  const recentItems = recent.items ?? [];

  const missingArtistIds = new Set<string>();
  const allTrackLists = [shortTrackItems, mediumTrackItems, longTrackItems];
  for (const list of allTrackLists) {
    for (const track of list) {
      for (const artist of track.artists) {
        if (!artistMap.has(artist.id)) missingArtistIds.add(artist.id);
      }
    }
  }
  if (missingArtistIds.size > 0) {
    const extra = await fetchArtists([...missingArtistIds].slice(0, 100));
    for (const [id, artist] of extra) artistMap.set(id, artist);
  }

  const trackIds = new Set<string>();
  for (const list of allTrackLists) for (const track of list) trackIds.add(track.id);
  for (const item of recentItems) trackIds.add(item.track.id);

  const audio = await fetchAudioFeatures([...trackIds]);

  const normalizeTrack = (track: ApiTrack): Track => {
    const primary = track.artists[0];
    return {
      id: track.id,
      name: track.name,
      artist: primary?.name ?? "Unknown artist",
      artistId: primary?.id ?? "unknown",
      artists: track.artists.map((artist) => artist.name),
      album: track.album.name,
      image: imageUrl(track.album.images),
      releaseYear: yearOf(track.album.release_date),
      popularity: track.popularity ?? 0,
      previewUrl: track.preview_url ?? null,
      durationMs: track.duration_ms ?? 0,
      genres: primary ? artistMap.get(primary.id)?.genres ?? [] : [],
      audio: audio.features.get(track.id) ?? null,
    };
  };

  const ranges = {
    short_term: {
      tracks: shortTrackItems.map(normalizeTrack),
      artists: shortArtists.items.map(normalizeArtist),
    },
    medium_term: {
      tracks: mediumTrackItems.map(normalizeTrack),
      artists: mediumArtists.items.map(normalizeArtist),
    },
    long_term: {
      tracks: longTrackItems.map(normalizeTrack),
      artists: longArtists.items.map(normalizeArtist),
    },
  } satisfies Record<Range, { tracks: Track[]; artists: Artist[] }>;

  const plays = recentItems
    .map((item) => ({ trackId: item.track.id, at: Date.parse(item.played_at) }))
    .filter((play) => Number.isFinite(play.at));

  const recentEntries: HistoryEntry[] = recentItems.flatMap((item) => {
    const at = Date.parse(item.played_at);
    return Number.isFinite(at) ? [entryFromTrack(at, normalizeTrack(item.track))] : [];
  });
  const history = mergeHistory(loadStoredHistory(profile.id), recentEntries);
  saveStoredHistory(profile.id, history);

  return {
    mode: "live",
    user: {
      id: profile.id,
      name: profile.display_name?.trim() || "Spotify listener",
      image: imageUrl(profile.images),
    },
    ranges,
    plays,
    history,
    audioAvailable: audio.available,
    fetchedAt: Date.now(),
  };
}

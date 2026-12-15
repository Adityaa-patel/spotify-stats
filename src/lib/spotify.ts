import type { Artist, AudioFeatures, Dataset, HistoryEntry, Range, Track } from "../types";
import { yearOf } from "./format";
import { entryFromTrack, loadStoredHistory, mergeHistory, saveStoredHistory } from "./history";

const REQUEST_TIMEOUT = 15_000;
const SPOTIFY_PROXY = "/api/web/spotify";
const LEGACY_LOCAL_KEYS = [
  "spotify-stats:tokens",
  "spotify-stats:verifier",
  "spotify-stats:state",
  "spotify-stats:client-id",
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
    return "Spotify rejected the server's client credentials. Check SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET.";
  }
  if (lower.includes("redirect_uri")) {
    return "The redirect URI does not match the one registered in the Spotify app.";
  }
  if (lower.includes("invalid_grant") || lower.includes("expired")) {
    return "Spotify sign-in expired. Start the login again.";
  }
  if (lower.includes("access_denied") || lower.includes("cancelled")) {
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

export interface SessionInfo {
  authenticated: boolean;
  configured: boolean;
  redirectUri: string;
  spotifyName: string | null;
}

function fallbackSessionInfo(): SessionInfo {
  return {
    authenticated: false,
    configured: false,
    redirectUri: `${window.location.origin}/auth/web/callback`,
    spotifyName: null,
  };
}

/** Clear auth artifacts left by older versions that kept tokens in the
 *  browser. History stays (it is local data, not credentials). */
export function clearLegacyAuthStorage(): void {
  try {
    for (const key of LEGACY_LOCAL_KEYS) localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
  try {
    sessionStorage.removeItem("spotify-stats:verifier");
    sessionStorage.removeItem("spotify-stats:state");
  } catch {
    /* ignore */
  }
}

export async function fetchSessionInfo(): Promise<SessionInfo> {
  try {
    const response = await fetch("/api/web/session", {
      credentials: "same-origin",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return fallbackSessionInfo();
    const data = (await response.json()) as Partial<SessionInfo>;
    return {
      authenticated: Boolean(data.authenticated),
      configured: Boolean(data.configured),
      redirectUri:
        typeof data.redirectUri === "string" && data.redirectUri
          ? data.redirectUri
          : fallbackSessionInfo().redirectUri,
      spotifyName: typeof data.spotifyName === "string" ? data.spotifyName : null,
    };
  } catch {
    return fallbackSessionInfo();
  }
}

/** Start the server-side login flow. The server stores tokens and sets an
 *  HttpOnly cookie; nothing credential-like is written by this app. */
export function beginLogin(): void {
  window.location.assign("/auth/web/login");
}

export async function logout(): Promise<void> {
  try {
    await fetch("/api/web/logout", {
      method: "POST",
      credentials: "same-origin",
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    /* the local view is cleared regardless */
  }
}

async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string; message?: string };
    if (typeof data.error === "string" && data.error) return data.error;
    if (typeof data.message === "string" && data.message) return data.message;
  } catch {
    /* keep the fallback */
  }
  return fallback;
}

async function spotifyFetch<T>(path: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${SPOTIFY_PROXY}${path}`, {
      credentials: "same-origin",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    });
  } catch (error) {
    if (error instanceof DOMException && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new SpotifyError("The server did not respond in time. Check that it is running.", 0);
    }
    throw new SpotifyError("Could not reach the server. Check that it is running.", 0);
  }

  if (response.status === 401) {
    throw new SpotifyError("Spotify session expired. Connect again.", 401);
  }
  if (response.status === 429) {
    const message = await readErrorMessage(response, "Spotify rate limit hit. Try again shortly.");
    throw new SpotifyError(message, 429);
  }
  if (!response.ok) {
    const fallback = `Spotify request failed (${response.status}).`;
    throw new SpotifyError(await readErrorMessage(response, fallback), response.status);
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new SpotifyError("The server returned an unreadable response. Check that the bot server is running.", 502);
  }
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

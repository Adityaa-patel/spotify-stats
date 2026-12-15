import type { Range } from "../types";
import { getAccessToken } from "./spotify";

const rawBase = (import.meta.env.VITE_BOT_API_URL ?? "").replace(/\/+$/, "");

/** The access token is sent to this origin as a Bearer token, so plain HTTP
 *  is only acceptable on loopback. Anything else disables the Social tab
 *  instead of leaking the token in cleartext. */
function isSecureBotBase(value: string): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" ||
      url.hostname === "localhost" ||
      url.hostname === "127.0.0.1"
    );
  } catch {
    return false;
  }
}

const base = isSecureBotBase(rawBase) ? rawBase : "";

export function botApiConfigured(): boolean {
  return Boolean(base);
}

export class SocialApiError extends Error {
  status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = "SocialApiError";
    this.status = status;
  }
}

export interface SocialArtist {
  name: string;
  url: string;
  image: string | null;
}

export interface SocialTrack {
  name: string;
  artist: string;
  url: string;
  image: string | null;
}

export interface SocialShout {
  authorName: string;
  message: string;
  createdAt: number;
}

export interface SocialProfile {
  linked: true;
  discordId: string;
  name: string;
  range: Range;
  topArtist: string;
  topTrack: string;
  genre: string;
  age: number;
  obscurity: number;
  obscurityLabel: string;
  plays: number;
  hoursMilliseconds: number;
  currentStreak: number;
  longestStreak: number;
  peakHour: number;
  lateNightPlays: number;
  followers: number;
  following: number;
  loved: number;
  shouts: SocialShout[];
  albums: Array<{ name: string; artist: string; count: number; image: string | null }>;
  onRepeat: { name: string; artist: string; count: number } | null;
  topArtists: SocialArtist[];
  topTracks: SocialTrack[];
  isSelf?: boolean;
  isFollowing?: boolean;
}

export interface SocialUnlinked {
  linked: false;
  spotifyName: string;
}

export type SocialMe = SocialProfile | SocialUnlinked;

export interface LeaderboardRow {
  name: string;
  value: number;
}

export interface SocialUser {
  discordId: string;
  displayName: string;
  following: boolean;
  isSelf: boolean;
}

export interface SocialTrackRef {
  id: string;
  name: string;
  artist: string;
  album: string;
  image: string | null;
  url: string;
  durationMs: number;
  releaseYear: number | null;
}

export interface RecentPlay {
  playedAt: number;
  loved: boolean;
  track: SocialTrackRef;
}

export interface WeeklyChart {
  plays: number;
  hoursMilliseconds: number;
  previousPlays: number;
  delta: number | null;
  tracks: Array<{ trackId: string; name: string; artist: string; count: number }>;
  artists: Array<{ name: string; count: number }>;
  albums: Array<{ name: string; artist: string; count: number }>;
}

export interface Comparison {
  range: Range;
  target: { discordId: string; name: string };
  score: number;
  artistScore: number;
  trackScore: number;
  genreScore: number;
  sharedArtists: string[];
  sharedTracks: string[];
  sharedGenres: string[];
}

async function socialFetch<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  if (!base) throw new SocialApiError("The bot API URL is not configured.");

  // Prefer a freshly read token over the caller's possibly stale copy;
  // the passed token is only a fallback if storage is unavailable.
  let current = token;
  try {
    current = await getAccessToken();
  } catch {
    current = token;
  }
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await fetch(`${base}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${current}`,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(init.headers ?? {}),
      },
      signal: AbortSignal.timeout(15_000),
    });

    if (response.status === 401 && attempt === 0) {
      current = await getAccessToken();
      continue;
    }

    if (!response.ok) {
      let message = `The bot API returned ${response.status}.`;
      try {
        const data = (await response.json()) as { error?: string };
        if (data.error) message = data.error;
      } catch {
        /* keep the status message */
      }
      throw new SocialApiError(message, response.status);
    }

    return (await response.json()) as T;
  }

  throw new SocialApiError("Spotify session expired.");
}

export function fetchSocialMe(token: string, range: Range): Promise<SocialMe> {
  return socialFetch<SocialMe>(`/api/social/me?range=${range}`, token);
}

export type LeaderboardMetric = "scrobbles" | "hours" | "loved";

export function fetchLeaderboard(
  token: string,
  metric: LeaderboardMetric
): Promise<{ metric: string; rows: LeaderboardRow[] }> {
  return socialFetch(`/api/social/leaderboard?metric=${metric}`, token);
}

export function fetchSocialUsers(token: string): Promise<{ users: SocialUser[] }> {
  return socialFetch(`/api/social/users`, token);
}

export function fetchUserProfile(
  token: string,
  discordId: string,
  range: Range
): Promise<SocialProfile> {
  return socialFetch(`/api/social/profile/${encodeURIComponent(discordId)}?range=${range}`, token);
}

export function followUser(token: string, discordId: string): Promise<{ following: boolean }> {
  return socialFetch(`/api/social/follow/${encodeURIComponent(discordId)}`, token, {
    method: "POST",
  });
}

export function unfollowUser(token: string, discordId: string): Promise<{ following: boolean }> {
  return socialFetch(`/api/social/unfollow/${encodeURIComponent(discordId)}`, token, {
    method: "POST",
  });
}

export function sendShout(token: string, discordId: string, message: string): Promise<{ ok: boolean }> {
  return socialFetch(`/api/social/shout/${encodeURIComponent(discordId)}`, token, {
    method: "POST",
    body: JSON.stringify({ message }),
  });
}

export function fetchRecent(token: string): Promise<{ recent: RecentPlay[] }> {
  return socialFetch(`/api/social/recent`, token);
}

export function loveTrack(token: string, trackId: string): Promise<{ loved: boolean }> {
  return socialFetch(`/api/social/love`, token, {
    method: "POST",
    body: JSON.stringify({ trackId }),
  });
}

export function fetchWeekly(token: string): Promise<{ chart: WeeklyChart }> {
  return socialFetch(`/api/social/weekly`, token);
}

export function fetchComparison(
  token: string,
  discordId: string,
  range: Range
): Promise<Comparison> {
  return socialFetch(
    `/api/social/compare/${encodeURIComponent(discordId)}?range=${range}`,
    token
  );
}

export function tasteLabel(score: number): string {
  if (score >= 80) return "same rotation";
  if (score >= 60) return "strong overlap";
  if (score >= 40) return "some shared ground";
  if (score >= 20) return "different lanes";
  return "almost no overlap";
}

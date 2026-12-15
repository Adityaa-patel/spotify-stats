import type { Range } from "../types";

const BASE = "/api/social";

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

/** Same-origin call. The server authenticates with the HttpOnly session
 *  cookie; the browser never holds a Spotify token. */
async function socialFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      ...init,
      credentials: "same-origin",
      headers: {
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(init.headers ?? {}),
      },
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    if (error instanceof DOMException && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new SocialApiError("The bot server did not respond in time.");
    }
    throw new SocialApiError("Could not reach the bot server. Check that it is running.");
  }

  if (!response.ok) {
    let message =
      response.status === 401
        ? "Spotify session expired. Connect again."
        : `The bot API returned ${response.status}.`;
    try {
      const data = (await response.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      /* keep the status message */
    }
    throw new SocialApiError(message, response.status);
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new SocialApiError("The bot API returned an unreadable response.", 502);
  }
}

export function fetchSocialMe(range: Range): Promise<SocialMe> {
  return socialFetch<SocialMe>(`/me?range=${range}`);
}

export type LeaderboardMetric = "scrobbles" | "hours" | "loved";

export function fetchLeaderboard(
  metric: LeaderboardMetric
): Promise<{ metric: string; rows: LeaderboardRow[] }> {
  return socialFetch(`/leaderboard?metric=${metric}`);
}

export function fetchSocialUsers(): Promise<{ users: SocialUser[] }> {
  return socialFetch(`/users`);
}

export function fetchUserProfile(discordId: string, range: Range): Promise<SocialProfile> {
  return socialFetch(`/profile/${encodeURIComponent(discordId)}?range=${range}`);
}

export function followUser(discordId: string): Promise<{ following: boolean }> {
  return socialFetch(`/follow/${encodeURIComponent(discordId)}`, { method: "POST" });
}

export function unfollowUser(discordId: string): Promise<{ following: boolean }> {
  return socialFetch(`/unfollow/${encodeURIComponent(discordId)}`, { method: "POST" });
}

export function sendShout(discordId: string, message: string): Promise<{ ok: boolean }> {
  return socialFetch(`/shout/${encodeURIComponent(discordId)}`, {
    method: "POST",
    body: JSON.stringify({ message }),
  });
}

export function fetchRecent(): Promise<{ recent: RecentPlay[] }> {
  return socialFetch(`/recent`);
}

export function loveTrack(trackId: string): Promise<{ loved: boolean }> {
  return socialFetch(`/love`, {
    method: "POST",
    body: JSON.stringify({ trackId }),
  });
}

export function fetchWeekly(): Promise<{ chart: WeeklyChart }> {
  return socialFetch(`/weekly`);
}

export function fetchComparison(discordId: string, range: Range): Promise<Comparison> {
  return socialFetch(`/compare/${encodeURIComponent(discordId)}?range=${range}`);
}

export function tasteLabel(score: number): string {
  if (score >= 80) return "same rotation";
  if (score >= 60) return "strong overlap";
  if (score >= 40) return "some shared ground";
  if (score >= 20) return "different lanes";
  return "almost no overlap";
}

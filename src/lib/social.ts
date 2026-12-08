import type { Range } from "../types";

const base = (import.meta.env.VITE_BOT_API_URL ?? "").replace(/\/+$/, "");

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
  followers: number;
  following: number;
  loved: number;
  shouts: SocialShout[];
  topArtists: SocialArtist[];
  topTracks: SocialTrack[];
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

async function socialFetch<T>(path: string, token: string): Promise<T> {
  if (!base) throw new SocialApiError("The bot API URL is not configured.");
  const response = await fetch(`${base}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15_000),
  });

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

export function fetchSocialMe(token: string, range: Range): Promise<SocialMe> {
  return socialFetch<SocialMe>(`/api/social/me?range=${range}`, token);
}

export function fetchLeaderboard(token: string): Promise<{ metric: string; rows: LeaderboardRow[] }> {
  return socialFetch(`/api/social/leaderboard?metric=scrobbles`, token);
}

export function fetchSocialUsers(token: string): Promise<{ users: SocialUser[] }> {
  return socialFetch(`/api/social/users`, token);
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

export type Range = "short_term" | "medium_term" | "long_term";

export interface Tokens {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
}

export interface SpotifyProfile {
  id: string;
  displayName: string;
  image: string | null;
}

export interface Track {
  id: string;
  name: string;
  artist: string;
  artistId: string;
  album: string;
  image: string | null;
  url: string;
  releaseYear: number | null;
  durationMs: number;
  popularity: number;
}

export interface Artist {
  id: string;
  name: string;
  image: string | null;
  url: string;
  genres: string[];
  popularity: number;
}

export interface PlayRow {
  trackId: string;
  playedAt: number;
  name: string;
  artist: string;
  album: string;
  image: string | null;
  durationMs: number;
  releaseYear: number | null;
}

export interface LovedTrack {
  trackId: string;
  name: string;
  artist: string;
  album: string;
  image: string | null;
  url: string;
  lovedAt: number;
}

export interface Shout {
  authorId: string;
  message: string;
  createdAt: number;
}

export interface UserRow {
  discordId: string;
  spotifyId: string;
  displayName: string;
  secret: string;
  linkedAt: number;
}

export type Range = "short_term" | "medium_term" | "long_term";
export type Mode = "demo" | "live";
export type View = "overview" | "rankings" | "habits" | "history" | "social" | "wrapped";

export interface AudioFeatures {
  energy: number;
  danceability: number;
  valence: number;
  acousticness: number;
  instrumentalness: number;
  speechiness: number;
  liveness: number;
  tempo: number;
}

export interface Track {
  id: string;
  name: string;
  artist: string;
  artistId: string;
  artists: string[];
  album: string;
  image: string | null;
  releaseYear: number | null;
  popularity: number;
  previewUrl: string | null;
  durationMs: number;
  genres: string[];
  audio: AudioFeatures | null;
  plays?: number;
}

export interface Artist {
  id: string;
  name: string;
  image: string | null;
  popularity: number;
  followers: number;
  genres: string[];
  plays?: number;
}

export interface Play {
  trackId: string;
  at: number;
}

export interface HistoryEntry {
  at: number;
  id: string;
  name: string;
  artist: string;
  album: string;
  image: string | null;
  durationMs: number;
  releaseYear: number | null;
}

export interface UserProfile {
  id: string;
  name: string;
  image: string | null;
}

export interface RangeData {
  tracks: Track[];
  artists: Artist[];
}

export interface Dataset {
  mode: Mode;
  user: UserProfile;
  ranges: Record<Range, RangeData>;
  plays: Play[];
  history: HistoryEntry[];
  audioAvailable: boolean;
  fetchedAt: number;
}

export interface Tokens {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
}

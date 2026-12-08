import type { Artist, Track } from "./types";

export interface TasteInput {
  artists: Artist[];
  tracks: Track[];
}

export interface Compatibility {
  score: number;
  artistScore: number;
  trackScore: number;
  genreScore: number;
  sharedArtists: string[];
  sharedTracks: string[];
  sharedGenres: string[];
}

function overlap<T>(left: T[], right: T[]): number {
  if (!left.length || !right.length) return 0;
  const rightSet = new Set(right);
  const common = left.filter((item) => rightSet.has(item)).length;
  return common / Math.min(left.length, right.length);
}

export function compareTaste(left: TasteInput, right: TasteInput): Compatibility {
  const leftArtists = left.artists.slice(0, 25);
  const rightArtists = right.artists.slice(0, 25);
  const artistIds = leftArtists.map((artist) => artist.id);
  const rightArtistIds = rightArtists.map((artist) => artist.id);
  const rightArtistSet = new Set(rightArtistIds);

  const leftTracks = left.tracks.slice(0, 25);
  const rightTracks = right.tracks.slice(0, 25);
  const trackIds = leftTracks.map((track) => track.id);
  const rightTrackIds = rightTracks.map((track) => track.id);
  const rightTrackSet = new Set(rightTrackIds);

  const genres = (artists: Artist[]) => {
    const values = new Set<string>();
    for (const artist of artists) for (const genre of artist.genres) values.add(genre);
    return [...values].slice(0, 12);
  };
  const leftGenres = genres(leftArtists);
  const rightGenres = genres(rightArtists);
  const rightGenreSet = new Set(rightGenres);

  const artistScore = overlap(artistIds, rightArtistIds);
  const trackScore = overlap(trackIds, rightTrackIds);
  const genreScore = overlap(leftGenres, rightGenres);
  const score = Math.round((artistScore * 0.55 + trackScore * 0.35 + genreScore * 0.1) * 100);

  return {
    score,
    artistScore,
    trackScore,
    genreScore,
    sharedArtists: leftArtists.filter((artist) => rightArtistSet.has(artist.id)).map((artist) => artist.name),
    sharedTracks: leftTracks.filter((track) => rightTrackSet.has(track.id)).map((track) => track.name),
    sharedGenres: leftGenres.filter((genre) => rightGenreSet.has(genre)),
  };
}

export function tasteLabel(score: number): string {
  if (score >= 80) return "same rotation";
  if (score >= 60) return "strong overlap";
  if (score >= 40) return "some shared ground";
  if (score >= 20) return "different lanes";
  return "almost no overlap";
}

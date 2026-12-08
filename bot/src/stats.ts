import type { Artist, Track } from "./types";

export interface Obscurity {
  score: number;
  label: string;
  avgPopularity: number;
  avgYear: number;
}

export function topGenre(artists: Artist[]): string {
  const counts = new Map<string, number>();
  artists.forEach((artist, index) => {
    const weight = Math.max(1, artists.length - index);
    for (const genre of artist.genres) {
      counts.set(genre, (counts.get(genre) ?? 0) + weight);
    }
  });
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "n/a";
}

export function listeningAge(tracks: Track[]): number {
  let weightTotal = 0;
  let year = 0;
  tracks.forEach((track, index) => {
    if (!track.releaseYear) return;
    const weight = Math.max(1, tracks.length - index);
    weightTotal += weight;
    year += track.releaseYear * weight;
  });
  return weightTotal ? Math.round(year / weightTotal) : 2026;
}

export function obscurity(tracks: Track[]): Obscurity {
  if (!tracks.length) {
    return { score: 0, label: "No data", avgPopularity: 0, avgYear: 2026 };
  }

  let weightTotal = 0;
  let popularity = 0;
  let year = 0;
  tracks.forEach((track, index) => {
    const weight = Math.max(1, tracks.length - index);
    weightTotal += weight;
    popularity += track.popularity * weight;
    year += (track.releaseYear ?? 2010) * weight;
  });

  const avgPopularity = popularity / weightTotal;
  const avgYear = year / weightTotal;
  const score = Math.round(Math.min(100, Math.max(0, 100 - avgPopularity + Math.max(0, 2026 - avgYear) * 0.4)));

  let label = "Mainstream staple";
  if (score >= 70) label = "Underground tastemaker";
  else if (score >= 50) label = "Deep cuts";
  else if (score >= 30) label = "Chart adjacent";

  return { score, label, avgPopularity, avgYear };
}

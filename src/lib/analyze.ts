import type { AudioFeatures, Dataset, Range, Track } from "../types";
import { clamp, hashString } from "./format";

const DAY = 86_400_000;

export interface GenreStat {
  name: string;
  plays: number;
  share: number;
}

export interface SonicProfile {
  energy: number;
  danceability: number;
  valence: number;
  acousticness: number;
  tempo: number;
  estimated: boolean;
  radar: Array<{ axis: string; value: number }>;
}

export interface MoodPoint {
  id: string;
  name: string;
  artist: string;
  x: number;
  y: number;
  size: number;
}

export interface DecadeStat {
  decade: number;
  plays: number;
  share: number;
}

export interface Habits {
  hours: number[];
  weekdays: number[];
  matrix: number[][];
  weekend: number;
  weekday: number;
  lateNight: number;
  total: number;
  peakHour: number;
}

export interface Obscurity {
  score: number;
  label: string;
  avgPopularity: number;
  avgYear: number;
}

export function rangeTracks(dataset: Dataset, range: Range): Track[] {
  return dataset.ranges[range].tracks;
}

function rankWeight(track: Track, index: number, total: number): number {
  return track.plays ?? Math.max(1, total - index);
}

export function topGenres(tracks: Track[], limit = 8): GenreStat[] {
  const counts = new Map<string, number>();
  tracks.forEach((track, index) => {
    const weight = rankWeight(track, index, tracks.length);
    for (const genre of track.genres) {
      counts.set(genre, (counts.get(genre) ?? 0) + weight);
    }
  });

  const total = [...counts.values()].reduce((sum, value) => sum + value, 0) || 1;
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name, plays]) => ({ name, plays, share: plays / total }));
}

export function estimateAudio(track: Track): AudioFeatures {
  const hash = hashString(`${track.id}:${track.name}`);
  const jitter = (shift: number) => ((hash >> shift) % 100) / 100;
  const genre = track.genres.join(" ").toLowerCase();
  const year = track.releaseYear ?? 2000;
  const age = clamp((2026 - year) / 58, 0, 1);

  const electronic = /house|synth|electronic|edm|dance/.test(genre);
  const acousticGenre = /folk|jazz|soul|ambient|lo-fi/.test(genre);
  const loud = /rock|hip-hop|punk|metal/.test(genre);

  return {
    energy: clamp(0.42 + (electronic ? 0.22 : 0) + (loud ? 0.14 : 0) - age * 0.08 + jitter(3) * 0.16),
    danceability: clamp(0.44 + (electronic ? 0.26 : 0) + (loud ? 0.1 : 0) + jitter(7) * 0.14),
    valence: clamp(0.48 + jitter(11) * 0.34 - age * 0.06),
    acousticness: clamp(0.18 + (acousticGenre ? 0.4 : 0) + age * 0.12 + jitter(5) * 0.14),
    instrumentalness: clamp((acousticGenre ? 0.2 : 0.04) + jitter(13) * 0.3),
    speechiness: clamp(loud && /hip-hop/.test(genre) ? 0.14 + jitter(17) * 0.2 : jitter(19) * 0.1),
    liveness: clamp(jitter(23) * 0.28),
    tempo: Math.round(78 + (electronic ? 48 : 0) + (loud ? 20 : 0) + jitter(29) * 26),
  };
}

export function sonicProfile(tracks: Track[]): SonicProfile {
  let weightTotal = 0;
  let energy = 0;
  let danceability = 0;
  let valence = 0;
  let acousticness = 0;
  let tempo = 0;
  let estimated = false;

  tracks.forEach((track, index) => {
    const audio = track.audio ?? estimateAudio(track);
    if (!track.audio) estimated = true;
    const weight = rankWeight(track, index, tracks.length);
    weightTotal += weight;
    energy += audio.energy * weight;
    danceability += audio.danceability * weight;
    valence += audio.valence * weight;
    acousticness += audio.acousticness * weight;
    tempo += audio.tempo * weight;
  });

  const total = weightTotal || 1;
  const averageTempo = tempo / total;
  const values = {
    energy: energy / total,
    danceability: danceability / total,
    valence: valence / total,
    acousticness: acousticness / total,
    tempo: averageTempo,
  };

  return {
    ...values,
    estimated,
    radar: [
      { axis: "Energy", value: Math.round(values.energy * 100) },
      { axis: "Dance", value: Math.round(values.danceability * 100) },
      { axis: "Mood", value: Math.round(values.valence * 100) },
      { axis: "Acoustic", value: Math.round(values.acousticness * 100) },
      { axis: "Tempo", value: Math.round(clamp((averageTempo - 60) / 120) * 100) },
    ],
  };
}

export function moodPoints(tracks: Track[], limit = 45): MoodPoint[] {
  return tracks.slice(0, limit).map((track, index) => {
    const audio = track.audio ?? estimateAudio(track);
    return {
      id: track.id,
      name: track.name,
      artist: track.artist,
      x: Math.round(audio.valence * 100),
      y: Math.round(audio.energy * 100),
      size: 5 + Math.min(9, Math.sqrt(rankWeight(track, index, tracks.length)) * 0.7),
    };
  });
}

export function decades(tracks: Track[]): DecadeStat[] {
  const counts = new Map<number, number>();
  tracks.forEach((track, index) => {
    if (!track.releaseYear) return;
    const decade = Math.floor(track.releaseYear / 10) * 10;
    counts.set(decade, (counts.get(decade) ?? 0) + rankWeight(track, index, tracks.length));
  });

  const total = [...counts.values()].reduce((sum, value) => sum + value, 0) || 1;
  return [...counts.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([decade, plays]) => ({ decade, plays, share: plays / total }));
}

export function habits(dataset: Dataset, range: Range): Habits {
  const cutoff = range === "short_term" ? 28 : range === "medium_term" ? 182 : null;
  const since = cutoff ? Date.now() - cutoff * DAY : 0;

  const hours = new Array<number>(24).fill(0);
  const weekdays = new Array<number>(7).fill(0);
  const matrix = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  let weekend = 0;
  let weekday = 0;
  let lateNight = 0;
  let total = 0;

  for (const play of dataset.plays) {
    if (play.at < since) continue;
    const date = new Date(play.at);
    const hour = date.getHours();
    const day = date.getDay();
    hours[hour] += 1;
    weekdays[day] += 1;
    matrix[day][hour] += 1;
    total += 1;
    if (day === 0 || day === 6) weekend += 1;
    else weekday += 1;
    if (hour >= 22 || hour < 4) lateNight += 1;
  }

  const peakHour = hours.indexOf(Math.max(...hours));
  return {
    hours,
    weekdays,
    matrix,
    weekend,
    weekday,
    lateNight,
    total,
    peakHour: peakHour < 0 ? 0 : peakHour,
  };
}

export function obscurity(tracks: Track[]): Obscurity {
  if (!tracks.length) {
    return { score: 0, label: "No data", avgPopularity: 0, avgYear: 2026 };
  }

  let weightTotal = 0;
  let popularity = 0;
  let year = 0;

  tracks.forEach((track, index) => {
    const weight = rankWeight(track, index, tracks.length);
    weightTotal += weight;
    popularity += track.popularity * weight;
    year += (track.releaseYear ?? 2010) * weight;
  });

  const total = weightTotal || 1;
  const avgPopularity = popularity / total;
  const avgYear = year / total;
  const score = Math.round(clamp(100 - avgPopularity + Math.max(0, 2026 - avgYear) * 0.4, 0, 100) * 100) / 100;

  let label = "Mainstream staple";
  if (score >= 70) label = "Underground tastemaker";
  else if (score >= 50) label = "Deep cuts";
  else if (score >= 30) label = "Chart adjacent";

  return { score, label, avgPopularity, avgYear };
}

export function listeningAge(tracks: Track[]): number {
  if (!tracks.length) return 2026;
  let weightTotal = 0;
  let year = 0;
  tracks.forEach((track, index) => {
    const weight = rankWeight(track, index, tracks.length);
    weightTotal += weight;
    year += (track.releaseYear ?? 2010) * weight;
  });
  return Math.round(year / (weightTotal || 1));
}

export interface Summary {
  topGenre: string;
  topArtist: string;
  uniqueArtists: number;
  uniqueTracks: number;
  plays: number;
  age: number;
  obscurity: Obscurity;
}

export function summarize(dataset: Dataset, range: Range): Summary {
  const tracks = rangeTracks(dataset, range);
  const artists = dataset.ranges[range].artists;
  const genres = topGenres(tracks, 1);
  const cutoff = range === "short_term" ? 28 : range === "medium_term" ? 182 : null;
  const since = cutoff ? Date.now() - cutoff * DAY : 0;
  const plays = dataset.plays.filter((play) => play.at >= since).length;

  return {
    topGenre: genres[0]?.name ?? "n/a",
    topArtist: artists[0]?.name ?? "n/a",
    uniqueArtists: new Set(tracks.map((track) => track.artistId)).size,
    uniqueTracks: tracks.length,
    plays,
    age: listeningAge(tracks),
    obscurity: obscurity(tracks),
  };
}

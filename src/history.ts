import type { PlayRow, Range } from "./types";

const DAY = 86_400_000;

export function rangeLabel(range: Range): string {
  if (range === "short_term") return "Last 4 weeks";
  if (range === "medium_term") return "Last 6 months";
  return "All time";
}

export function rangeDays(range: Range): number {
  if (range === "short_term") return 28;
  if (range === "medium_term") return 182;
  return 365;
}

function cutoffFor(range: Range, now: number): number {
  if (range === "short_term") return now - 28 * DAY;
  if (range === "medium_term") return now - 182 * DAY;
  return 0;
}

export interface AlbumStat {
  name: string;
  artist: string;
  count: number;
  image: string | null;
}

export interface HistorySummary {
  plays: number;
  hoursMilliseconds: number;
  uniqueArtists: number;
  uniqueTracks: number;
  currentStreak: number;
  longestStreak: number;
  albums: AlbumStat[];
  discoveries: Array<{ artist: string; firstAt: number }>;
  recent: PlayRow[];
  onRepeat: { play: PlayRow; count: number } | null;
  busiest: { at: number; count: number } | null;
}

function dayNumber(timestamp: number): number {
  const date = new Date(timestamp);
  return Math.floor(new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() / DAY);
}

export function dateFromDayNumber(day: number): Date {
  const date = new Date(day * DAY);
  return new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export function summarizeHistory(
  plays: PlayRow[],
  range: Range,
  now = Date.now()
): HistorySummary {
  const cutoff = cutoffFor(range, now);
  const inRange = plays.filter((play) => play.playedAt >= cutoff);

  let hoursMilliseconds = 0;
  const artists = new Set<string>();
  const tracks = new Set<string>();
  const albums = new Map<string, AlbumStat>();
  const days = new Map<number, number>();

  for (const play of inRange) {
    hoursMilliseconds += Math.max(0, play.durationMs);
    artists.add(play.artist);
    tracks.add(play.trackId);

    const key = `${play.album}\u0000${play.artist}`;
    const album = albums.get(key);
    if (album) album.count += 1;
    else albums.set(key, { name: play.album, artist: play.artist, count: 1, image: play.image });

    const day = dayNumber(play.playedAt);
    days.set(day, (days.get(day) ?? 0) + 1);
  }

  const allDays = new Set(plays.map((play) => dayNumber(play.playedAt)));
  let currentStreak = 0;
  let cursor = dayNumber(now);
  if (!allDays.has(cursor)) cursor -= 1;
  while (allDays.has(cursor)) {
    currentStreak += 1;
    cursor -= 1;
  }

  let longestStreak = 0;
  let run = 0;
  let previous: number | null = null;
  for (const day of [...allDays].sort((a, b) => a - b)) {
    run = previous !== null && day === previous + 1 ? run + 1 : 1;
    longestStreak = Math.max(longestStreak, run);
    previous = day;
  }

  const firstByArtist = new Map<string, number>();
  for (const play of plays) {
    const first = firstByArtist.get(play.artist);
    if (first === undefined || play.playedAt < first) firstByArtist.set(play.artist, play.playedAt);
  }
  const recently = now - 30 * DAY;
  const discoveries = [...firstByArtist.entries()]
    .filter(([, firstAt]) => firstAt >= recently)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([artist, firstAt]) => ({ artist, firstAt }));

  const weekAgo = now - 7 * DAY;
  const repeats = new Map<string, { play: PlayRow; count: number }>();
  for (const play of plays) {
    if (play.playedAt < weekAgo) continue;
    const current = repeats.get(play.trackId);
    if (current) current.count += 1;
    else repeats.set(play.trackId, { play, count: 1 });
  }
  const onRepeat = [...repeats.values()].sort((a, b) => b.count - a.count)[0] ?? null;

  const busiestEntry = [...days.entries()].sort((a, b) => b[1] - a[1])[0];

  return {
    plays: inRange.length,
    hoursMilliseconds,
    uniqueArtists: artists.size,
    uniqueTracks: tracks.size,
    currentStreak,
    longestStreak,
    albums: [...albums.values()].sort((a, b) => b.count - a.count).slice(0, 5),
    discoveries,
    recent: inRange.slice(0, 10),
    onRepeat,
    busiest: busiestEntry ? { at: dateFromDayNumber(busiestEntry[0]).getTime(), count: busiestEntry[1] } : null,
  };
}

import type { HistoryEntry, Range, Track } from "../types";

const STORAGE_KEY = "spotify-stats:history";
const MAX_ENTRIES = 8000;
const DAY = 86_400_000;

export function entryFromTrack(at: number, track: Track): HistoryEntry {
  return {
    at,
    id: track.id,
    name: track.name,
    artist: track.artist,
    album: track.album,
    image: track.image,
    durationMs: track.durationMs,
    releaseYear: track.releaseYear,
  };
}

function isEntry(value: unknown): value is HistoryEntry {
  if (!value || typeof value !== "object") return false;
  const entry = value as Partial<HistoryEntry>;
  return (
    typeof entry.at === "number" &&
    typeof entry.id === "string" &&
    typeof entry.name === "string" &&
    typeof entry.artist === "string" &&
    typeof entry.album === "string" &&
    typeof entry.durationMs === "number" &&
    (entry.image === null || typeof entry.image === "string") &&
    (entry.releaseYear === null || typeof entry.releaseYear === "number")
  );
}

export function loadStoredHistory(userId: string): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(`${STORAGE_KEY}:${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isEntry).slice(0, MAX_ENTRIES);
  } catch {
    return [];
  }
}

export function saveStoredHistory(userId: string, entries: HistoryEntry[]): void {
  try {
    localStorage.setItem(`${STORAGE_KEY}:${userId}`, JSON.stringify(entries.slice(0, MAX_ENTRIES)));
  } catch {
    /* the charts still work with in-memory history */
  }
}

export function clearStoredHistory(userId: string): void {
  try {
    localStorage.removeItem(`${STORAGE_KEY}:${userId}`);
  } catch {
    /* ignore */
  }
}

export function mergeHistory(
  existing: HistoryEntry[],
  incoming: HistoryEntry[]
): HistoryEntry[] {
  const byKey = new Map<string, HistoryEntry>();
  for (const entry of [...incoming, ...existing]) {
    byKey.set(`${entry.at}:${entry.id}`, entry);
  }
  return [...byKey.values()].sort((a, b) => b.at - a.at).slice(0, MAX_ENTRIES);
}

export function rangeDays(range: Range): number {
  if (range === "short_term") return 28;
  if (range === "medium_term") return 182;
  return 365;
}

function cutoffFor(range: Range): number {
  if (range === "short_term") return Date.now() - 28 * DAY;
  if (range === "medium_term") return Date.now() - 182 * DAY;
  return 0;
}

function dayNumber(timestamp: number): number {
  // Day key from UTC components of the local date. Flooring a local-midnight
  // epoch (the old version) shifts labels a day early east of UTC when
  // dateFromDayNumber reads the quotient back as a UTC date.
  const date = new Date(timestamp);
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY);
}

function dateFromDayNumber(day: number): Date {
  const date = new Date(day * DAY);
  return new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export interface AlbumStat {
  name: string;
  artist: string;
  count: number;
  image: string | null;
}

export interface Discovery {
  artist: string;
  firstAt: number;
}

export interface HistorySummary {
  plays: number;
  hoursMilliseconds: number;
  uniqueArtists: number;
  uniqueTracks: number;
  currentStreak: number;
  longestStreak: number;
  albums: AlbumStat[];
  discoveries: Discovery[];
  recent: HistoryEntry[];
  onRepeat: { entry: HistoryEntry; count: number } | null;
  busiest: { label: string; count: number } | null;
}

export function summarizeHistory(history: HistoryEntry[], range: Range): HistorySummary {
  const cutoff = cutoffFor(range);
  const inRange = history.filter((entry) => entry.at >= cutoff);

  let hoursMilliseconds = 0;
  const artists = new Set<string>();
  const tracks = new Set<string>();
  const albums = new Map<string, AlbumStat>();
  const days = new Map<number, number>();

  for (const entry of inRange) {
    hoursMilliseconds += Math.max(0, entry.durationMs);
    artists.add(entry.artist);
    tracks.add(entry.id);

    const albumKey = `${entry.album}\u0000${entry.artist}`;
    const album = albums.get(albumKey);
    if (album) album.count += 1;
    else albums.set(albumKey, { name: entry.album, artist: entry.artist, count: 1, image: entry.image });

    const day = dayNumber(entry.at);
    days.set(day, (days.get(day) ?? 0) + 1);
  }

  const allDays = new Set(history.map((entry) => dayNumber(entry.at)));
  let currentStreak = 0;
  let cursor = dayNumber(Date.now());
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
  for (const entry of history) {
    const first = firstByArtist.get(entry.artist);
    if (first === undefined || entry.at < first) firstByArtist.set(entry.artist, entry.at);
  }
  const recently = Date.now() - 30 * DAY;
  const discoveries = [...firstByArtist.entries()]
    .filter(([, firstAt]) => firstAt >= recently)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([artist, firstAt]) => ({ artist, firstAt }));

  const weekAgo = Date.now() - 7 * DAY;
  const repeatCounts = new Map<string, { entry: HistoryEntry; count: number }>();
  for (const entry of history) {
    if (entry.at < weekAgo) continue;
    const current = repeatCounts.get(entry.id);
    if (current) current.count += 1;
    else repeatCounts.set(entry.id, { entry, count: 1 });
  }
  const onRepeat = [...repeatCounts.values()].sort((a, b) => b.count - a.count)[0] ?? null;

  const busiestEntry = [...days.entries()].sort((a, b) => b[1] - a[1])[0];
  const busiest = busiestEntry
    ? {
        label: new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(
          dateFromDayNumber(busiestEntry[0])
        ),
        count: busiestEntry[1],
      }
    : null;

  return {
    plays: inRange.length,
    hoursMilliseconds,
    uniqueArtists: artists.size,
    uniqueTracks: tracks.size,
    currentStreak,
    longestStreak,
    albums: [...albums.values()].sort((a, b) => b.count - a.count).slice(0, 6),
    discoveries,
    recent: inRange.slice(0, 10),
    onRepeat,
    busiest,
  };
}

export interface CalendarCell {
  count: number;
  label: string;
  level: number;
}

export function calendarWeeks(
  history: HistoryEntry[],
  days: number
): Array<Array<CalendarCell | null>> {
  const counts = new Map<number, number>();
  for (const entry of history) {
    const day = dayNumber(entry.at);
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }

  const end = dayNumber(Date.now());
  const start = end - days + 1;
  let max = 1;
  for (let day = start; day <= end; day += 1) {
    max = Math.max(max, counts.get(day) ?? 0);
  }

  const cells: Array<CalendarCell | null> = new Array(dateFromDayNumber(start).getDay()).fill(null);
  for (let day = start; day <= end; day += 1) {
    const count = counts.get(day) ?? 0;
    cells.push({
      count,
      label: new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(
        dateFromDayNumber(day)
      ),
      level: count === 0 ? 0 : Math.max(10, Math.round((count / max) * 100)),
    });
  }
  while (cells.length % 7 !== 0) cells.push(null);

  const weeks: Array<Array<CalendarCell | null>> = [];
  for (let index = 0; index < cells.length; index += 7) {
    weeks.push(cells.slice(index, index + 7));
  }
  return weeks;
}

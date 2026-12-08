import type { Artist, PlayRow, Range, Track } from "./types";
import { rangeDays } from "./history";

const DAY = 86_400_000;

const ARTIST_NAMES = [
  "Velvet Static",
  "North Arcade",
  "Lumen Field",
  "Glass Harbor",
  "Slow Cinema",
  "Mira Vale",
  "Cobalt Youth",
  "Neon Orchard",
  "Paper Lantern",
  "Sable Court",
  "Tidal Bloom",
  "The Quiet Hours",
];

const GENRES = ["indie pop", "synthwave", "neo-soul", "lo-fi", "alt rock", "ambient", "house"];

const TITLES = [
  "Afterglow",
  "Paper Moon",
  "Slow Burn",
  "Night Drive",
  "Static",
  "Orbit",
  "Blue Hour",
  "Neon Rain",
  "Hold On",
  "Low Light",
  "Honey",
  "Undertow",
  "Sunday",
  "Glass",
  "Waves",
  "Little Fires",
  "Satellite",
  "Marigold",
];

const ALBUMS = ["Night Geometry", "Soft Focus", "Interiors", "Low Season", "Analog Hearts"];

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const rng = mulberry32(20260214);
const pick = <T,>(items: readonly T[]): T => items[Math.floor(rng() * items.length)];

const artists: Artist[] = ARTIST_NAMES.map((name, index) => ({
  id: `demo-artist-${index}`,
  name,
  image: null,
  url: `https://open.spotify.com/search/${encodeURIComponent(name)}`,
  genres: [GENRES[index % GENRES.length]],
  popularity: 30 + Math.floor(rng() * 60),
}));

const tracks: Track[] = [];
artists.forEach((artist, artistIndex) => {
  for (let index = 0; index < 3; index += 1) {
    const name = `${pick(TITLES)} ${index + 1}`;
    tracks.push({
      id: `demo-track-${artistIndex}-${index}`,
      name,
      artist: artist.name,
      artistId: artist.id,
      album: pick(ALBUMS),
      image: null,
      url: `https://open.spotify.com/search/${encodeURIComponent(`${name} ${artist.name}`)}`,
      releaseYear: 2008 + Math.floor(rng() * 18),
      durationMs: Math.round((150 + rng() * 150) * 1000),
      popularity: 20 + Math.floor(rng() * 70),
    });
  }
});

const weights = tracks.map((track) => track.popularity ** 1.3);
const cumulative: number[] = [];
let running = 0;
for (const weight of weights) {
  running += weight;
  cumulative.push(running);
}

const favouriteIndexes = tracks
  .map((track, index) => ({ index, score: track.popularity + rng() * 50 }))
  .sort((a, b) => b.score - a.score)
  .slice(0, 8)
  .map((entry) => entry.index);

function chooseTrack(): Track {
  if (rng() < 0.55) return tracks[pick(favouriteIndexes)];
  const roll = rng() * running;
  let low = 0;
  let high = cumulative.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (cumulative[middle] < roll) low = middle + 1;
    else high = middle;
  }
  return tracks[low];
}

const now = Date.now();
const plays: PlayRow[] = [];

for (let day = 0; day < 180; day += 1) {
  const date = new Date(now - (179 - day) * DAY);
  const weekend = date.getDay() === 0 || date.getDay() === 6;
  const count = 4 + Math.floor(rng() * 6) + (weekend ? 3 : 0);
  for (let play = 0; play < count; play += 1) {
    const track = chooseTrack();
    const dayStart = new Date(date);
    dayStart.setHours(0, 0, 0, 0);
    const hour = 7 + Math.floor(rng() * 16);
    plays.push({
      trackId: track.id,
      playedAt: dayStart.getTime() + hour * 3_600_000 + Math.floor(rng() * 60) * 60_000,
      name: track.name,
      artist: track.artist,
      album: track.album,
      image: track.image,
      durationMs: track.durationMs,
      releaseYear: track.releaseYear,
    });
  }
}

export interface DemoData {
  plays: PlayRow[];
  tracks: Track[];
  artists: Artist[];
}

export function buildDemo(range: Range): DemoData {
  const cutoff = Date.now() - rangeDays(range) * DAY;
  const inRange = plays.filter((play) => play.playedAt >= cutoff);
  const trackCounts = new Map<string, number>();
  const artistCounts = new Map<string, number>();

  for (const play of inRange) {
    trackCounts.set(play.trackId, (trackCounts.get(play.trackId) ?? 0) + 1);
    const track = tracks.find((item) => item.id === play.trackId);
    if (track) artistCounts.set(track.artistId, (artistCounts.get(track.artistId) ?? 0) + 1);
  }

  const topTracks = [...trackCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => tracks.find((track) => track.id === id))
    .filter((track): track is Track => Boolean(track))
    .slice(0, 50);

  const topArtists = [...artistCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => artists.find((artist) => artist.id === id))
    .filter((artist): artist is Artist => Boolean(artist))
    .slice(0, 50);

  return { plays: inRange.slice().sort((a, b) => b.playedAt - a.playedAt), tracks: topTracks, artists: topArtists };
}

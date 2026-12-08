import type { Artist, AudioFeatures, Dataset, Play, Range, Track } from "../types";
import { clamp, hashString } from "./format";
import { entryFromTrack } from "./history";
import { artFor } from "./palette";

type Rng = () => number;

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
  "Fever Dream Club",
  "Amber Signal",
  "Low Tide Social",
  "Static Bloom",
  "Violet Hours",
  "Night Bus",
  "Hollow Coast",
  "Sunday Static",
  "Pale Arcade",
  "Echo Garden",
  "Midnight Local",
  "Saltwater Choir",
  "Ivory Tapes",
  "Rue & The Riot",
  "Polaroid Summer",
  "Marble Season",
];

const GENRES = [
  "indie pop",
  "synthwave",
  "neo-soul",
  "lo-fi",
  "alt rock",
  "ambient",
  "house",
  "hip-hop",
  "jazz",
  "folk",
] as const;

type Genre = (typeof GENRES)[number];

interface Profile {
  energy: [number, number];
  dance: [number, number];
  valence: [number, number];
  acoustic: [number, number];
  tempo: [number, number];
}

const PROFILES: Record<Genre, Profile> = {
  "indie pop": { energy: [0.52, 0.78], dance: [0.52, 0.74], valence: [0.5, 0.82], acoustic: [0.15, 0.5], tempo: [98, 132] },
  synthwave: { energy: [0.58, 0.86], dance: [0.52, 0.76], valence: [0.32, 0.62], acoustic: [0.02, 0.2], tempo: [92, 122] },
  "neo-soul": { energy: [0.32, 0.6], dance: [0.52, 0.74], valence: [0.48, 0.76], acoustic: [0.38, 0.72], tempo: [68, 102] },
  "lo-fi": { energy: [0.16, 0.4], dance: [0.36, 0.6], valence: [0.32, 0.6], acoustic: [0.48, 0.82], tempo: [62, 92] },
  "alt rock": { energy: [0.62, 0.92], dance: [0.32, 0.58], valence: [0.26, 0.58], acoustic: [0.08, 0.34], tempo: [104, 156] },
  ambient: { energy: [0.08, 0.28], dance: [0.16, 0.38], valence: [0.28, 0.56], acoustic: [0.6, 0.92], tempo: [52, 80] },
  house: { energy: [0.68, 0.95], dance: [0.7, 0.92], valence: [0.52, 0.82], acoustic: [0.01, 0.14], tempo: [118, 130] },
  "hip-hop": { energy: [0.52, 0.86], dance: [0.62, 0.9], valence: [0.3, 0.72], acoustic: [0.04, 0.26], tempo: [78, 108] },
  jazz: { energy: [0.28, 0.56], dance: [0.38, 0.64], valence: [0.42, 0.72], acoustic: [0.48, 0.82], tempo: [78, 136] },
  folk: { energy: [0.18, 0.46], dance: [0.28, 0.5], valence: [0.32, 0.66], acoustic: [0.68, 0.95], tempo: [68, 112] },
};

const TITLE_A = [
  "Afterglow", "Paper Moon", "Slow Burn", "Night Drive", "Static", "Orbit",
  "Blue Hour", "Neon Rain", "Hold On", "Low Light", "Honey", "Undertow",
  "Cigarette Sky", "Sunday", "Glass", "Waves", "Little Fires", "Vanilla",
  "Satellite", "Motion", "Half Light", "Cold Coffee", "Marigold", "Overtime",
  "Rosewater", "Backseat", "Daydream", "Fever", "Quiet", "Silver",
];

const TITLE_B = [
  "Theory", "Weather", "Season", "City", "Hours", "Letters", "Machine",
  "Summer", "Signals", "Rooms", "Ghosts", "Bodies", "Nights", "Wires",
  "Garden", "Street", "Youth", "Noise", "Cherry", "Blue", "Apple", "Cinema",
];

const ALBUMS = [
  "Night Geometry", "Soft Focus", "The Long Way", "Interiors", "Low Season",
  "Analog Hearts", "Second Nature", "Hologram", "Small Hours", "Departures",
  "Golden State", "Room Tone", "Anything, Anymore", "Pale Blue", "Transit",
];

const RELEASE_YEARS = [
  2026, 2025, 2025, 2024, 2024, 2023, 2023, 2022, 2021, 2020, 2019, 2017,
  2015, 2012, 2009, 2005, 2000, 1996, 1990, 1984, 1976, 1968,
];

function mulberry32(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const pick = <T,>(rng: Rng, items: readonly T[]): T => items[Math.floor(rng() * items.length)];
const between = (rng: Rng, min: number, max: number): number => min + rng() * (max - min);

function genresFor(name: string): string[] {
  const hash = hashString(name);
  const first = GENRES[hash % GENRES.length];
  const second = GENRES[(hash >> 5) % GENRES.length];
  return first === second ? [first] : [first, second];
}

function makeAudio(genre: Genre, rng: Rng, releaseYear: number): AudioFeatures {
  const profile = PROFILES[genre];
  const age = clamp((2026 - releaseYear) / 58, 0, 1);
  return {
    energy: clamp(between(rng, ...profile.energy) - age * 0.06),
    danceability: clamp(between(rng, ...profile.dance)),
    valence: clamp(between(rng, ...profile.valence) - age * 0.04),
    acousticness: clamp(between(rng, ...profile.acoustic) + age * 0.08),
    instrumentalness: clamp(rng() * (genre === "ambient" || genre === "lo-fi" ? 0.75 : 0.18)),
    speechiness: clamp(genre === "hip-hop" ? between(rng, 0.12, 0.4) : rng() * 0.12),
    liveness: clamp(rng() * 0.3),
    tempo: Math.round(between(rng, ...profile.tempo)),
  };
}

function hourWeights(): number[] {
  const weights = new Array<number>(24).fill(1);
  const shaped: Array<[number, number]> = [
    [0, 2.5], [1, 2], [2, 1.4], [3, 0.7], [4, 0.4], [5, 0.5], [6, 1.4],
    [7, 2.6], [8, 3.4], [9, 3], [10, 2.6], [11, 2.6], [12, 2.8], [13, 2.5],
    [14, 2.4], [15, 2.6], [16, 3], [17, 3.6], [18, 4.4], [19, 5], [20, 5.4],
    [21, 5.2], [22, 4.6], [23, 3.6],
  ];
  for (const [hour, weight] of shaped) weights[hour] = weight;
  return weights;
}

export function buildDemoDataset(seed = 20260214): Dataset {
  const rng = mulberry32(seed);
  const now = Date.now();

  const artists: Artist[] = ARTIST_NAMES.map((name, index) => ({
    id: `artist-${index}`,
    name,
    image: artFor(`${name} portrait`),
    popularity: Math.round(clamp(38 + rng() * 56, 10, 96)),
    followers: Math.round(15_000 + rng() * 2_400_000),
    genres: genresFor(name),
  }));

  const tracks: Track[] = [];
  const usedTitles = new Set<string>();

  artists.forEach((artist) => {
    const count = 4 + Math.floor(rng() * 4);
    const genre = artist.genres[0] as Genre;
    for (let index = 0; index < count; index += 1) {
      let title = `${pick(rng, TITLE_A)} ${pick(rng, TITLE_B)}`;
      let suffix = 1;
      while (usedTitles.has(`${artist.name}:${title}`)) {
        suffix += 1;
        title = `${pick(rng, TITLE_A)} ${pick(rng, TITLE_B)}, Pt. ${suffix}`;
      }
      usedTitles.add(`${artist.name}:${title}`);

      const releaseYear = pick(rng, RELEASE_YEARS);
      const album = pick(rng, ALBUMS);
      const id = `track-${tracks.length}`;
      tracks.push({
        id,
        name: title,
        artist: artist.name,
        artistId: artist.id,
        artists: [artist.name],
        album,
        image: artFor(`${artist.name}:${album}`),
        releaseYear,
        popularity: Math.round(clamp(artist.popularity + between(rng, -18, 10), 6, 98)),
        previewUrl: null,
        durationMs: Math.round(between(rng, 148, 322) * 1000),
        genres: artist.genres,
        audio: makeAudio(genre, rng, releaseYear),
      });
    }
  });

  const plays: Play[] = [];
  const weights = tracks.map((track) => track.popularity ** 1.35);
  const cumulative: number[] = [];
  let running = 0;
  for (const weight of weights) {
    running += weight;
    cumulative.push(running);
  }

  const favouriteOrder = tracks
    .map((track, index) => ({ index, score: track.popularity + rng() * 55 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 26)
    .map((entry) => entry.index);

  const hours = hourWeights();
  const hourTotal = hours.reduce((sum, value) => sum + value, 0);

  function chooseHour(): number {
    let roll = rng() * hourTotal;
    for (let hour = 0; hour < 24; hour += 1) {
      roll -= hours[hour];
      if (roll <= 0) return hour;
    }
    return 22;
  }

  function chooseTrack(): number {
    if (rng() < 0.52) return pick(rng, favouriteOrder);
    let roll = rng() * running;
    let low = 0;
    let high = cumulative.length - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (cumulative[middle] < roll) low = middle + 1;
      else high = middle;
    }
    return low;
  }

  for (let day = 0; day < 420; day += 1) {
    const date = new Date(now - (419 - day) * DAY);
    const weekday = date.getDay();
    const weekend = weekday === 0 || weekday === 6;
    const recentBoost = day > 360 ? 3 : day > 300 ? 1.5 : 0;
    const count = Math.max(2, Math.round(5 + rng() * 7 + (weekend ? 4 : 0) + recentBoost));

    for (let play = 0; play < count; play += 1) {
      const trackIndex = chooseTrack();
      const hour = chooseHour();
      const dayStart = new Date(now - (419 - day) * DAY);
      dayStart.setHours(0, 0, 0, 0);
      const at = Math.min(
        dayStart.getTime() +
          hour * 3_600_000 +
          Math.floor(rng() * 60) * 60_000 +
          Math.floor(rng() * 60) * 1000,
        now - 60_000
      );
      plays.push({ trackId: tracks[trackIndex].id, at });
    }
  }

  const trackById = new Map(tracks.map((track) => [track.id, track]));
  const artistById = new Map(artists.map((artist) => [artist.id, artist]));

  function rangeFor(days: number | null): { tracks: Track[]; artists: Artist[] } {
    const cutoff = days === null ? 0 : now - days * DAY;
    const trackCounts = new Map<string, number>();
    const artistCounts = new Map<string, number>();

    for (const play of plays) {
      if (play.at < cutoff) continue;
      const track = trackById.get(play.trackId);
      if (!track) continue;
      trackCounts.set(track.id, (trackCounts.get(track.id) ?? 0) + 1);
      artistCounts.set(track.artistId, (artistCounts.get(track.artistId) ?? 0) + 1);
    }

    const topTracks = [...trackCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 50)
      .map(([id, count]) => ({ ...(trackById.get(id) as Track), plays: count }));

    const topArtists = [...artistCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 50)
      .map(([id, count]) => ({ ...(artistById.get(id) as Artist), plays: count }));

    return { tracks: topTracks, artists: topArtists };
  }

  const ranges: Record<Range, { tracks: Track[]; artists: Artist[] }> = {
    short_term: rangeFor(28),
    medium_term: rangeFor(182),
    long_term: rangeFor(null),
  };

  const history = plays
    .flatMap((play) => {
      const track = trackById.get(play.trackId);
      return track ? [entryFromTrack(play.at, track)] : [];
    })
    .sort((a, b) => b.at - a.at);

  return {
    mode: "demo",
    user: { id: "demo-listener", name: "Demo Listener", image: artFor("demo listener") },
    ranges,
    plays,
    history,
    audioAvailable: true,
    fetchedAt: now,
  };
}

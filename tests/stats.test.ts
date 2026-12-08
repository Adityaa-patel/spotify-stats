import { describe, expect, it } from "vitest";
import { listeningAge, obscurity, topGenre } from "../src/stats";
import type { Artist, Track } from "../src/types";

const artist = (name: string, genres: string[]): Artist => ({
  id: name,
  name,
  image: null,
  url: "",
  genres,
  popularity: 50,
});

const track = (popularity: number, releaseYear: number): Track => ({
  id: String(popularity),
  name: "Track",
  artist: "Artist",
  artistId: "Artist",
  album: "Album",
  image: null,
  url: "",
  releaseYear,
  durationMs: 180_000,
  popularity,
});

describe("stats", () => {
  it("weights the top artist's genre highest", () => {
    expect(topGenre([artist("A", ["ambient"]), artist("B", ["house", "ambient"])])).toBe("ambient");
  });

  it("averages release years by rank", () => {
    expect(listeningAge([track(50, 2024), track(50, 1984)])).toBe(2011);
  });

  it("labels obscure, older taste", () => {
    const result = obscurity([track(10, 1980), track(20, 1985)]);
    expect(result.score).toBeGreaterThan(70);
    expect(result.label).toBe("Underground tastemaker");
  });

  it("handles empty input", () => {
    expect(topGenre([])).toBe("n/a");
    expect(obscurity([]).label).toBe("No data");
  });
});

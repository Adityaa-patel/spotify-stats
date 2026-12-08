import { describe, expect, it } from "vitest";
import { compareTaste, tasteLabel } from "../src/social";
import type { Artist, Track } from "../src/types";

const artist = (id: string, genres: string[]): Artist => ({
  id,
  name: id,
  image: null,
  url: "",
  genres,
  popularity: 50,
});

const track = (id: string): Track => ({
  id,
  name: id,
  artist: "Artist",
  artistId: "artist",
  album: "Album",
  image: null,
  url: "",
  releaseYear: 2024,
  durationMs: 180_000,
  popularity: 50,
});

describe("compareTaste", () => {
  it("scores identical taste at 100", () => {
    const taste = {
      artists: [artist("a", ["indie pop"]), artist("b", ["house"])],
      tracks: [track("t1"), track("t2")],
    };
    const result = compareTaste(taste, taste);
    expect(result.score).toBe(100);
    expect(result.sharedArtists).toEqual(["a", "b"]);
  });

  it("scores disjoint taste at 0", () => {
    const result = compareTaste(
      { artists: [artist("a", ["indie pop"])], tracks: [track("t1")] },
      { artists: [artist("z", ["metal"])], tracks: [track("t9")] }
    );
    expect(result.score).toBe(0);
    expect(result.sharedGenres).toEqual([]);
  });

  it("scores partial overlap in between", () => {
    const result = compareTaste(
      {
        artists: [artist("a", ["indie pop"]), artist("b", ["house"])],
        tracks: [track("t1"), track("t2")],
      },
      {
        artists: [artist("a", ["indie pop"]), artist("c", ["jazz"])],
        tracks: [track("t1"), track("t3")],
      }
    );
    expect(result.score).toBeGreaterThan(0);
    expect(result.score).toBeLessThan(100);
    expect(result.sharedArtists).toEqual(["a"]);
  });

  it("labels scores", () => {
    expect(tasteLabel(90)).toBe("same rotation");
    expect(tasteLabel(10)).toBe("almost no overlap");
  });
});

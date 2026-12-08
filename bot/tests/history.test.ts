import { describe, expect, it } from "vitest";
import { summarizeHistory } from "../src/history";
import type { PlayRow } from "../src/types";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 8, 18, 0, 0);

function play(daysAgo: number, trackId: string, overrides: Partial<PlayRow> = {}): PlayRow {
  return {
    trackId,
    playedAt: NOW - daysAgo * DAY,
    name: `Track ${trackId}`,
    artist: "Velvet Static",
    album: "Night Geometry",
    image: null,
    durationMs: 180_000,
    releaseYear: 2024,
    ...overrides,
  };
}

describe("summarizeHistory", () => {
  it("counts plays, hours and unique entities", () => {
    const summary = summarizeHistory(
      [play(0, "a"), play(1, "b", { artist: "North Arcade" })],
      "short_term",
      NOW
    );
    expect(summary.plays).toBe(2);
    expect(summary.hoursMilliseconds).toBe(360_000);
    expect(summary.uniqueArtists).toBe(2);
    expect(summary.uniqueTracks).toBe(2);
  });

  it("computes current and longest streaks", () => {
    const plays = [play(0, "a"), play(1, "b"), play(2, "c"), play(10, "d")];
    const summary = summarizeHistory(plays, "long_term", NOW);
    expect(summary.currentStreak).toBe(3);
    expect(summary.longestStreak).toBe(3);
  });

  it("filters by range", () => {
    const plays = [play(1, "recent"), play(40, "older")];
    expect(summarizeHistory(plays, "short_term", NOW).plays).toBe(1);
    expect(summarizeHistory(plays, "medium_term", NOW).plays).toBe(2);
  });

  it("groups albums and finds the track on repeat", () => {
    const plays = [
      play(0, "a", { album: "Soft Focus", name: "Afterglow" }),
      play(1, "a", { album: "Soft Focus", name: "Afterglow" }),
      play(2, "b", { album: "Interiors", name: "Orbit" }),
    ];
    const summary = summarizeHistory(plays, "short_term", NOW);
    expect(summary.albums[0]).toMatchObject({ name: "Soft Focus", count: 2 });
    expect(summary.onRepeat?.play.trackId).toBe("a");
    expect(summary.onRepeat?.count).toBe(2);
  });

  it("lists artists first seen in the last 30 days", () => {
    const plays = [
      play(2, "a", { artist: "New Artist" }),
      play(100, "b", { artist: "Old Artist" }),
    ];
    const summary = summarizeHistory(plays, "long_term", NOW);
    expect(summary.discoveries.map((item) => item.artist)).toEqual(["New Artist"]);
  });
});

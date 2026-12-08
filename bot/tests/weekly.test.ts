import { describe, expect, it } from "vitest";
import { weeklyChart } from "../src/history";
import type { PlayRow } from "../src/types";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 9, 18, 0, 0);

function play(daysAgo: number, id: string, artist = "Artist"): PlayRow {
  return {
    trackId: id,
    playedAt: NOW - daysAgo * DAY,
    name: `Track ${id}`,
    artist,
    album: "Album",
    image: null,
    durationMs: 120_000,
    releaseYear: 2024,
  };
}

describe("weeklyChart", () => {
  it("counts the current and previous week", () => {
    const chart = weeklyChart(
      [play(1, "a"), play(2, "b"), play(9, "c")],
      NOW
    );
    expect(chart.plays).toBe(2);
    expect(chart.previousPlays).toBe(1);
    expect(chart.delta).toBe(1);
  });

  it("ranks tracks, artists and albums", () => {
    const chart = weeklyChart(
      [play(1, "a", "One"), play(2, "a", "One"), play(3, "b", "Two")],
      NOW
    );
    expect(chart.tracks[0]).toMatchObject({ trackId: "a", count: 2 });
    expect(chart.artists[0]).toMatchObject({ name: "One", count: 2 });
    expect(chart.albums[0]).toMatchObject({ name: "Album", count: 2 });
  });

  it("returns null delta with no previous week", () => {
    expect(weeklyChart([play(1, "a")], NOW).delta).toBeNull();
  });
});

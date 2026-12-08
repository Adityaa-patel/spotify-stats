import { useEffect, useMemo, useRef, useState } from "react";
import type { Dataset, Range } from "../types";
import {
  listeningAge,
  obscurity,
  rangeTracks,
  sonicProfile,
  topGenres,
} from "../lib/analyze";
import { RANGE_LABEL } from "../lib/format";
import { paletteFor } from "../lib/palette";
import { drawCard, downloadCard, type CardData, type CardStyle } from "../lib/shareCard";
import { EmptyState } from "./EmptyState";

interface WrappedProps {
  dataset: Dataset;
  range: Range;
}

export function Wrapped({ dataset, range }: WrappedProps) {
  const [style, setStyle] = useState<CardStyle>("sleeve");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const card = useMemo<CardData | null>(() => {
    const tracks = rangeTracks(dataset, range);
    const artists = dataset.ranges[range].artists;
    if (!tracks.length) return null;

    const palette = paletteFor(artists[0]?.name ?? dataset.user.name);
    const profile = sonicProfile(tracks);
    const genres = topGenres(tracks, 1);
    const score = obscurity(tracks);

    return {
      user: dataset.user.name,
      rangeLabel: RANGE_LABEL[range],
      mode: dataset.mode,
      paletteFrom: palette.from,
      paletteTo: palette.to,
      accent: palette.accent,
      artists: artists.slice(0, 6).map((artist) => ({ name: artist.name, plays: artist.plays })),
      track: tracks[0]?.name ?? "n/a",
      trackArtist: tracks[0]?.artist ?? "",
      genre: genres[0]?.name ?? "n/a",
      age: listeningAge(tracks),
      obscurity: score.score,
      obscurityLabel: score.label,
      energy: profile.energy,
      danceability: profile.danceability,
      valence: profile.valence,
      tempo: profile.tempo,
    };
  }, [dataset, range]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !card) return;

    let cancelled = false;
    const paint = () => {
      if (!cancelled) drawCard(canvas, card, style);
    };

    paint();
    void document.fonts.ready.then(paint);

    return () => {
      cancelled = true;
    };
  }, [card, style]);

  if (!card) {
    return <EmptyState title="Nothing to print yet" hint="Pick a range with a few plays first." />;
  }

  const dimensions = style === "receipt" ? "720 × 1280" : "1080 × 1080";

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-dim">Sleeve</p>
        <h1 className="mt-1 font-serif text-4xl leading-none text-paper sm:text-5xl">
          Take the record home.
        </h1>
        <p className="mt-2 max-w-lg text-[12px] leading-relaxed text-muted">
          Two printable formats, generated on a canvas at full resolution. Nothing is uploaded.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,360px)_1fr]">
        <div className="flex flex-col gap-4">
          <div className="panel p-4">
            <h2 className="mb-3 font-mono text-[10px] uppercase tracking-[0.16em] text-dim">
              Format
            </h2>
            <div className="flex gap-2" role="group" aria-label="Card format">
              {(["sleeve", "receipt"] as CardStyle[]).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setStyle(option)}
                  aria-pressed={style === option}
                  className={`flex-1 rounded-lg border px-3 py-2 text-left transition-colors duration-150 ${
                    style === option
                      ? "border-paper/40 bg-paper/[0.06] text-paper"
                      : "border-line text-muted hover:border-paper/25 hover:text-paper"
                  }`}
                >
                  <span className="block text-[12px] capitalize">{option}</span>
                  <span className="font-mono text-[10px] text-dim">
                    {option === "sleeve" ? "square" : "tall"}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="panel p-4">
            <h2 className="mb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-dim">
              Export
            </h2>
            <p className="mb-3 font-mono text-[10px] text-muted">{dimensions} px · PNG</p>
            <button
              type="button"
              onClick={() => canvasRef.current && downloadCard(canvasRef.current, style)}
              className="accent-bg w-full rounded-lg px-4 py-2.5 text-sm font-semibold transition-transform duration-150 hover:-translate-y-0.5"
            >
              Download PNG
            </button>
            <p className="mt-3 text-[11px] leading-relaxed text-muted">
              The card uses your top artists, signature track, sonic averages and obscurity score.
              Re-render by switching range.
            </p>
          </div>
        </div>

        <div className="panel flex items-center justify-center p-4 sm:p-8">
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={`Shareable ${style} card for ${card.user}`}
            className="h-auto w-full max-w-[440px] rounded-xl border border-line shadow-[0_30px_80px_rgba(0,0,0,0.45)]"
          >
            A {style} card for {card.user}: {card.track}, top artists {card.artists
              .slice(0, 3)
              .map((artist) => artist.name)
              .join(", ")}.
          </canvas>
        </div>
      </div>
    </div>
  );
}

import { useMemo } from "react";
import { motion } from "framer-motion";
import type { Dataset, Range } from "../types";
import {
  decades,
  moodPoints,
  rangeTracks,
  sonicProfile,
  summarize,
  topGenres,
} from "../lib/analyze";
import { RANGE_LABEL, formatNumber, percent } from "../lib/format";
import { paletteFor } from "../lib/palette";
import { EmptyState } from "./EmptyState";
import { MoodQuadrant } from "./MoodQuadrant";
import { SonicRadar } from "./SonicRadar";
import { Decades } from "./Decades";

interface OverviewProps {
  dataset: Dataset;
  range: Range;
}

interface MetricProps {
  label: string;
  value: string;
  detail: string;
  accent?: boolean;
}

function Metric({ label, value, detail, accent = false }: MetricProps) {
  return (
    <div className="panel flex min-w-0 flex-col gap-1 p-4 sm:p-5">
      <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-dim">{label}</span>
      <span
        className={`truncate font-serif text-3xl leading-none sm:text-4xl ${
          accent ? "accent-text" : "text-paper"
        }`}
        title={value}
      >
        {value}
      </span>
      <span className="truncate text-[11px] text-muted">{detail}</span>
    </div>
  );
}

export function Overview({ dataset, range }: OverviewProps) {
  const view = useMemo(() => {
    const tracks = rangeTracks(dataset, range);
    const artists = dataset.ranges[range].artists;
    const accent = paletteFor(artists[0]?.name ?? dataset.user.name).accent;
    return {
      tracks,
      accent,
      genres: topGenres(tracks, 6),
      profile: sonicProfile(tracks),
      moods: moodPoints(tracks),
      decades: decades(tracks),
      summary: summarize(dataset, range),
    };
  }, [dataset, range]);

  if (!view.tracks.length) {
    return (
      <EmptyState
        title="No listening data in this window"
        hint="Try a wider time range, or play a few tracks and refresh."
      />
    );
  }

  const { summary, profile, accent } = view;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-dim">
            Readout / {RANGE_LABEL[range]}
          </p>
          <h1 className="text-balance mt-1 font-serif text-4xl leading-[1.05] text-paper sm:text-5xl">
            This is your listening, decoded.
          </h1>
        </div>
        <p className="max-w-xs text-[11px] leading-relaxed text-muted">
          Built from your top {formatNumber(summary.uniqueTracks)} tracks and{" "}
          {formatNumber(summary.uniqueArtists)} artists in this window.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric
          label="Top genre"
          value={summary.topGenre === "—" ? "—" : summary.topGenre.replace(/\b\w/g, (char) => char.toUpperCase())}
          detail={`${percent(view.genres[0]?.share ?? 0)} of the rotation`}
          accent
        />
        <Metric
          label="Listening age"
          value={String(summary.age)}
          detail="average release year"
        />
        <Metric
          label="Obscurity"
          value={String(Math.round(summary.obscurity.score))}
          detail={summary.obscurity.label}
        />
        <Metric
          label="On rotation"
          value={formatNumber(summary.uniqueArtists)}
          detail="unique artists"
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-5">
        <motion.section
          layout
          className="panel flex flex-col p-5 lg:col-span-3"
          aria-labelledby="sonic-heading"
        >
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <h2 id="sonic-heading" className="text-sm font-medium text-paper">
              Sonic profile
            </h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-dim">
              {profile.estimated ? "estimated" : "audio features"}
            </span>
          </div>
          <SonicRadar profile={profile} accent={accent} />
          <div className="mt-3 grid grid-cols-3 gap-3 border-t border-line pt-3">
            {[
              ["Energy", profile.energy],
              ["Dance", profile.danceability],
              ["Mood", profile.valence],
            ].map(([label, value]) => (
              <div key={String(label)} className="flex flex-col gap-1">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-dim">
                  {label}
                </span>
                <span className="text-lg tabular-nums text-paper">{percent(Number(value))}</span>
              </div>
            ))}
          </div>
          {profile.estimated && (
            <p className="mt-3 text-[11px] leading-relaxed text-muted">
              Spotify retired audio features for new apps, so these values are estimated from
              genre, era, and popularity. The shape still tracks the rotation.
            </p>
          )}
        </motion.section>

        <section className="panel flex flex-col p-5 lg:col-span-2" aria-labelledby="mood-heading">
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <h2 id="mood-heading" className="text-sm font-medium text-paper">
              Mood map
            </h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-dim">
              valence × energy
            </span>
          </div>
          <MoodQuadrant points={view.moods} accent={accent} />
        </section>
      </div>

      <div className="grid gap-3 lg:grid-cols-5">
        <section className="panel p-5 lg:col-span-3" aria-labelledby="decades-heading">
          <div className="mb-4 flex items-baseline justify-between gap-3">
            <h2 id="decades-heading" className="text-sm font-medium text-paper">
              Era distribution
            </h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-dim">
              by release year
            </span>
          </div>
          <Decades stats={view.decades} accent={accent} />
        </section>

        <section className="panel flex flex-col justify-between p-5 lg:col-span-2" aria-labelledby="genres-heading">
          <div>
            <div className="mb-4 flex items-baseline justify-between gap-3">
              <h2 id="genres-heading" className="text-sm font-medium text-paper">
                Genre split
              </h2>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-dim">
                top {Math.min(6, view.genres.length)}
              </span>
            </div>
            <ul className="flex flex-col gap-2.5">
              {view.genres.map((genre, index) => (
                <li key={genre.name} className="grid grid-cols-[18px_1fr_44px] items-center gap-2">
                  <span className="font-mono text-[10px] text-dim">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <div className="min-w-0">
                    <div className="mb-1 truncate text-[13px] capitalize text-paper">{genre.name}</div>
                    <div className="h-1 overflow-hidden rounded-full bg-line-soft">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${(genre.share / (view.genres[0]?.share || 1)) * 100}%`, background: accent }}
                      />
                    </div>
                  </div>
                  <span className="text-right font-mono text-[10px] tabular-nums text-dim">
                    {Math.round(genre.share * 100)}%
                  </span>
                </li>
              ))}
            </ul>
            {view.genres.length === 0 && (
              <p className="text-[12px] leading-relaxed text-muted">
                Spotify did not return genre tags for these artists.
              </p>
            )}
          </div>
          <p className="mt-5 border-t border-line pt-3 text-[11px] leading-relaxed text-muted">
            {summary.obscurity.label === "Mainstream staple"
              ? "You are squarely in the centre of the cultural conversation."
              : "Your average track sits outside the obvious charts — the algorithm approves."}
          </p>
        </section>
      </div>
    </div>
  );
}

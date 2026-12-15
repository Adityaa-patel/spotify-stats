import { useMemo, type CSSProperties } from "react";
import type { Dataset, Range } from "../types";
import {
  calendarWeeks,
  rangeDays,
  summarizeHistory,
} from "../lib/history";
import { RANGE_LABEL, formatListeningTime, formatNumber } from "../lib/format";
import { paletteFor } from "../lib/palette";
import { Artwork } from "./Artwork";
import { EmptyState } from "./EmptyState";

interface HistoryProps {
  dataset: Dataset;
  range: Range;
  onClearHistory: () => void;
}

const shortDate = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });
const stamp = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

function Metric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="panel p-4">
      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-dim">{label}</p>
      <p className="mt-1 font-serif text-3xl text-paper tabular-nums">{value}</p>
      <p className="mt-1 text-[11px] text-muted">{detail}</p>
    </div>
  );
}

export function History({ dataset, range, onClearHistory }: HistoryProps) {
  const view = useMemo(() => {
    const summary = summarizeHistory(dataset.history, range);
    const weeks = calendarWeeks(dataset.history, rangeDays(range));
    const accent = paletteFor(dataset.ranges[range].artists[0]?.name ?? dataset.user.name).accent;
    return { summary, weeks, accent };
  }, [dataset, range]);

  const { summary, weeks, accent } = view;

  if (!dataset.history.length || summary.plays === 0) {
    return (
      <EmptyState
        title="No plays recorded in this window"
        hint={
          dataset.mode === "live"
            ? "Live history starts empty and fills as the app sees your recent plays."
            : "Try a wider range."
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-dim">
            History / {RANGE_LABEL[range]}
          </p>
          <h1 className="mt-1 font-serif text-4xl leading-none text-paper sm:text-5xl">
            The record so far.
          </h1>
        </div>
        {dataset.mode === "live" && (
          <button
            type="button"
            onClick={() => {
              if (window.confirm("Clear the locally stored listening history?")) onClearHistory();
            }}
            className="rounded-full border border-line px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-muted transition-colors hover:border-red-400/40 hover:text-red-200"
          >
            Clear local history
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric
          label="Scrobbles"
          value={formatNumber(summary.plays)}
          detail="plays in this window"
        />
        <Metric
          label="Listening time"
          value={formatListeningTime(summary.hoursMilliseconds)}
          detail={`${formatNumber(summary.uniqueTracks)} unique tracks`}
        />
        <Metric
          label="Current streak"
          value={`${summary.currentStreak}d`}
          detail="all-time · consecutive listening days"
        />
        <Metric
          label="Longest streak"
          value={`${summary.longestStreak}d`}
          detail={`all-time · ${formatNumber(summary.uniqueArtists)} artists`}
        />
      </div>

      <section className="panel p-5" aria-labelledby="calendar-heading">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="calendar-heading" className="text-sm font-medium text-paper">
            Listening calendar
          </h2>
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-dim">
            {RANGE_LABEL[range]}
          </span>
        </div>
        <div className="scroll-thin overflow-x-auto pb-1">
          <div className="flex gap-[3px]" role="img" aria-label="Daily play counts for the selected range">
            {weeks.map((week, weekIndex) => (
              <div key={weekIndex} className="flex flex-col gap-[3px]">
                {week.map((cell, dayIndex) =>
                  cell ? (
                    <div
                      key={dayIndex}
                      className="heat h-2.5 w-2.5"
                      style={{ "--level": `${cell.level}%` } as CSSProperties}
                      title={`${cell.label}: ${cell.count} play${cell.count === 1 ? "" : "s"}`}
                    />
                  ) : (
                    <div key={dayIndex} className="h-2.5 w-2.5" />
                  )
                )}
              </div>
            ))}
          </div>
        </div>
        <div className="mt-3 flex items-center justify-end gap-1.5">
          <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-dim">less</span>
          {[0, 20, 40, 60, 80, 100].map((level) => (
            <span
              key={level}
              className="heat h-2.5 w-2.5"
              style={{ "--level": `${level}%` } as CSSProperties}
              aria-hidden="true"
            />
          ))}
          <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-dim">more</span>
        </div>
      </section>

      <div className="grid gap-3 lg:grid-cols-2">
        <section className="panel p-5" aria-labelledby="albums-heading">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <h2 id="albums-heading" className="text-sm font-medium text-paper">
              Top albums
            </h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-dim">
              by plays
            </span>
          </div>
          <ol className="flex flex-col gap-3">
            {summary.albums.map((album, index) => (
              <li key={`${album.name}:${album.artist}`} className="flex items-center gap-3">
                <span className="w-4 text-right font-mono text-[10px] tabular-nums text-dim">
                  {index + 1}
                </span>
                <Artwork src={album.image} alt={`${album.name} cover`} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] text-paper" title={album.name}>
                    {album.name}
                  </p>
                  <p className="truncate text-[11px] text-muted">{album.artist}</p>
                </div>
                <span className="font-mono text-[10px] tabular-nums text-dim">
                  {formatNumber(album.count)}
                </span>
              </li>
            ))}
          </ol>
        </section>

        <section className="panel p-5" aria-labelledby="recent-heading">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <h2 id="recent-heading" className="text-sm font-medium text-paper">
              Recent plays
            </h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-dim">
              newest first
            </span>
          </div>
          <ul className="flex flex-col gap-2.5">
            {summary.recent.map((entry) => (
              <li key={`${entry.at}:${entry.id}`} className="flex items-center gap-3">
                <Artwork src={entry.image} alt={`${entry.album} cover`} size={30} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] text-paper">{entry.name}</p>
                  <p className="truncate text-[10.5px] text-muted">{entry.artist}</p>
                </div>
                <span className="shrink-0 font-mono text-[9.5px] text-dim">
                  {stamp.format(new Date(entry.at))}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <section className="panel p-5" aria-labelledby="discoveries-heading">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <h2 id="discoveries-heading" className="text-sm font-medium text-paper">
              First seen in the last 30 days
            </h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-dim">
              artists
            </span>
          </div>
          {summary.discoveries.length ? (
            <ul className="flex flex-col gap-2">
              {summary.discoveries.map((discovery) => (
                <li
                  key={discovery.artist}
                  className="flex items-baseline justify-between gap-3 border-b border-line-soft pb-2 last:border-0"
                >
                  <span className="truncate text-[12.5px] text-paper">{discovery.artist}</span>
                  <span className="shrink-0 font-mono text-[9.5px] text-dim">
                    first {shortDate.format(new Date(discovery.firstAt))}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[11.5px] leading-relaxed text-muted">
              No new artists in the last 30 days of history.
            </p>
          )}
        </section>

        <section className="panel flex flex-col gap-4 p-5" aria-labelledby="repeat-heading">
          <div className="flex items-baseline justify-between gap-2">
            <h2 id="repeat-heading" className="text-sm font-medium text-paper">
              On repeat
            </h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-dim">
              last 7 days
            </span>
          </div>
          {summary.onRepeat ? (
            <div className="flex items-center gap-3">
              <Artwork
                src={summary.onRepeat.entry.image}
                alt={`${summary.onRepeat.entry.album} cover`}
                size={54}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] text-paper">{summary.onRepeat.entry.name}</p>
                <p className="truncate text-[11px] text-muted">{summary.onRepeat.entry.artist}</p>
              </div>
              <span className="font-mono text-[11px]" style={{ color: accent }}>
                {summary.onRepeat.count}x
              </span>
            </div>
          ) : (
            <p className="text-[11.5px] text-muted">Nothing repeated in the last week yet.</p>
          )}

          <div className="border-t border-line pt-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-dim">Busiest day</p>
            <p className="mt-1 text-[13px] text-paper">
              {summary.busiest
                ? `${summary.busiest.label}, ${formatNumber(summary.busiest.count)} plays`
                : "No plays in this window"}
            </p>
          </div>

          <p className="mt-auto border-t border-line pt-3 text-[10.5px] leading-relaxed text-muted">
            {dataset.mode === "live"
              ? "Live history is stored in this browser and grows as you open the app. Spotify only sends the last 50 plays per request."
              : "Built from the generated 14-month sample history."}
          </p>
        </section>
      </div>
    </div>
  );
}

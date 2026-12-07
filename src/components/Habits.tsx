import { useMemo } from "react";
import type { Dataset, Range } from "../types";
import { habits, rangeTracks } from "../lib/analyze";
import { formatHour, formatNumber, percent } from "../lib/format";
import { paletteFor } from "../lib/palette";
import { EmptyState } from "./EmptyState";
import { Heatmap } from "./Heatmap";

interface HabitsProps {
  dataset: Dataset;
  range: Range;
}

const WEEKDAYS = Array.from({ length: 7 }, (_, index) =>
  new Intl.DateTimeFormat("en", { weekday: "short" }).format(new Date(2024, 0, 7 + index))
);

function formatWindow(hour: number): string {
  return `${formatHour(hour)}–${formatHour((hour + 1) % 24)}`;
}

export function HabitsView({ dataset, range }: HabitsProps) {
  const view = useMemo(() => {
    const tracks = rangeTracks(dataset, range);
    return {
      habits: habits(dataset, range),
      accent: paletteFor(dataset.ranges[range].artists[0]?.name ?? dataset.user.name).accent,
      hasTracks: tracks.length > 0,
    };
  }, [dataset, range]);

  const { habits: data, accent } = view;

  if (!view.hasTracks || data.total === 0) {
    return (
      <EmptyState
        title="No plays in this window"
        hint="Spotify only shares recent plays, so a quiet week can look empty here."
      />
    );
  }

  const maxWeekday = Math.max(...data.weekdays, 1);
  const weekendShare = data.weekend / data.total;
  const lateShare = data.lateNight / data.total;
  const peakDay = data.weekdays.indexOf(Math.max(...data.weekdays));

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-dim">Habits</p>
        <h1 className="mt-1 font-serif text-4xl leading-none text-paper sm:text-5xl">
          When you press play.
        </h1>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="panel p-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-dim">Peak hour</p>
          <p className="mt-1 font-serif text-3xl text-paper">{formatWindow(data.peakHour)}</p>
          <p className="mt-1 text-[11px] text-muted">most plays land here</p>
        </div>
        <div className="panel p-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-dim">Late night</p>
          <p className="mt-1 font-serif text-3xl text-paper">{percent(lateShare)}</p>
          <p className="mt-1 text-[11px] text-muted">between 10 pm &amp; 4 am</p>
        </div>
        <div className="panel p-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-dim">Weekend</p>
          <p className="mt-1 font-serif text-3xl text-paper">{percent(weekendShare)}</p>
          <p className="mt-1 text-[11px] text-muted">of all plays</p>
        </div>
        <div className="panel p-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-dim">Busiest day</p>
          <p className="mt-1 font-serif text-3xl text-paper">{WEEKDAYS[peakDay]}</p>
          <p className="mt-1 text-[11px] text-muted">{formatNumber(data.weekdays[peakDay])} plays</p>
        </div>
      </div>

      <section className="panel p-5" aria-labelledby="heatmap-heading">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="heatmap-heading" className="text-sm font-medium text-paper">
            Hour × weekday
          </h2>
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-dim">
            {formatNumber(data.total)} plays
          </span>
        </div>
        <Heatmap matrix={data.matrix} />
        <p className="mt-4 border-t border-line pt-3 text-[11px] leading-relaxed text-muted">
          {dataset.mode === "demo"
            ? "Sample history spans 14 months, so the pattern is stable."
            : "Live mode only exposes your last 50 plays, so treat this as a recent snapshot."}
        </p>
      </section>

      <div className="grid gap-3 lg:grid-cols-2">
        <section className="panel p-5" aria-labelledby="week-heading">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <h2 id="week-heading" className="text-sm font-medium text-paper">
              Across the week
            </h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-dim">
              plays
            </span>
          </div>
          <ul className="flex flex-col gap-2.5">
            {data.weekdays.map((count, index) => (
              <li key={WEEKDAYS[index]} className="grid grid-cols-[34px_1fr_46px] items-center gap-3">
                <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-dim">
                  {WEEKDAYS[index]}
                </span>
                <div className="h-1.5 overflow-hidden rounded-full bg-line-soft">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${(count / maxWeekday) * 100}%`,
                      background: index === 0 || index === 6 ? accent : "#5c5c68",
                    }}
                  />
                </div>
                <span className="text-right font-mono text-[10px] tabular-nums text-dim">
                  {formatNumber(count)}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel flex flex-col justify-between p-5" aria-labelledby="split-heading">
          <div>
            <div className="mb-4 flex items-baseline justify-between gap-2">
              <h2 id="split-heading" className="text-sm font-medium text-paper">
                Weekday vs weekend
              </h2>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-dim">
                share
              </span>
            </div>
            <div className="flex h-2.5 overflow-hidden rounded-full bg-line-soft">
              <div style={{ width: `${(1 - weekendShare) * 100}%`, background: "#5c5c68" }} />
              <div style={{ width: `${weekendShare * 100}%`, background: accent }} />
            </div>
            <div className="mt-3 flex justify-between text-[11px] text-muted">
              <span>
                <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#5c5c68]" aria-hidden="true" />
                Weekday {percent(1 - weekendShare)}
              </span>
              <span>
                <span
                  className="mr-1.5 inline-block h-2 w-2 rounded-full"
                  style={{ background: accent }}
                  aria-hidden="true"
                />
                Weekend {percent(weekendShare)}
              </span>
            </div>
          </div>

          <p className="mt-6 border-t border-line pt-3 text-[11px] leading-relaxed text-muted">
            {lateShare > 0.25
              ? "A quarter of your listening happens after dark. The night shift is doing the heavy lifting."
              : "Most of your listening happens at civilized hours, which is more than most people can say."}
          </p>
        </section>
      </div>
    </div>
  );
}

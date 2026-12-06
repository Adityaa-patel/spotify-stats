import type { CSSProperties } from "react";
import { formatHour } from "../lib/format";

interface HeatmapProps {
  matrix: number[][];
}

const WEEKDAYS = Array.from({ length: 7 }, (_, index) =>
  new Intl.DateTimeFormat("en", { weekday: "short" }).format(new Date(2024, 0, 7 + index))
);

export function Heatmap({ matrix }: HeatmapProps) {
  const max = Math.max(1, ...matrix.flat());
  const total = matrix.flat().reduce((sum, value) => sum + value, 0);

  return (
    <div className="scroll-thin overflow-x-auto">
      <div className="min-w-[560px]">
        <div className="mb-1 flex gap-[3px] pl-9">
          {Array.from({ length: 24 }, (_, hour) => (
            <div
              key={hour}
              className="flex-1 text-center font-mono text-[9px] text-dim"
              aria-hidden="true"
            >
              {hour % 3 === 0 ? formatHour(hour).replace(":00", "") : ""}
            </div>
          ))}
        </div>

        <div
          role="img"
          aria-label={`Listening heatmap by weekday and hour, ${total} plays total, busiest cell ${max}`}
          className="flex flex-col gap-[3px]"
        >
          {matrix.map((row, day) => (
            <div key={WEEKDAYS[day]} className="flex items-center gap-2">
              <span className="w-7 shrink-0 font-mono text-[9px] uppercase tracking-[0.08em] text-dim">
                {WEEKDAYS[day]}
              </span>
              <div className="flex flex-1 gap-[3px]">
                {row.map((count, hour) => {
                  const level = count === 0 ? 0 : Math.max(8, Math.round((count / max) * 100));
                  return (
                    <div
                      key={hour}
                      className="heat flex-1"
                      style={{ "--level": `${level}%` } as CSSProperties}
                      title={`${WEEKDAYS[day]} ${formatHour(hour)} — ${count} play${count === 1 ? "" : "s"}`}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-3 flex items-center justify-end gap-1.5 pl-9">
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
      </div>
    </div>
  );
}

import { motion, useReducedMotion } from "framer-motion";
import type { Range } from "../types";
import { RANGES, RANGE_SHORT } from "../lib/format";

interface RangeTabsProps {
  value: Range;
  onChange: (range: Range) => void;
}

export function RangeTabs({ value, onChange }: RangeTabsProps) {
  const reduceMotion = useReducedMotion();

  return (
    <div
      className="inline-flex items-center gap-1 rounded-full border border-line bg-panel/70 p-1"
      role="group"
      aria-label="Time range"
    >
      {RANGES.map((range) => {
        const active = range === value;
        return (
          <button
            key={range}
            type="button"
            onClick={() => onChange(range)}
            aria-pressed={active}
            className={`relative rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 ${
              active ? "text-ink" : "text-muted hover:text-paper"
            }`}
          >
            {active && (
              <motion.span
                layoutId="range-pill"
                className="absolute inset-0 rounded-full"
                style={{ background: "var(--accent)" }}
                transition={
                  reduceMotion
                    ? { duration: 0 }
                    : { type: "spring", stiffness: 420, damping: 34 }
                }
              />
            )}
            <span className="relative">{RANGE_SHORT[range]}</span>
          </button>
        );
      })}
    </div>
  );
}

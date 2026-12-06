import type { DecadeStat } from "../lib/analyze";

interface DecadesProps {
  stats: DecadeStat[];
  accent: string;
}

export function Decades({ stats, accent }: DecadesProps) {
  const max = Math.max(...stats.map((stat) => stat.share), 0.001);

  return (
    <div className="flex flex-col gap-2.5">
      {stats.map((stat) => (
        <div key={stat.decade} className="grid grid-cols-[56px_1fr_48px] items-center gap-3">
          <span className="font-mono text-[11px] text-muted">{stat.decade}s</span>
          <div className="h-1.5 overflow-hidden rounded-full bg-line-soft">
            <div
              className="h-full rounded-full transition-[width] duration-500"
              style={{ width: `${(stat.share / max) * 100}%`, background: accent }}
            />
          </div>
          <span className="text-right font-mono text-[10px] tabular-nums text-dim">
            {Math.round(stat.share * 100)}%
          </span>
        </div>
      ))}
    </div>
  );
}

import type { Mode, Range, UserProfile, View } from "../types";
import { RANGE_LABEL } from "../lib/format";
import { vars } from "../lib/css";
import { Artwork } from "./Artwork";
import { RangeTabs } from "./RangeTabs";

const VIEWS: Array<{ id: View; label: string }> = [
  { id: "overview", label: "Readout" },
  { id: "rankings", label: "Rankings" },
  { id: "habits", label: "Habits" },
  { id: "history", label: "History" },
  { id: "social", label: "Social" },
  { id: "wrapped", label: "Sleeve" },
];

interface HeaderProps {
  user: UserProfile;
  mode: Mode;
  view: View;
  onView: (view: View) => void;
  range: Range;
  onRange: (range: Range) => void;
  onExit: () => void;
  audioAvailable: boolean;
}

export function Header({
  user,
  mode,
  view,
  onView,
  range,
  onRange,
  onExit,
  audioAvailable,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-line/80 bg-ink/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-5 py-3">
        <button
          type="button"
          onClick={() => onView("overview")}
          className="flex items-center gap-2.5"
          aria-label="spotify-stats, go to readout"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full border border-line bg-panel">
            <span className="eq" style={{ height: 12 }} aria-hidden="true">
              <span style={vars({ "--h": 55 })} />
              <span style={vars({ "--h": 90, "--d": "0.15s" })} />
              <span style={vars({ "--h": 35, "--d": "0.3s" })} />
            </span>
          </span>
          <span className="font-mono text-[13px] tracking-tight text-paper">spotify-stats</span>
        </button>

        <nav className="ml-6 hidden items-center gap-1 lg:flex" aria-label="Views">
          {VIEWS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onView(item.id)}
              aria-current={view === item.id ? "page" : undefined}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                view === item.id
                  ? "bg-paper/10 text-paper"
                  : "text-muted hover:bg-paper/5 hover:text-paper"
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="ml-auto flex min-w-0 items-center gap-3">
          <div className="hidden items-center gap-2 sm:flex">
            <Artwork src={user.image} alt={`${user.name} avatar`} size={26} rounded="full" />
            <span className="max-w-[140px] truncate text-xs text-muted">{user.name}</span>
          </div>
          <button
            type="button"
            onClick={onExit}
            className="rounded-full border border-line px-3 py-1.5 text-[11px] text-muted transition-colors duration-150 hover:border-paper/30 hover:text-paper"
          >
            {mode === "demo" ? "Exit demo" : "Disconnect"}
          </button>
        </div>
      </div>

      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 border-t border-line/60 px-5 py-2.5">
        <RangeTabs value={range} onChange={onRange} />
        <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-dim">
          {RANGE_LABEL[range]}
        </span>
        <span className="hidden h-3 w-px bg-line sm:block" aria-hidden="true" />
        <span className="font-mono text-[11px] text-dim">
          {mode === "demo" ? "sample library" : "live account"}
          {mode === "live" ? " · habits use the last 50 plays" : ""}
        </span>
        {!audioAvailable && (
          <span className="rounded-full border border-line px-2 py-0.5 font-mono text-[10px] text-muted">
            sonic profile estimated
          </span>
        )}
      </div>
    </header>
  );
}

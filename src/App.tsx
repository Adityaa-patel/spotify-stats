import { useEffect, useRef, useState } from "react";
import type { Dataset, Range, View } from "./types";
import { buildDemoDataset } from "./lib/demo";
import { paletteFor } from "./lib/palette";
import { vars } from "./lib/css";
import {
  beginLogin,
  getClientId,
  handleCallback,
  hasTokens,
  isConfigured,
  loadLiveDataset,
  logout,
  redirectUri,
  setClientId,
  SpotifyError,
} from "./lib/spotify";
import { HabitsView } from "./components/Habits";
import { Header } from "./components/Header";
import { Landing } from "./components/Landing";
import { Overview } from "./components/Overview";
import { Rankings } from "./components/Rankings";
import { Wrapped } from "./components/Wrapped";

const VIEW_IDS: View[] = ["overview", "rankings", "habits", "wrapped"];
const RANGE_IDS: Range[] = ["short_term", "medium_term", "long_term"];
const NAV: Array<{ id: View; label: string }> = [
  { id: "overview", label: "Readout" },
  { id: "rankings", label: "Rankings" },
  { id: "habits", label: "Habits" },
  { id: "wrapped", label: "Sleeve" },
];

function readHash(): { view: View; range: Range } {
  const raw = window.location.hash.replace(/^#\/?/, "");
  const [viewPart, rangePart] = raw.split("/");
  return {
    view: VIEW_IDS.includes(viewPart as View) ? (viewPart as View) : "overview",
    range: RANGE_IDS.includes(rangePart as Range) ? (rangePart as Range) : "medium_term",
  };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function Splash() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-5">
      <span className="eq text-[var(--accent)]" style={{ height: 28 }} aria-hidden="true">
        <span style={vars({ "--h": 40 })} />
        <span style={vars({ "--h": 90, "--d": "0.12s" })} />
        <span style={vars({ "--h": 65, "--d": "0.24s" })} />
        <span style={vars({ "--h": 80, "--d": "0.36s" })} />
      </span>
      <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted">Tuning in…</p>
    </div>
  );
}

export default function App() {
  const initial = readHash();
  const [dataset, setDataset] = useState<Dataset | null>(null);
  const [range, setRange] = useState<Range>(initial.range);
  const [view, setView] = useState<View>(initial.view);
  const [loading, setLoading] = useState(() => {
    const callback = window.location.pathname.endsWith("/callback");
    return callback || hasTokens();
  });
  const [error, setError] = useState<string | null>(null);
  const [configured, setConfigured] = useState(() => isConfigured());
  const [clientIdValue, setClientIdValue] = useState(() => getClientId());
  const [refreshing, setRefreshing] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const boot = async () => {
      const isCallback = window.location.pathname.endsWith("/callback");
      try {
        if (isCallback) {
          await handleCallback();
          const live = await loadLiveDataset();
          setDataset(live);
          setLoading(false);
          return;
        }
        if (hasTokens()) {
          const live = await loadLiveDataset();
          setDataset(live);
        }
      } catch (caught) {
        setError(messageOf(caught));
        if (caught instanceof SpotifyError && caught.status === 401) logout();
        if (isCallback) window.history.replaceState({}, "", "/");
      } finally {
        setLoading(false);
      }
    };

    void boot();
  }, []);

  useEffect(() => {
    if (!dataset) {
      document.documentElement.style.setProperty("--accent", "#b7f0a1");
      return;
    }
    const top = dataset.ranges[range].artists[0]?.name ?? dataset.user.name;
    document.documentElement.style.setProperty("--accent", paletteFor(top).accent);
  }, [dataset, range]);

  useEffect(() => {
    if (!dataset) return;
    const next = `#${view}/${range}`;
    if (window.location.hash !== next) {
      window.history.replaceState(null, "", next);
    }
  }, [dataset, view, range]);

  useEffect(() => {
    if (!dataset) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  }, [view, dataset]);

  async function connect() {
    setError(null);
    try {
      await beginLogin();
    } catch (caught) {
      setError(messageOf(caught));
    }
  }

  function startDemo() {
    setError(null);
    setDataset(buildDemoDataset());
    setView("overview");
  }

  function exit() {
    if (dataset?.mode === "live") logout();
    setDataset(null);
    setView("overview");
    setError(null);
    window.history.replaceState({}, "", window.location.pathname);
  }

  function saveClientId(next: string) {
    setClientId(next);
    setClientIdValue(next);
    setConfigured(isConfigured());
  }

  async function refresh() {
    if (dataset?.mode !== "live") return;
    setRefreshing(true);
    setError(null);
    try {
      const live = await loadLiveDataset();
      setDataset(live);
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setRefreshing(false);
    }
  }

  if (loading) {
    return (
      <div className="grain min-h-dvh">
        <Splash />
      </div>
    );
  }

  if (!dataset) {
    return (
      <div className="grain min-h-dvh">
        <Landing
          configured={configured}
          clientId={clientIdValue}
          redirect={redirectUri()}
          error={error}
          onDemo={startDemo}
          onConnect={() => void connect()}
          onSaveClientId={saveClientId}
          onDismissError={() => setError(null)}
        />
      </div>
    );
  }

  return (
    <div className="grain min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-paper focus:px-3 focus:py-2 focus:text-sm focus:text-ink"
      >
        Skip to content
      </a>

      <Header
        user={dataset.user}
        mode={dataset.mode}
        view={view}
        onView={setView}
        range={range}
        onRange={setRange}
        onExit={exit}
        audioAvailable={dataset.audioAvailable}
      />

      <main id="main" className="mx-auto max-w-6xl px-5 py-6 pb-28 md:pb-10">
        {error && (
          <div
            role="alert"
            className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-red-400/25 bg-red-400/[0.06] px-4 py-3 text-[12px] text-red-100"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-red-200/70 transition-colors hover:text-red-100"
              aria-label="Dismiss error"
            >
              ✕
            </button>
          </div>
        )}

        {view === "overview" && <Overview dataset={dataset} range={range} />}
        {view === "rankings" && <Rankings dataset={dataset} range={range} />}
        {view === "habits" && <HabitsView dataset={dataset} range={range} />}
        {view === "wrapped" && <Wrapped dataset={dataset} range={range} />}

        <footer className="mt-8 flex flex-wrap items-center gap-3 border-t border-line pt-4 text-[10.5px] text-dim">
          <span className="font-mono uppercase tracking-[0.12em]">
            {dataset.mode === "demo" ? "Sample library" : "Live Spotify"}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            refreshed{" "}
            {new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" }).format(
              new Date(dataset.fetchedAt)
            )}
          </span>
          {dataset.mode === "live" && (
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={refreshing}
              className="rounded-full border border-line px-3 py-1 font-mono uppercase tracking-[0.12em] transition-colors hover:border-paper/30 hover:text-paper disabled:opacity-50"
            >
              {refreshing ? "Refreshing…" : "Refresh"}
            </button>
          )}
          <span className="ml-auto hidden sm:inline">Not affiliated with Spotify</span>
        </footer>
      </main>

      <nav
        aria-label="Views"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-ink/95 backdrop-blur md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="grid grid-cols-4">
          {NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              aria-current={view === item.id ? "page" : undefined}
              className={`py-3 text-center text-[11px] transition-colors ${
                view === item.id ? "text-paper" : "text-muted"
              }`}
            >
              <span
                className="mx-auto mb-1 block h-1 w-1 rounded-full"
                style={{ background: view === item.id ? "var(--accent)" : "transparent" }}
                aria-hidden="true"
              />
              {item.label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}

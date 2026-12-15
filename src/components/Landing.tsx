import { useState, type FormEvent } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { vars } from "../lib/css";

interface LandingProps {
  configured: boolean;
  clientId: string;
  redirect: string;
  error: string | null;
  connecting: boolean;
  onDemo: () => void;
  onConnect: () => void;
  onSaveClientId: (value: string) => void;
  onDismissError: () => void;
}

export function Landing({
  configured,
  clientId,
  redirect,
  error,
  connecting,
  onDemo,
  onConnect,
  onSaveClientId,
  onDismissError,
}: LandingProps) {
  const [setupOpen, setSetupOpen] = useState(false);
  const [value, setValue] = useState(clientId);
  const [copied, setCopied] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const reduceMotion = useReducedMotion();

  async function copyRedirect() {
    try {
      await navigator.clipboard.writeText(redirect);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  function saveClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = value.trim();
    if (trimmed && !/^[0-9a-f]{32}$/i.test(trimmed)) {
      setFormError("Spotify client IDs are 32 hex characters. Check the value in the dashboard.");
      return;
    }
    setFormError(null);
    onSaveClientId(trimmed);
    if (trimmed) setSetupOpen(false);
  }

  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-paper focus:px-3 focus:py-2 focus:text-sm focus:text-ink"
      >
        Skip to content
      </a>
      <main id="main" className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div
          className="absolute -right-32 -top-24 h-[420px] w-[420px] rounded-full blur-3xl"
          style={{ background: "color-mix(in oklab, var(--accent) 16%, transparent)" }}
        />
        <div className="absolute -bottom-40 left-1/4 h-[360px] w-[360px] rounded-full bg-paper/[0.03] blur-3xl" />
      </div>

      <div className="relative mx-auto flex max-w-6xl flex-col gap-12 px-5 pb-16 pt-10 lg:grid lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:gap-10 lg:pb-24 lg:pt-16">
        <div className="rise">
          <div className="mb-5 flex items-center gap-3">
            <span className="eq text-[var(--accent)]" aria-hidden="true">
              <span style={vars({ "--h": 45 })} />
              <span style={vars({ "--h": 85, "--d": "0.1s" })} />
              <span style={vars({ "--h": 60, "--d": "0.2s" })} />
              <span style={vars({ "--h": 95, "--d": "0.3s" })} />
              <span style={vars({ "--h": 40, "--d": "0.4s" })} />
            </span>
            <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-muted">
              Spotify listening report
            </span>
          </div>

          <h1 className="text-balance max-w-xl font-serif text-6xl leading-[0.94] text-paper sm:text-7xl lg:text-[86px]">
            Your taste,
            <br />
            <span className="italic accent-text">on the record.</span>
          </h1>

          <p className="mt-6 max-w-md text-pretty text-[13.5px] leading-relaxed text-muted">
            A readout of the last four weeks, six months, or all time: top artists, sonic
            fingerprint, listening habits, scrobble streaks, and one printable sleeve.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-6 flex items-start justify-between gap-3 rounded-xl border border-red-400/25 bg-red-400/[0.06] px-4 py-3 text-[12px] text-red-100"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={onDismissError}
                className="text-red-200/70 transition-colors hover:text-red-100"
                aria-label="Dismiss error"
              >
                ✕
              </button>
            </div>
          )}

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={onDemo}
              className="accent-bg rounded-full px-6 py-3 text-sm font-semibold transition-transform duration-150 hover:-translate-y-0.5"
            >
              Try the sample library
            </button>
            <button
              type="button"
              onClick={() => {
                if (configured) onConnect();
                else setSetupOpen(true);
              }}
              disabled={connecting}
              aria-busy={connecting}
              className="rounded-full border border-line bg-panel/60 px-6 py-3 text-sm text-paper transition-colors duration-150 hover:border-paper/30 disabled:cursor-wait disabled:opacity-60"
            >
              {connecting
                ? "Connecting…"
                : configured
                  ? "Connect Spotify"
                  : "Set up live mode"}
            </button>
          </div>

          <p className="mt-4 max-w-md text-[11px] leading-relaxed text-dim">
            The sample library is generated locally and needs no account. Live mode uses OAuth
            PKCE; tokens stay in this browser, except the access token is sent to the
            configured bot API for the Social view.
          </p>

          <section className="mt-8">
            <button
              type="button"
              onClick={() => setSetupOpen((open) => !open)}
              aria-expanded={setupOpen}
              aria-controls="setup-body"
              className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted underline decoration-line underline-offset-4 transition-colors hover:text-paper"
            >
              {setupOpen ? "Hide live mode setup" : "Live mode setup"}
            </button>

            {setupOpen && (
              <div id="setup-body" className="panel-soft mt-3 max-w-xl p-4 sm:p-5">
                <h2 id="setup-heading" className="mb-3 text-sm font-medium text-paper">
                  Connect your account
                </h2>
                <ol className="mb-4 list-decimal space-y-2 pl-4 text-[12px] leading-relaxed text-muted">
                  <li>
                    Create an app in the{" "}
                    <a
                      href="https://developer.spotify.com/dashboard"
                      target="_blank"
                      rel="noreferrer"
                      className="text-paper underline decoration-line underline-offset-4 hover:decoration-paper"
                    >
                      Spotify developer dashboard
                    </a>
                    .
                  </li>
                  <li>
                    Add this exact redirect URI:
                    <span className="mt-1 flex items-center gap-2 rounded-md border border-line bg-ink/60 px-2 py-1.5">
                      <code className="min-w-0 flex-1 truncate font-mono text-[10.5px] text-paper">
                        {redirect}
                      </code>
                      <button
                        type="button"
                        onClick={copyRedirect}
                        className="rounded border border-line px-2 py-1 text-[10px] text-muted transition-colors hover:text-paper"
                      >
                        {copied ? "Copied" : "Copy"}
                      </button>
                    </span>
                  </li>
                  <li>
                    Put the client ID in <code className="font-mono text-[11px]">.env</code> as{" "}
                    <code className="font-mono text-[11px]">VITE_SPOTIFY_CLIENT_ID</code>, or paste
                    it below for this browser only.
                  </li>
                </ol>

                <form onSubmit={saveClient} className="flex flex-col gap-2 sm:flex-row">
                  <div className="flex-1">
                    <label
                      htmlFor="client-id"
                      className="mb-1 block font-mono text-[9.5px] uppercase tracking-[0.12em] text-dim"
                    >
                      Spotify client ID
                    </label>
                    <input
                      id="client-id"
                      name="clientId"
                      value={value}
                      onChange={(event) => {
                        setValue(event.target.value);
                        if (formError) setFormError(null);
                      }}
                      placeholder="e.g. 4f9a1c…"
                      autoComplete="off"
                      spellCheck={false}
                      aria-invalid={formError ? true : undefined}
                      aria-describedby={formError ? "client-id-error" : undefined}
                      className="w-full rounded-md border border-line bg-ink/70 px-3 py-2 font-mono text-[12px] text-paper placeholder:text-dim focus:border-[var(--accent)]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="self-end rounded-md border border-line px-4 py-2 text-[12px] text-paper transition-colors hover:border-paper/30"
                  >
                    Save
                  </button>
                </form>
                {formError && (
                  <p id="client-id-error" role="alert" className="mt-2 text-[11px] leading-relaxed text-red-200">
                    {formError}
                  </p>
                )}
                <p className="mt-2 text-[10.5px] text-dim">
                  No client secret is used. Redirect URI must match exactly, including the{" "}
                  <code className="font-mono">/callback</code> path.
                </p>
              </div>
            )}
          </section>
        </div>

        <div className="relative mx-auto w-full max-w-[420px] lg:mx-0" aria-hidden="true">
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 24, rotate: -2 }}
            animate={{ opacity: 1, y: 0, rotate: -2 }}
            transition={{ duration: 0.7, ease: "easeOut" }}
            className="relative overflow-hidden rounded-2xl border border-line bg-panel shadow-[0_40px_120px_rgba(0,0,0,0.55)]"
          >
            <div className="flex aspect-square flex-col justify-between p-6">
              <div
                className="absolute inset-0"
                style={{
                  background:
                    "radial-gradient(120% 100% at 100% 0%, #2a3a4a 0%, #12141a 55%, #0b0b10 100%)",
                }}
              />
              <div className="relative flex items-start justify-between">
                <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-paper/50">
                  Spotify-stats / sample sleeve
                </span>
                <span className="rounded-full border border-paper/15 px-2 py-0.5 font-mono text-[8.5px] uppercase tracking-[0.14em] text-paper/60">
                  No. 001
                </span>
              </div>

              <div className="relative flex flex-1 items-center justify-center">
                <div className="vinyl-disc rotate-slow flex h-52 w-52 items-center justify-center rounded-full">
                  <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#d8b45a]">
                    <div className="h-2 w-2 rounded-full bg-ink" />
                  </div>
                </div>
              </div>

              <div className="relative">
                <p className="font-serif text-3xl leading-none text-paper">Demo Listener</p>
                <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.16em] text-paper/50">
                  All time · 4,180 plays
                </p>
                <div className="mt-4 grid grid-cols-3 gap-3 border-t border-paper/10 pt-3">
                  {[
                    ["Age", "2009"],
                    ["Obscurity", "64"],
                    ["Genre", "indie pop"],
                  ].map(([label, number]) => (
                    <div key={label}>
                      <p className="font-mono text-[8px] uppercase tracking-[0.14em] text-paper/40">
                        {label}
                      </p>
                      <p className="mt-0.5 truncate text-[12px] text-paper/90">{number}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>

          <div className="absolute -bottom-5 -left-4 rounded-full border border-line bg-ink/90 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-muted shadow-lg">
            1080 × 1080 PNG
          </div>
          <div className="absolute -right-3 -top-4 rounded-full border border-line bg-ink/90 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-muted shadow-lg">
            no login needed
          </div>
        </div>
      </div>

      <footer className="relative mx-auto max-w-6xl px-5 pb-8">
        <p className="border-t border-line pt-4 text-[10.5px] leading-relaxed text-dim">
          Demo data is generated locally. Live data is fetched directly from Spotify and kept in
          this browser. Not affiliated with Spotify.
        </p>
      </footer>
      </main>
    </>
  );
}

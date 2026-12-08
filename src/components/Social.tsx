import { useEffect, useState } from "react";
import type { Dataset, Range } from "../types";
import { RANGE_LABEL, formatListeningTime, formatNumber } from "../lib/format";
import { getAccessToken } from "../lib/spotify";
import {
  botApiConfigured,
  fetchComparison,
  fetchLeaderboard,
  fetchSocialMe,
  fetchSocialUsers,
  SocialApiError,
  tasteLabel,
  type Comparison,
  type LeaderboardRow,
  type SocialMe,
  type SocialUser,
} from "../lib/social";
import { Artwork } from "./Artwork";
import { EmptyState } from "./EmptyState";

interface SocialProps {
  dataset: Dataset;
  range: Range;
}

function Metric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="panel p-4">
      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-dim">{label}</p>
      <p className="mt-1 font-serif text-3xl text-paper tabular-nums">{value}</p>
      <p className="mt-1 text-[11px] text-muted">{detail}</p>
    </div>
  );
}

export function Social({ dataset, range }: SocialProps) {
  const configured = botApiConfigured();
  const [me, setMe] = useState<SocialMe | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [board, setBoard] = useState<LeaderboardRow[]>([]);
  const [users, setUsers] = useState<SocialUser[]>([]);
  const [target, setTarget] = useState("");
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [loading, setLoading] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!configured || dataset.mode !== "live") return;

    let active = true;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const access = await getAccessToken();
        const profile = await fetchSocialMe(access, range);
        if (!active) return;
        setToken(access);
        setMe(profile);
        setTarget("");
        setComparison(null);

        if (profile.linked) {
          const [leaderboard, linkedUsers] = await Promise.all([
            fetchLeaderboard(access),
            fetchSocialUsers(access),
          ]);
          if (!active) return;
          setBoard(leaderboard.rows);
          setUsers(linkedUsers.users.filter((user) => user.discordId !== profile.discordId));
        } else {
          setBoard([]);
          setUsers([]);
        }
      } catch (caught) {
        if (!active) return;
        setError(
          caught instanceof SocialApiError || caught instanceof Error
            ? caught.message
            : "Could not reach the bot API."
        );
        setMe(null);
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [configured, dataset.mode, range, reload]);

  async function compare() {
    if (!token || !target) return;
    setComparing(true);
    setError(null);
    try {
      setComparison(await fetchComparison(token, target, range));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Comparison failed.");
    } finally {
      setComparing(false);
    }
  }

  if (!configured) {
    return (
      <EmptyState
        title="Social data needs the bot API"
        hint="Set VITE_BOT_API_URL to the public URL of the Discord bot, then rebuild the web app. The bot exposes /api/social/* for this page."
      />
    );
  }

  if (dataset.mode !== "live") {
    return (
      <EmptyState
        title="Social lives on your live account"
        hint="The sample library has no Discord link. Connect Spotify first, then this page reads the bot's data for the same Spotify account."
      />
    );
  }

  if (loading || (!me && !error)) {
    return <div className="panel px-6 py-14 text-center text-sm text-muted">Loading social data…</div>;
  }

  if (error && !me) {
    return (
      <div className="flex flex-col gap-4">
        <div role="alert" className="rounded-xl border border-red-400/25 bg-red-400/[0.06] px-4 py-3 text-[12px] text-red-100">
          {error}
        </div>
        <button type="button" onClick={() => setReload((value) => value + 1)} className="self-start rounded-full border border-line px-4 py-2 text-xs text-paper">
          Try again
        </button>
      </div>
    );
  }

  if (!me) return null;

  if (!me.linked) {
    return (
      <div className="flex flex-col gap-4">
        <EmptyState
          title="This Spotify account is not linked to the bot"
          hint="In Discord, run /link and sign in with this same Spotify account. Then reload this page. The bot and the web app share the Spotify identity, not a separate login."
        />
        <p className="text-center font-mono text-[10px] uppercase tracking-[0.14em] text-dim">
          Discord user · {me.spotifyName}
        </p>
      </div>
    );
  }

  const profile = me;
  const comparisonLabel = comparison ? tasteLabel(comparison.score) : "";

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-dim">
            Social / {RANGE_LABEL[range]}
          </p>
          <h1 className="mt-1 font-serif text-4xl leading-none text-paper sm:text-5xl">
            {profile.name}, in public.
          </h1>
          <p className="mt-2 text-[11px] text-muted">
            {formatNumber(profile.followers)} followers · {formatNumber(profile.following)} following ·{" "}
            {formatNumber(profile.loved)} loved tracks
          </p>
        </div>
        <button
          type="button"
          onClick={() => setReload((value) => value + 1)}
          className="rounded-full border border-line px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-muted transition-colors hover:border-paper/30 hover:text-paper"
        >
          Refresh
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-400/25 bg-red-400/[0.06] px-4 py-3 text-[12px] text-red-100">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric label="Scrobbles" value={formatNumber(profile.plays)} detail="stored plays" />
        <Metric
          label="Listening time"
          value={formatListeningTime(profile.hoursMilliseconds)}
          detail="across stored plays"
        />
        <Metric label="Streak" value={`${profile.currentStreak}d`} detail={`best ${profile.longestStreak}d`} />
        <Metric
          label="Obscurity"
          value={String(Math.round(profile.obscurity))}
          detail={profile.obscurityLabel}
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <section className="panel p-5" aria-labelledby="social-self">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <h2 id="social-self" className="text-sm font-medium text-paper">
              On record
            </h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-dim">Discord</span>
          </div>
          <p className="font-serif text-2xl text-paper">{profile.topArtist}</p>
          <p className="mt-1 text-[12px] text-muted">
            {profile.topTrack} · {profile.genre} · {profile.age}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {profile.topArtists.map((artist) => (
              <a
                key={artist.name}
                href={artist.url}
                target="_blank"
                rel="noreferrer"
                className="rounded-full border border-line px-3 py-1 text-[11px] text-muted transition-colors hover:border-paper/30 hover:text-paper"
              >
                {artist.name}
              </a>
            ))}
          </div>
        </section>

        <section className="panel p-5" aria-labelledby="social-leaderboard">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <h2 id="social-leaderboard" className="text-sm font-medium text-paper">
              Leaderboard
            </h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-dim">scrobbles</span>
          </div>
          <ol className="flex flex-col gap-2">
            {board.map((row, index) => (
              <li key={`${row.name}:${index}`} className="flex items-baseline justify-between gap-3">
                <span className="truncate text-[12px] text-paper">
                  <span className="mr-2 font-mono text-[10px] text-dim">{index + 1}</span>
                  {row.name}
                </span>
                <span className="font-mono text-[10.5px] tabular-nums text-muted">
                  {formatNumber(row.value)}
                </span>
              </li>
            ))}
            {!board.length && <li className="text-[11px] text-muted">Nobody has plays yet.</li>}
          </ol>
        </section>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <section className="panel p-5" aria-labelledby="social-compare">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <h2 id="social-compare" className="text-sm font-medium text-paper">
              Compare taste
            </h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-dim">
              top 25 artists & tracks
            </span>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <label className="sr-only" htmlFor="compare-user">
              Discord user
            </label>
            <select
              id="compare-user"
              value={target}
              onChange={(event) => setTarget(event.target.value)}
              className="min-w-0 flex-1 rounded-md border border-line bg-ink/70 px-3 py-2 text-[12px] text-paper"
            >
              <option value="">Pick a linked user…</option>
              {users.map((user) => (
                <option key={user.discordId} value={user.discordId}>
                  {user.displayName}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void compare()}
              disabled={!target || comparing}
              className="accent-bg rounded-md px-4 py-2 text-[12px] font-semibold disabled:cursor-wait disabled:opacity-60"
            >
              {comparing ? "Comparing…" : "Compare"}
            </button>
          </div>

          {comparison ? (
            <div className="mt-4">
              <div className="flex items-baseline gap-3">
                <span className="font-serif text-5xl text-paper">{comparison.score}%</span>
                <span className="text-[12px] text-muted">
                  with {comparison.target.name} · {comparisonLabel}
                </span>
              </div>
              <div className="mt-3 space-y-2 text-[11.5px] leading-relaxed text-muted">
                <p>Artists: {comparison.sharedArtists.join(", ") || "none"}</p>
                <p>Tracks: {comparison.sharedTracks.join(", ") || "none"}</p>
                <p>Genres: {comparison.sharedGenres.join(", ") || "none"}</p>
              </div>
            </div>
          ) : (
            <p className="mt-4 text-[11.5px] leading-relaxed text-muted">
              Both accounts need a Spotify link in Discord. The bot fetches the top items and scores the overlap.
            </p>
          )}
        </section>

        <section className="panel p-5" aria-labelledby="social-shouts">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <h2 id="social-shouts" className="text-sm font-medium text-paper">
              Shouts
            </h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-dim">on your profile</span>
          </div>
          {profile.shouts.length ? (
            <ul className="flex flex-col gap-3">
              {profile.shouts.map((shout, index) => (
                <li key={`${shout.createdAt}:${index}`} className="border-b border-line-soft pb-2 last:border-0">
                  <p className="text-[12px] text-paper">{shout.message}</p>
                  <p className="mt-1 font-mono text-[9.5px] uppercase tracking-[0.1em] text-dim">
                    {shout.authorName} ·{" "}
                    {new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(
                      new Date(shout.createdAt)
                    )}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[11.5px] text-muted">No shouts yet. Leave them with /shout in Discord.</p>
          )}
        </section>
      </div>

      <div className="panel p-4">
        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-dim">Top tracks</p>
        <ul className="mt-3 flex flex-col gap-2">
          {profile.topTracks.map((track, index) => (
            <li key={`${track.name}:${index}`} className="flex items-center gap-3">
              <span className="w-4 text-right font-mono text-[10px] text-dim">{index + 1}</span>
              <Artwork src={track.image} alt={`${track.name} cover`} size={28} />
              <a
                href={track.url}
                target="_blank"
                rel="noreferrer"
                className="min-w-0 flex-1 truncate text-[12px] text-paper hover:text-[var(--accent)]"
              >
                {track.name}
              </a>
              <span className="truncate text-[10.5px] text-muted">{track.artist}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

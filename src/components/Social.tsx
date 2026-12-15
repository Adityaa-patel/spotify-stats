import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Dataset, Range } from "../types";
import { RANGE_LABEL, formatListeningTime, formatNumber } from "../lib/format";
import { getAccessToken } from "../lib/spotify";
import {
  botApiConfigured,
  fetchComparison,
  fetchLeaderboard,
  fetchRecent,
  fetchSocialMe,
  fetchSocialUsers,
  fetchUserProfile,
  fetchWeekly,
  followUser,
  loveTrack,
  sendShout,
  SocialApiError,
  tasteLabel,
  unfollowUser,
  type Comparison,
  type LeaderboardMetric,
  type LeaderboardRow,
  type RecentPlay,
  type SocialMe,
  type SocialProfile,
  type SocialUser,
  type WeeklyChart,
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

function leaderboardValue(metric: LeaderboardMetric, value: number): string {
  return metric === "hours" ? formatListeningTime(value) : formatNumber(value);
}

/** URLs from the bot API are rendered as links; only ever allow Spotify https. */
function safeSpotifyUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === "open.spotify.com" ? url : null;
  } catch {
    return null;
  }
}

export function Social({ dataset, range }: SocialProps) {
  const configured = botApiConfigured();
  const [me, setMe] = useState<SocialMe | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [board, setBoard] = useState<LeaderboardRow[]>([]);
  const [metric, setMetric] = useState<LeaderboardMetric>("scrobbles");
  const [users, setUsers] = useState<SocialUser[]>([]);
  const [recent, setRecent] = useState<RecentPlay[]>([]);
  const [weekly, setWeekly] = useState<WeeklyChart | null>(null);
  const [target, setTarget] = useState("");
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [viewed, setViewed] = useState<SocialProfile | null>(null);
  const [viewedLoading, setViewedLoading] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [shout, setShout] = useState("");
  const [shoutBusy, setShoutBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const profileRequestRef = useRef(0);
  const compareRequestRef = useRef(0);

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
        setViewed(null);

        if (profile.linked) {
          const [leaderboard, linkedUsers, recentPlays, chart] = await Promise.all([
            fetchLeaderboard(access, metric),
            fetchSocialUsers(access),
            fetchRecent(access),
            fetchWeekly(access),
          ]);
          if (!active) return;
          setBoard(leaderboard.rows);
          setUsers(linkedUsers.users.filter((user) => user.discordId !== profile.discordId));
          setRecent(recentPlays.recent);
          setWeekly(chart.chart);
        } else {
          setBoard([]);
          setUsers([]);
          setRecent([]);
          setWeekly(null);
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
  }, [configured, dataset.mode, dataset.user.id, range, metric, reload]);

  async function compare() {
    if (!token || !target) return;
    const request = (compareRequestRef.current += 1);
    setComparing(true);
    setError(null);
    try {
      const result = await fetchComparison(token, target, range);
      if (request === compareRequestRef.current) setComparison(result);
    } catch (caught) {
      if (request === compareRequestRef.current) {
        setError(caught instanceof Error ? caught.message : "Comparison failed.");
      }
    } finally {
      if (request === compareRequestRef.current) setComparing(false);
    }
  }

  async function openProfile(discordId: string) {
    if (!token) return;
    const request = (profileRequestRef.current += 1);
    setViewedLoading(true);
    setError(null);
    try {
      const profile = await fetchUserProfile(token, discordId, range);
      // A slower earlier click must not overwrite the profile opened last.
      if (request === profileRequestRef.current) setViewed(profile);
    } catch (caught) {
      if (request === profileRequestRef.current) {
        setError(caught instanceof Error ? caught.message : "Could not load that profile.");
      }
    } finally {
      if (request === profileRequestRef.current) setViewedLoading(false);
    }
  }

  async function toggleFollow(user: SocialUser) {
    if (!token) return;
    setFollowBusy(true);
    setError(null);
    try {
      const result = user.following
        ? await unfollowUser(token, user.discordId)
        : await followUser(token, user.discordId);
      setUsers((current) =>
        current.map((item) =>
          item.discordId === user.discordId ? { ...item, following: result.following } : item
        )
      );
      if (viewed?.discordId === user.discordId) {
        setViewed({ ...viewed, isFollowing: result.following });
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update the follow.");
    } finally {
      setFollowBusy(false);
    }
  }

  async function love(item: RecentPlay) {
    if (!token || item.loved) return;
    try {
      await loveTrack(token, item.track.id);
      setRecent((current) =>
        current.map((entry) =>
          entry.track.id === item.track.id ? { ...entry, loved: true } : entry
        )
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not love that track.");
    }
  }

  async function submitShout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !viewed || !shout.trim() || shoutBusy) return;
    setShoutBusy(true);
    setError(null);
    try {
      await sendShout(token, viewed.discordId, shout.trim());
      setShout("");
      setViewed(await fetchUserProfile(token, viewed.discordId, range));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not leave the shout.");
    } finally {
      setShoutBusy(false);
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
        <button
          type="button"
          onClick={() => setReload((value) => value + 1)}
          className="self-start rounded-full border border-line px-4 py-2 text-xs text-paper"
        >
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
          Spotify account · {me.spotifyName}
        </p>
      </div>
    );
  }

  const profile = me;
  const comparisonLabel = comparison ? tasteLabel(comparison.score) : "";
  const deltaLabel =
    weekly?.delta === null || weekly?.delta === undefined
      ? "no previous week"
      : `${weekly.delta >= 0 ? "+" : ""}${Math.round(weekly.delta * 100)}% vs last week`;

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
            {profile.topArtists.map((artist) => {
              const href = safeSpotifyUrl(artist.url);
              const className =
                "rounded-full border border-line px-3 py-1 text-[11px] text-muted transition-colors hover:border-paper/30 hover:text-paper";
              return href ? (
                <a
                  key={artist.name}
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  className={className}
                >
                  {artist.name}
                </a>
              ) : (
                <span key={artist.name} className={className}>
                  {artist.name}
                </span>
              );
            })}
          </div>
          {profile.albums.length > 0 && (
            <div className="mt-4 border-t border-line pt-3">
              <p className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-dim">Top albums</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-muted">
                {profile.albums.map((album) => `${album.name} (${album.count})`).join(" · ")}
              </p>
            </div>
          )}
        </section>

        <section className="panel p-5" aria-labelledby="social-leaderboard">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <h2 id="social-leaderboard" className="text-sm font-medium text-paper">
              Leaderboard
            </h2>
            <select
              value={metric}
              onChange={(event) => setMetric(event.target.value as LeaderboardMetric)}
              aria-label="Leaderboard metric"
              className="rounded-md border border-line bg-ink/70 px-2 py-1 font-mono text-[10px] text-muted"
            >
              <option value="scrobbles">scrobbles</option>
              <option value="hours">hours</option>
              <option value="loved">loved</option>
            </select>
          </div>
          <ol className="flex flex-col gap-2">
            {board.map((row, index) => (
              <li key={`${row.name}:${index}`} className="flex items-baseline justify-between gap-3">
                <span className="truncate text-[12px] text-paper">
                  <span className="mr-2 font-mono text-[10px] text-dim">{index + 1}</span>
                  {row.name}
                </span>
                <span className="font-mono text-[10.5px] tabular-nums text-muted">
                  {leaderboardValue(metric, row.value)}
                </span>
              </li>
            ))}
            {!board.length && <li className="text-[11px] text-muted">Nobody has plays yet.</li>}
          </ol>
        </section>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <section className="panel p-5" aria-labelledby="social-people">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <h2 id="social-people" className="text-sm font-medium text-paper">
              People
            </h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-dim">
              {users.length} linked
            </span>
          </div>
          {users.length ? (
            <ul className="flex flex-col gap-3">
              {users.map((user) => (
                <li key={user.discordId} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-[12px] text-paper">{user.displayName}</span>
                  <button
                    type="button"
                    onClick={() => void openProfile(user.discordId)}
                    className="rounded border border-line px-2 py-1 font-mono text-[9.5px] uppercase tracking-[0.08em] text-muted hover:text-paper"
                  >
                    View
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleFollow(user)}
                    disabled={followBusy}
                    className="rounded border border-line px-2 py-1 font-mono text-[9.5px] uppercase tracking-[0.08em] text-muted hover:text-paper disabled:opacity-50"
                  >
                    {user.following ? "Unfollow" : "Follow"}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[11.5px] text-muted">Nobody else has linked Spotify yet.</p>
          )}
        </section>

        <section className="panel p-5" aria-labelledby="social-viewed">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <h2 id="social-viewed" className="text-sm font-medium text-paper">
              Selected profile
            </h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-dim">
              {viewed ? "Discord" : "pick someone"}
            </span>
          </div>

          {viewedLoading && <p className="text-[11.5px] text-muted">Loading profile…</p>}

          {!viewedLoading && !viewed && (
            <p className="text-[11.5px] leading-relaxed text-muted">
              Pick someone from the list to see their top items, followers and shouts.
            </p>
          )}

          {!viewedLoading && viewed && (
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-serif text-2xl text-paper">{viewed.name}</p>
                  <p className="mt-1 truncate text-[11.5px] text-muted">
                    {viewed.topArtist} · {viewed.topTrack}
                  </p>
                </div>
                {!viewed.isSelf && (
                  <button
                    type="button"
                    onClick={() => {
                      const user = users.find((item) => item.discordId === viewed.discordId);
                      if (user) void toggleFollow(user);
                    }}
                    disabled={followBusy}
                    className="rounded-full border border-line px-3 py-1 text-[10px] text-muted hover:text-paper disabled:opacity-50"
                  >
                    {viewed.isFollowing ? "Unfollow" : "Follow"}
                  </button>
                )}
              </div>
              <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.12em] text-dim">
                {formatNumber(viewed.followers)} followers · {formatNumber(viewed.plays)} plays ·{" "}
                {formatNumber(viewed.loved)} loved
              </p>

              {!viewed.isSelf && (
                <form onSubmit={(event) => void submitShout(event)} className="mt-4 flex gap-2">
                  <label className="sr-only" htmlFor="shout-input">
                    Shout message
                  </label>
                  <input
                    id="shout-input"
                    value={shout}
                    onChange={(event) => setShout(event.target.value)}
                    disabled={shoutBusy}
                    maxLength={140}
                    placeholder="Leave a shout…"
                    className="min-w-0 flex-1 rounded-md border border-line bg-ink/70 px-2 py-1.5 text-[11.5px] text-paper placeholder:text-dim"
                  />
                  <button
                    type="submit"
                    disabled={shoutBusy || !shout.trim()}
                    className="rounded-md border border-line px-3 py-1.5 text-[11px] text-paper disabled:opacity-50"
                  >
                    {shoutBusy ? "Sending…" : "Shout"}
                  </button>
                </form>
              )}

              {viewed.shouts.length > 0 && (
                <ul className="mt-4 flex flex-col gap-2 border-t border-line pt-3">
                  {viewed.shouts.slice(0, 3).map((item, index) => (
                    <li key={`${item.createdAt}:${index}`} className="text-[11.5px] text-muted">
                      <span className="text-paper">{item.message}</span> · {item.authorName}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <section className="panel p-5" aria-labelledby="social-compare">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <h2 id="social-compare" className="text-sm font-medium text-paper">
              Compare taste
            </h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-dim">
              top 25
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

      <div className="grid gap-3 lg:grid-cols-2">
        <section className="panel p-5" aria-labelledby="social-recent">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <h2 id="social-recent" className="text-sm font-medium text-paper">
              Recent plays
            </h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-dim">
              from Discord history
            </span>
          </div>
          {recent.length ? (
            <ul className="flex flex-col gap-2">
              {recent.slice(0, 6).map((item) => (
                <li key={`${item.playedAt}:${item.track.id}`} className="flex items-center gap-2">
                  <Artwork src={item.track.image} alt={`${item.track.album} cover`} size={26} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11.5px] text-paper">{item.track.name}</p>
                    <p className="truncate text-[10px] text-muted">{item.track.artist}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void love(item)}
                    disabled={item.loved}
                    aria-label={item.loved ? "Already loved" : `Love ${item.track.name}`}
                    className="text-[14px] text-muted transition-colors hover:text-[#f778ba] disabled:text-[#f778ba]"
                  >
                    {item.loved ? "♥" : "♡"}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[11.5px] text-muted">No recent plays from the bot yet.</p>
          )}
        </section>

        <section className="panel p-5" aria-labelledby="social-week">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <h2 id="social-week" className="text-sm font-medium text-paper">
              This week
            </h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-dim">
              {weekly ? `${weekly.plays} plays` : "no data"}
            </span>
          </div>
          {weekly ? (
            <>
              <p className="text-[12px] text-muted">
                {formatListeningTime(weekly.hoursMilliseconds)} · {deltaLabel}
              </p>
              {weekly.tracks[0] && (
                <p className="mt-3 font-serif text-xl text-paper">
                  {weekly.tracks[0].name}
                  <span className="ml-2 font-sans text-[11px] text-muted">
                    {weekly.tracks[0].count} plays
                  </span>
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {weekly.artists.slice(0, 5).map((artist) => (
                  <span
                    key={artist.name}
                    className="rounded-full border border-line px-2.5 py-1 text-[10.5px] text-muted"
                  >
                    {artist.name}
                  </span>
                ))}
              </div>
            </>
          ) : (
            <p className="text-[11.5px] text-muted">Nothing stored for this week yet.</p>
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
              {safeSpotifyUrl(track.url) ? (
                <a
                  href={safeSpotifyUrl(track.url) as string}
                  target="_blank"
                  rel="noreferrer"
                  className="min-w-0 flex-1 truncate text-[12px] text-paper hover:text-[var(--accent)]"
                >
                  {track.name}
                </a>
              ) : (
                <span className="min-w-0 flex-1 truncate text-[12px] text-paper">{track.name}</span>
              )}
              <span className="truncate text-[10.5px] text-muted">{track.artist}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

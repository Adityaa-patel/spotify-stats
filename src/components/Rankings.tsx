import { useEffect, useMemo, useState } from "react";
import type { Dataset, Range, Track } from "../types";
import { rangeTracks, topGenres } from "../lib/analyze";
import { formatFollowerCount, formatNumber, percent } from "../lib/format";
import { paletteFor } from "../lib/palette";
import { vars } from "../lib/css";
import { usePreview } from "../hooks/usePreview";
import { Artwork } from "./Artwork";
import { EmptyState } from "./EmptyState";

type Mode = "tracks" | "artists" | "genres";

interface RankingsProps {
  dataset: Dataset;
  range: Range;
}

function PlayButton({
  track,
  playing,
  onToggle,
  disabled,
}: {
  track: Track;
  playing: boolean;
  onToggle: () => void;
  disabled: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      title={disabled ? "Spotify did not provide a preview for this track" : undefined}
      aria-label={
        disabled
          ? "No preview available"
          : playing
            ? `Stop preview of ${track.name}`
            : `Play preview of ${track.name}`
      }
      className="flex h-8 w-8 items-center justify-center rounded-full border border-line text-muted transition-colors duration-150 hover:border-paper/30 hover:text-paper disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-line disabled:hover:text-muted"
    >
      {playing ? (
        <span className="eq is-paused" style={{ height: 12 }} aria-hidden="true">
          <span style={vars({ "--h": 80 })} />
          <span style={vars({ "--h": 45, "--d": "0.12s" })} />
          <span style={vars({ "--h": 65, "--d": "0.24s" })} />
        </span>
      ) : (
        <svg viewBox="0 0 12 12" className="h-3 w-3" aria-hidden="true">
          <path d="M3 1.8v8.4L10.2 6 3 1.8Z" fill="currentColor" />
        </svg>
      )}
    </button>
  );
}

export function Rankings({ dataset, range }: RankingsProps) {
  const [mode, setMode] = useState<Mode>("tracks");
  const { playingId, toggle, stop } = usePreview();

  const view = useMemo(() => {
    const tracks = rangeTracks(dataset, range);
    const artists = dataset.ranges[range].artists;
    return {
      tracks,
      artists,
      genres: topGenres(tracks, 10),
      accent: paletteFor(artists[0]?.name ?? dataset.user.name).accent,
    };
  }, [dataset, range]);

  useEffect(() => {
    stop();
  }, [range, dataset, stop]);

  if (!view.tracks.length) {
    return <EmptyState title="Nothing ranked yet" hint="A wider range usually fills this in." />;
  }

  const tabs: Array<{ id: Mode; label: string }> = [
    { id: "tracks", label: "Tracks" },
    { id: "artists", label: "Artists" },
    { id: "genres", label: "Genres" },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-dim">Rankings</p>
          <h1 className="mt-1 font-serif text-4xl leading-none text-paper sm:text-5xl">
            The heavy rotation.
          </h1>
        </div>
        <div
          className="inline-flex items-center gap-1 rounded-full border border-line bg-panel p-1"
          role="group"
          aria-label="Ranking type"
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMode(tab.id)}
              aria-pressed={mode === tab.id}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 ${
                mode === tab.id ? "bg-paper/10 text-paper" : "text-muted hover:text-paper"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {mode === "tracks" && (
        <section className="panel overflow-hidden" aria-label="Top tracks">
          <ol className="divide-y divide-line-soft">
            {view.tracks.slice(0, 25).map((track, index) => {
              const playing = playingId === track.id;
              const canPlay = Boolean(track.previewUrl) || dataset.mode === "demo";
              return (
                <li key={track.id}>
                  <div
                    className={`flex items-center gap-3 px-3 py-2.5 sm:px-5 ${
                      playing ? "bg-paper/[0.04]" : ""
                    }`}
                  >
                    <span className="w-6 shrink-0 text-right font-mono text-[11px] tabular-nums text-dim">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <Artwork src={track.image} alt={`${track.album} cover`} size={46} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] text-paper" title={track.name}>
                        {track.name}
                      </p>
                      <p className="truncate text-[11.5px] text-muted" title={track.artist}>
                        {track.artist}
                      </p>
                    </div>
                    <div className="hidden w-28 shrink-0 sm:block">
                      <div className="mb-1 flex justify-between font-mono text-[9px] uppercase tracking-[0.1em] text-dim">
                        <span>pop</span>
                        <span className="tabular-nums">{track.popularity}</span>
                      </div>
                      <div className="h-1 overflow-hidden rounded-full bg-line-soft">
                        <div
                          className="h-full rounded-full bg-paper/40"
                          style={{ width: `${track.popularity}%` }}
                        />
                      </div>
                    </div>
                    <span className="hidden w-16 shrink-0 text-right font-mono text-[10px] tabular-nums text-dim sm:block">
                      {track.plays !== undefined
                        ? `${formatNumber(track.plays)} plays`
                        : track.releaseYear ?? "n/a"}
                    </span>
                    <PlayButton
                      track={track}
                      playing={playing}
                      onToggle={() => toggle(track)}
                      disabled={!canPlay}
                    />
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {mode === "artists" && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {view.artists.slice(0, 20).map((artist, index) => (
            <li key={artist.id} className="panel flex flex-col items-center gap-3 p-4 text-center">
              <span className="self-start font-mono text-[10px] text-dim">
                {String(index + 1).padStart(2, "0")}
              </span>
              <Artwork
                src={artist.image}
                alt={`${artist.name} portrait`}
                size={92}
                rounded="full"
              />
              <div className="min-w-0">
                <p className="truncate text-[13px] text-paper" title={artist.name}>
                  {artist.name}
                </p>
                <p className="mt-0.5 truncate text-[10.5px] capitalize text-muted">
                  {artist.genres.slice(0, 2).join(" · ") || "genre unknown"}
                </p>
              </div>
              <div className="mt-auto w-full">
                <div className="h-1 overflow-hidden rounded-full bg-line-soft">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${artist.popularity}%`, background: view.accent }}
                  />
                </div>
                <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.1em] text-dim">
                  {artist.followers > 0
                    ? `${formatFollowerCount(artist.followers)} followers`
                    : `popularity ${artist.popularity}`}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}

      {mode === "genres" && view.genres.length === 0 && (
        <EmptyState
          title="No genre tags"
          hint="Spotify did not return genres for your top artists. Try a wider range."
        />
      )}

      {mode === "genres" && view.genres.length > 0 && (
        <section className="panel p-5" aria-label="Top genres">
          <ul className="flex flex-col gap-4">
            {view.genres.map((genre, index) => (
              <li key={genre.name} className="grid grid-cols-[24px_1fr_52px] items-center gap-3">
                <span className="font-mono text-[11px] text-dim">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div className="min-w-0">
                  <div className="mb-1.5 flex items-baseline justify-between gap-3">
                    <span className="truncate text-[13.5px] capitalize text-paper">{genre.name}</span>
                    <span className="font-mono text-[10px] tabular-nums text-dim">
                      {formatNumber(genre.plays)} plays
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-line-soft">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${(genre.share / (view.genres[0]?.share || 1)) * 100}%`,
                        background: view.accent,
                      }}
                    />
                  </div>
                </div>
                <span className="text-right font-mono text-[10px] tabular-nums text-muted">
                  {percent(genre.share)}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-5 border-t border-line pt-3 text-[11px] leading-relaxed text-muted">
            Genres come from your top artists, weighted by how often you play them in this window.
          </p>
        </section>
      )}
    </div>
  );
}

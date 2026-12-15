import { EmbedBuilder, escapeMarkdown } from "discord.js";
import type { HistorySummary, WeeklyChart } from "./history";
import { rangeLabel } from "./history";
import type { Compatibility } from "./social";
import { tasteLabel } from "./social";
import type { Artist, LovedTrack, Range, Track } from "./types";
import {
  colourFor,
  discordRelative,
  discordShortDate,
  formatHour,
  formatHours,
  formatNumber,
  truncate,
} from "./format";

const FOOTER = { text: "spotify-stats" };

/** Only ever markdown-link to open.spotify.com over https. */
function spotifyLink(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" && parsed.hostname === "open.spotify.com") return url;
  } catch {
    /* fall through */
  }
  return "https://open.spotify.com";
}

function trackLine(track: Track, index: number): string {
  return `${index + 1}. [${escapeMarkdown(track.name)}](${spotifyLink(track.url)}) · ${escapeMarkdown(track.artist)}`;
}

function artistLine(artist: Artist, index: number): string {
  return `${index + 1}. [${escapeMarkdown(artist.name)}](${spotifyLink(artist.url)})`;
}

export interface StatsInput {
  name: string;
  range: Range;
  tracks: Track[];
  artists: Artist[];
  summary: HistorySummary;
  genre: string;
  age: number;
  obscurityScore: number;
  obscurityLabel: string;
}

export function statsEmbed(input: StatsInput): EmbedBuilder {
  const top = input.tracks[0];
  const embed = new EmbedBuilder()
    .setTitle(`${escapeMarkdown(input.name)}'s listening`)
    .setDescription(
      `**${rangeLabel(input.range)}** · ${formatNumber(input.summary.plays)} stored plays`
    )
    .setColor(colourFor(input.artists[0]?.name ?? input.name))
    .setFooter(FOOTER)
    .setTimestamp();

  if (top?.image) embed.setThumbnail(top.image);

  embed.addFields(
    { name: "Top genre", value: truncate(escapeMarkdown(input.genre), 80), inline: true },
    { name: "Listening age", value: String(input.age), inline: true },
    {
      name: "Obscurity",
      value: `${Math.round(input.obscurityScore)}/100 · ${input.obscurityLabel}`,
      inline: true,
    }
  );

  if (input.artists.length) {
    embed.addFields({
      name: "Top artists",
      value: truncate(input.artists.slice(0, 5).map((artist, index) => artistLine(artist, index)).join("\n"), 1024),
    });
  }

  if (input.tracks.length) {
    embed.addFields({
      name: "Top tracks",
      value: truncate(input.tracks.slice(0, 5).map((track, index) => trackLine(track, index)).join("\n"), 1024),
    });
  }

  return embed;
}

export function topTracksEmbed(name: string, range: Range, tracks: Track[]): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle(`Top tracks · ${rangeLabel(range)}`)
    .setColor(colourFor(name))
    .setFooter(FOOTER)
    .setTimestamp();

  if (!tracks.length) {
    embed.setDescription("No top tracks for this range yet.");
    return embed;
  }

  if (tracks[0]?.image) embed.setThumbnail(tracks[0].image);
  embed.setDescription(
    tracks.slice(0, 15).map((track, index) => trackLine(track, index)).join("\n").slice(0, 4096)
  );
  return embed;
}

export function topArtistsEmbed(name: string, range: Range, artists: Artist[]): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle(`Top artists · ${rangeLabel(range)}`)
    .setColor(colourFor(name))
    .setFooter(FOOTER)
    .setTimestamp();

  if (!artists.length) {
    embed.setDescription("No top artists for this range yet.");
    return embed;
  }

  if (artists[0]?.image) embed.setThumbnail(artists[0].image);
  embed.setDescription(
    artists
      .slice(0, 15)
      .map((artist, index) =>
        `${artistLine(artist, index)}${artist.genres.length ? ` · ${escapeMarkdown(artist.genres.slice(0, 2).join(", "))}` : ""}`
      )
      .join("\n")
      .slice(0, 4096)
  );
  return embed;
}

export function historyEmbed(name: string, range: Range, summary: HistorySummary): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle(`${escapeMarkdown(name)}'s history`)
    .setDescription(
      `**${rangeLabel(range)}** · ${formatNumber(summary.plays)} plays · ${formatHours(summary.hoursMilliseconds)} listened`
    )
    .setColor(colourFor(name))
    .setFooter(FOOTER)
    .setTimestamp();

  embed.addFields(
    {
      name: "Streaks (all-time)",
      value: `Current **${summary.currentStreak}d** · longest **${summary.longestStreak}d**`,
    },
    {
      name: "Unique",
      value: `${formatNumber(summary.uniqueArtists)} artists · ${formatNumber(summary.uniqueTracks)} tracks`,
      inline: true,
    }
  );

  if (summary.albums.length) {
    embed.addFields({
      name: "Top albums",
      value: truncate(
        summary.albums
          .map((album, index) => `${index + 1}. ${escapeMarkdown(album.name)} · ${escapeMarkdown(album.artist)} (${album.count})`)
          .join("\n"),
        1024
      ),
    });
  }

  if (summary.onRepeat) {
    embed.addFields({
      name: "On repeat (7 days)",
      value: `${escapeMarkdown(summary.onRepeat.play.name)} · ${summary.onRepeat.count} plays`,
    });
  }

  if (summary.busiest) {
    embed.addFields({
      name: "Busiest day",
      value: `${discordShortDate(summary.busiest.at)} · ${formatNumber(summary.busiest.count)} plays`,
      inline: true,
    });
  }

  if (summary.discoveries.length) {
    embed.addFields({
      name: "First seen in 30 days",
      value: truncate(
        summary.discoveries.map((item) => `${escapeMarkdown(item.artist)} · ${discordShortDate(item.firstAt)}`).join("\n"),
        1024
      ),
    });
  }

  embed.addFields({
    name: "Listening clock",
    value: `Peak ${formatHour(summary.peakHour)} · ${Math.round(
      (summary.lateNightPlays / Math.max(1, summary.plays)) * 100
    )}% after 10 pm`,
    inline: true,
  });

  return embed;
}

export function recentEmbed(items: Array<{ track: Track; playedAt: number }>): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle("Recently played")
    .setColor(0x7aa2f7)
    .setFooter(FOOTER)
    .setTimestamp();

  if (!items.length) {
    embed.setDescription("Spotify returned no recent plays.");
    return embed;
  }

  if (items[0]?.track.image) embed.setThumbnail(items[0].track.image);
  embed.setDescription(
    items
      .slice(0, 12)
      .map(
        (item) =>
          `[${escapeMarkdown(item.track.name)}](${spotifyLink(item.track.url)}) · ${escapeMarkdown(item.track.artist)} · ${discordRelative(item.playedAt)}`
      )
      .join("\n")
      .slice(0, 4096)
  );
  return embed;
}

export function nowPlayingEmbed(item: { track: Track; playedAt: number } | undefined): EmbedBuilder {
  const embed = new EmbedBuilder().setColor(0xb7f0a1).setFooter(FOOTER).setTimestamp();
  if (!item) {
    return embed.setTitle("Nothing played recently").setDescription("Spotify returned no recent plays.");
  }
  if (item.track.image) embed.setThumbnail(item.track.image);
  return embed
    .setTitle("Last played")
    .setDescription(
      `**[${escapeMarkdown(item.track.name)}](${spotifyLink(item.track.url)})**\n${escapeMarkdown(item.track.artist)} · ${discordRelative(item.playedAt)}`
    );
}

export function errorEmbed(message: string): EmbedBuilder {
  return new EmbedBuilder()
    .setColor(0xf85149)
    .setTitle("That did not work")
    .setDescription(truncate(message, 4000))
    .setFooter(FOOTER);
}

export interface ProfileInput {
  name: string;
  range: Range;
  topArtist: string;
  topTrack: string;
  genre: string;
  plays: number;
  hoursMilliseconds: number;
  streak: number;
  followers: number;
  following: number;
  loved: number;
  shouts: Array<{ authorName: string; message: string; createdAt: number }>;
}

export function profileEmbed(input: ProfileInput): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle(`${escapeMarkdown(input.name)}'s profile`)
    .setDescription(
      `**${escapeMarkdown(input.topArtist)}** · **${escapeMarkdown(input.topTrack)}**\n${rangeLabel(input.range)} · ${escapeMarkdown(input.genre)}`
    )
    .setColor(colourFor(input.name))
    .setFooter(FOOTER)
    .setTimestamp();

  embed.addFields(
    { name: "Scrobbles", value: formatNumber(input.plays), inline: true },
    { name: "Listened", value: formatHours(input.hoursMilliseconds), inline: true },
    { name: "Streak", value: `${input.streak}d`, inline: true },
    { name: "Followers", value: formatNumber(input.followers), inline: true },
    { name: "Following", value: formatNumber(input.following), inline: true },
    { name: "Loved tracks", value: formatNumber(input.loved), inline: true }
  );

  if (input.shouts.length) {
    embed.addFields({
      name: "Shouts",
      value: truncate(
        input.shouts
          .map(
            (shout) =>
              `**${escapeMarkdown(shout.authorName)}** ${discordRelative(shout.createdAt)}\n${escapeMarkdown(shout.message)}`
          )
          .join("\n\n"),
        1024
      ),
    });
  }

  return embed;
}

export function compareEmbed(
  leftName: string,
  rightName: string,
  result: Compatibility,
  range: Range
): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle(`${escapeMarkdown(leftName)} × ${escapeMarkdown(rightName)}`)
    .setDescription(
      `**${result.score}% compatible** · ${tasteLabel(result.score)}\n${rangeLabel(range)}`
    )
    .setColor(colourFor(`${leftName}${rightName}`))
    .setFooter(FOOTER)
    .setTimestamp();

  embed.addFields(
    { name: "Shared artists", value: result.sharedArtists.length ? truncate(result.sharedArtists.map((value) => escapeMarkdown(value)).join(", "), 1024) : "none" },
    { name: "Shared tracks", value: result.sharedTracks.length ? truncate(result.sharedTracks.map((value) => escapeMarkdown(value)).join(", "), 1024) : "none" },
    { name: "Shared genres", value: result.sharedGenres.length ? truncate(result.sharedGenres.map((value) => escapeMarkdown(value)).join(", "), 1024) : "none" }
  );

  return embed;
}

export function leaderboardEmbed(
  metric: "scrobbles" | "hours" | "loved",
  rows: Array<{ name: string; value: number }>
): EmbedBuilder {
  const label = metric === "hours" ? "Listening time" : metric === "loved" ? "Loved tracks" : "Scrobbles";
  const embed = new EmbedBuilder()
    .setTitle(`Leaderboard · ${label}`)
    .setColor(0xf4d35e)
    .setFooter({ text: "Across everyone using this bot" })
    .setTimestamp();

  if (!rows.length) {
    embed.setDescription("Nobody has data yet. Link an account with /link.");
    return embed;
  }

  embed.setDescription(
    rows
      .map((row, index) => {
        const value = metric === "hours" ? formatHours(row.value) : formatNumber(row.value);
        return `**${index + 1}.** ${escapeMarkdown(row.name)} · ${value}`;
      })
      .join("\n")
  );
  return embed;
}

export function lovedEmbed(name: string, tracks: LovedTrack[]): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle(`${escapeMarkdown(name)}'s loved tracks`)
    .setColor(0xf778ba)
    .setFooter(FOOTER)
    .setTimestamp();

  if (!tracks.length) {
    embed.setDescription("No loved tracks yet. Use /love after playing something.");
    return embed;
  }

  embed.setDescription(
    tracks
      .map(
        (track) =>
          `[${escapeMarkdown(track.name)}](${spotifyLink(track.url)}) · ${escapeMarkdown(track.artist)} · ${discordRelative(track.lovedAt)}`
      )
      .join("\n")
      .slice(0, 4096)
  );
  return embed;
}

export function weeklyEmbed(name: string, chart: WeeklyChart): EmbedBuilder {
  const delta =
    chart.delta === null
      ? "no previous week"
      : `${chart.delta >= 0 ? "+" : ""}${Math.round(chart.delta * 100)}% vs last week`;
  const embed = new EmbedBuilder()
    .setTitle(`${escapeMarkdown(name)}'s week`)
    .setDescription(
      `**${formatNumber(chart.plays)} plays** · ${formatHours(chart.hoursMilliseconds)} · ${delta}`
    )
    .setColor(colourFor(name))
    .setFooter(FOOTER)
    .setTimestamp();

  if (chart.tracks.length) {
    embed.addFields({
      name: "Top tracks",
      value: truncate(
        chart.tracks.map((track, index) => `${index + 1}. ${escapeMarkdown(track.name)} · ${track.count}`).join("\n"),
        1024
      ),
    });
  }
  if (chart.artists.length) {
    embed.addFields({
      name: "Top artists",
      value: truncate(
        chart.artists.map((artist, index) => `${index + 1}. ${escapeMarkdown(artist.name)} · ${artist.count}`).join("\n"),
        1024
      ),
      inline: true,
    });
  }
  if (chart.albums.length) {
    embed.addFields({
      name: "Top albums",
      value: truncate(
        chart.albums.map((album, index) => `${index + 1}. ${escapeMarkdown(album.name)} · ${album.count}`).join("\n"),
        1024
      ),
      inline: true,
    });
  }

  return embed;
}

export function recommendEmbed(genre: string, artists: Artist[]): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle(`Because you listen to ${escapeMarkdown(genre)}`)
    .setColor(colourFor(genre))
    .setFooter(FOOTER)
    .setTimestamp();

  if (!artists.length) {
    embed.setDescription("No new artists found for this genre.");
    return embed;
  }

  if (artists[0]?.image) embed.setThumbnail(artists[0].image);
  embed.setDescription(
    artists
      .map(
        (artist, index) =>
          `**${index + 1}.** [${escapeMarkdown(artist.name)}](${spotifyLink(artist.url)})${
            artist.genres.length ? ` · ${escapeMarkdown(artist.genres.slice(0, 2).join(", "))}` : ""
          }`
      )
      .join("\n")
      .slice(0, 4096)
  );
  return embed;
}

export function shoutEmbed(authorName: string, targetName: string, message: string): EmbedBuilder {
  return new EmbedBuilder()
    .setColor(0xc099ff)
    .setDescription(`**${escapeMarkdown(authorName)}** shouted at **${escapeMarkdown(targetName)}**:\n${escapeMarkdown(message)}`)
    .setFooter(FOOTER)
    .setTimestamp();
}

import { EmbedBuilder, escapeMarkdown } from "discord.js";
import type { HistorySummary } from "./history";
import { rangeLabel } from "./history";
import type { Artist, Range, Track } from "./types";
import {
  colourFor,
  discordRelative,
  discordShortDate,
  formatHours,
  formatNumber,
  truncate,
} from "./format";

const FOOTER = { text: "spotify-stats" };

function trackLine(track: Track, index: number): string {
  return `${index + 1}. [${escapeMarkdown(track.name)}](${track.url}) · ${escapeMarkdown(track.artist)}`;
}

function artistLine(artist: Artist, index: number): string {
  return `${index + 1}. [${escapeMarkdown(artist.name)}](${artist.url})`;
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
    .setTitle(`${input.name}'s listening`)
    .setDescription(
      `**${rangeLabel(input.range)}** · ${formatNumber(input.summary.plays)} stored plays`
    )
    .setColor(colourFor(input.artists[0]?.name ?? input.name))
    .setFooter(FOOTER)
    .setTimestamp();

  if (top?.image) embed.setThumbnail(top.image);

  embed.addFields(
    { name: "Top genre", value: truncate(input.genre, 80), inline: true },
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
    .setTitle(`${name}'s history`)
    .setDescription(
      `**${rangeLabel(range)}** · ${formatNumber(summary.plays)} plays · ${formatHours(summary.hoursMilliseconds)} listened`
    )
    .setColor(colourFor(name))
    .setFooter(FOOTER)
    .setTimestamp();

  embed.addFields(
    {
      name: "Streaks",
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
          `[${escapeMarkdown(item.track.name)}](${item.track.url}) · ${escapeMarkdown(item.track.artist)} · ${discordRelative(item.playedAt)}`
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
      `**[${escapeMarkdown(item.track.name)}](${item.track.url})**\n${escapeMarkdown(item.track.artist)} · ${discordRelative(item.playedAt)}`
    );
}

export function errorEmbed(message: string): EmbedBuilder {
  return new EmbedBuilder()
    .setColor(0xf85149)
    .setTitle("That did not work")
    .setDescription(truncate(message, 4000))
    .setFooter(FOOTER);
}

import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  type SlashCommandOptionsOnlyBuilder,
} from "discord.js";
import { spotifyConfigured } from "./config";
import { deleteUser, getPlays, getUser, insertPlays } from "./db";
import { buildDemo } from "./demo";
import {
  errorEmbed,
  historyEmbed,
  nowPlayingEmbed,
  recentEmbed,
  statsEmbed,
  topArtistsEmbed,
  topTracksEmbed,
} from "./embeds";
import { summarizeHistory } from "./history";
import { listeningAge, obscurity, topGenre } from "./stats";
import {
  buildAuthorizeUrl,
  clearCache,
  getRecent,
  getTop,
  NotLinkedError,
  recentToPlayRows,
  SpotifyApiError,
} from "./spotify";
import type { Range } from "./types";

const RANGE_CHOICES = [
  { name: "Last 4 weeks", value: "short_term" },
  { name: "Last 6 months", value: "medium_term" },
  { name: "All time", value: "long_term" },
] as const;

const PUBLIC_OPTION = (builder: SlashCommandBuilder | SlashCommandOptionsOnlyBuilder) =>
  builder.addBooleanOption((option) =>
    option
      .setName("public")
      .setDescription("Show the result to everyone (default: only you)")
      .setRequired(false)
  );

export const commandData = [
  PUBLIC_OPTION(
    new SlashCommandBuilder()
      .setName("stats")
      .setDescription("Your listening summary")
      .addStringOption((option) =>
        option
          .setName("range")
          .setDescription("Time range")
          .addChoices(...RANGE_CHOICES)
          .setRequired(false)
      )
  ),
  PUBLIC_OPTION(
    new SlashCommandBuilder()
      .setName("top")
      .setDescription("Top tracks or artists")
      .addStringOption((option) =>
        option
          .setName("kind")
          .setDescription("Tracks or artists")
          .setRequired(true)
          .addChoices({ name: "Tracks", value: "tracks" }, { name: "Artists", value: "artists" })
      )
      .addStringOption((option) =>
        option
          .setName("range")
          .setDescription("Time range")
          .addChoices(...RANGE_CHOICES)
          .setRequired(false)
      )
  ),
  PUBLIC_OPTION(
    new SlashCommandBuilder().setName("recent").setDescription("Your last plays")
  ),
  PUBLIC_OPTION(
    new SlashCommandBuilder()
      .setName("history")
      .setDescription("Scrobbles, streaks, top albums and discoveries")
      .addStringOption((option) =>
        option
          .setName("range")
          .setDescription("Time range")
          .addChoices(...RANGE_CHOICES)
          .setRequired(false)
      )
  ),
  PUBLIC_OPTION(
    new SlashCommandBuilder().setName("nowplaying").setDescription("What played last")
  ),
  new SlashCommandBuilder()
    .setName("link")
    .setDescription("Connect your Spotify account")
    .setDMPermission(true),
  new SlashCommandBuilder()
    .setName("unlink")
    .setDescription("Remove your Spotify link and local history")
    .addBooleanOption((option) =>
      option.setName("confirm").setDescription("Set to true to confirm").setRequired(true)
    ),
  PUBLIC_OPTION(
    new SlashCommandBuilder()
      .setName("demo")
      .setDescription("Preview the stats with sample data")
      .addStringOption((option) =>
        option
          .setName("range")
          .setDescription("Time range")
          .addChoices(...RANGE_CHOICES)
          .setRequired(false)
      )
  ),
  new SlashCommandBuilder()
    .setName("privacy")
    .setDescription("What this bot stores"),
  new SlashCommandBuilder()
    .setName("help")
    .setDescription("List the commands"),
].map((builder) => builder.toJSON());

const cooldowns = new Map<string, number>();
const COOLDOWN_MS = 7_000;

function rangeOf(interaction: ChatInputCommandInteraction): Range {
  return (interaction.options.getString("range") as Range | null) ?? "medium_term";
}

function isPublic(interaction: ChatInputCommandInteraction): boolean {
  return interaction.options.getBoolean("public") ?? false;
}

function errorMessage(error: unknown): string {
  if (error instanceof NotLinkedError) return error.message;
  if (error instanceof SpotifyApiError) {
    if (error.status === 403) {
      return "Spotify refused this request. If the app is in Development Mode, add this account to its allowlist in the Spotify dashboard (25 people max).";
    }
    if (error.status === 401) return "Spotify session expired. Run /link again.";
    if (error.status === 429) return error.message;
    return error.message;
  }
  console.error("command failed", error);
  return "Something went wrong. Try again in a moment.";
}

async function replyError(interaction: ChatInputCommandInteraction, error: unknown): Promise<void> {
  const embed = errorEmbed(errorMessage(error));
  if (interaction.deferred || interaction.replied) {
    await interaction.editReply({ embeds: [embed] });
  } else {
    await interaction.reply({ embeds: [embed], ephemeral: true });
  }
}

async function requireSpotify(): Promise<void> {
  if (!spotifyConfigured()) {
    throw new NotLinkedError(
      "This bot has no Spotify credentials yet. Set SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET and PUBLIC_BASE_URL."
    );
  }
}

export async function handleCommand(interaction: ChatInputCommandInteraction): Promise<void> {
  const discordId = interaction.user.id;
  const key = `${discordId}:${interaction.commandName}`;
  const now = Date.now();

  if (!["help", "privacy", "link"].includes(interaction.commandName)) {
    const until = cooldowns.get(key) ?? 0;
    if (until > now) {
      await interaction.reply({
        content: `Slow down. Try again <t:${Math.ceil(until / 1000)}:R>.`,
        ephemeral: true,
      });
      return;
    }
    cooldowns.set(key, now + COOLDOWN_MS);
  }

  try {
    switch (interaction.commandName) {
      case "help": {
        await interaction.reply({
          ephemeral: true,
          embeds: [
            new EmbedBuilder()
              .setColor(0xb7f0a1)
              .setTitle("Commands")
              .setDescription(
                [
                  "`/link` connect Spotify",
                  "`/unlink confirm:true` remove your account and history",
                  "`/stats [range]` summary",
                  "`/top kind:<tracks|artists> [range]` top lists",
                  "`/recent` last plays",
                  "`/history [range]` scrobbles, streaks and albums",
                  "`/nowplaying` last played track",
                  "`/demo` sample data",
                  "`/privacy` what is stored",
                ].join("\n")
              )
              .setFooter({ text: "Add public:true to share a result" }),
          ],
        });
        return;
      }

      case "privacy": {
        await interaction.reply({
          ephemeral: true,
          embeds: [
            new EmbedBuilder()
              .setColor(0x7aa2f7)
              .setTitle("What is stored")
              .setDescription(
                [
                  "Spotify tokens are stored in the bot's SQLite database, encrypted when TOKEN_KEY is set.",
                  "Recent plays are stored locally so the history view works over multiple sessions.",
                  "`/unlink confirm:true` deletes the tokens and all stored plays for your Discord account.",
                  "Nothing is posted publicly unless you pass `public:true`.",
                ].join("\n")
              ),
          ],
        });
        return;
      }

      case "link": {
        await interaction.deferReply({ ephemeral: true });
        await requireSpotify();
        const url = buildAuthorizeUrl(discordId);
        const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setLabel("Connect Spotify").setURL(url).setStyle(ButtonStyle.Link)
        );
        await interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(0xb7f0a1)
              .setTitle("Connect your Spotify account")
              .setDescription("Open this link, approve access, then come back here. It expires in 10 minutes.")
              .setFooter({ text: "You can disconnect at any time with /unlink" }),
          ],
          components: [row],
        });
        return;
      }

      case "unlink": {
        const confirm = interaction.options.getBoolean("confirm") ?? false;
        if (!confirm) {
          await interaction.reply({
            content: "Pass `confirm:true` to remove your link and history.",
            ephemeral: true,
          });
          return;
        }
        await interaction.deferReply({ ephemeral: true });
        deleteUser(discordId);
        clearCache(discordId);
        cooldowns.delete(key);
        await interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(0x7aa2f7)
              .setTitle("Unlinked")
              .setDescription("Spotify tokens and stored plays for this Discord account were deleted."),
          ],
        });
        return;
      }

      case "demo": {
        await interaction.deferReply({ ephemeral: !isPublic(interaction) });
        const range = rangeOf(interaction);
        const demo = buildDemo(range);
        const summary = summarizeHistory(demo.plays, range);
        const score = obscurity(demo.tracks);
        await interaction.editReply({
          embeds: [
            statsEmbed({
              name: "Sample listener",
              range,
              tracks: demo.tracks,
              artists: demo.artists,
              summary,
              genre: topGenre(demo.artists),
              age: listeningAge(demo.tracks),
              obscurityScore: score.score,
              obscurityLabel: score.label,
            }),
          ],
        });
        return;
      }

      case "stats": {
        await interaction.deferReply({ ephemeral: !isPublic(interaction) });
        const user = getUser(discordId);
        if (!user) throw new NotLinkedError();
        const range = rangeOf(interaction);
        const top = await getTop(discordId, range);
        try {
          const recent = await getRecent(discordId);
          insertPlays(discordId, recentToPlayRows(recent));
        } catch {
          /* the summary can still render from stored history */
        }
        const summary = summarizeHistory(getPlays(discordId), range);
        const score = obscurity(top.tracks);
        await interaction.editReply({
          embeds: [
            statsEmbed({
              name: user.displayName,
              range,
              tracks: top.tracks,
              artists: top.artists,
              summary,
              genre: topGenre(top.artists),
              age: listeningAge(top.tracks),
              obscurityScore: score.score,
              obscurityLabel: score.label,
            }),
          ],
        });
        return;
      }

      case "top": {
        await interaction.deferReply({ ephemeral: !isPublic(interaction) });
        const user = getUser(discordId);
        if (!user) throw new NotLinkedError();
        const range = rangeOf(interaction);
        const kind = interaction.options.getString("kind", true);
        const top = await getTop(discordId, range);
        await interaction.editReply({
          embeds: [
            kind === "artists"
              ? topArtistsEmbed(user.displayName, range, top.artists)
              : topTracksEmbed(user.displayName, range, top.tracks),
          ],
        });
        return;
      }

      case "recent": {
        await interaction.deferReply({ ephemeral: !isPublic(interaction) });
        const user = getUser(discordId);
        if (!user) throw new NotLinkedError();
        const recent = await getRecent(discordId);
        insertPlays(discordId, recentToPlayRows(recent));
        await interaction.editReply({ embeds: [recentEmbed(recent)] });
        return;
      }

      case "history": {
        await interaction.deferReply({ ephemeral: !isPublic(interaction) });
        const user = getUser(discordId);
        if (!user) throw new NotLinkedError();
        const range = rangeOf(interaction);
        try {
          const recent = await getRecent(discordId);
          insertPlays(discordId, recentToPlayRows(recent));
        } catch {
          /* keep existing history if the API call fails */
        }
        const summary = summarizeHistory(getPlays(discordId), range);
        await interaction.editReply({ embeds: [historyEmbed(user.displayName, range, summary)] });
        return;
      }

      case "nowplaying": {
        await interaction.deferReply({ ephemeral: !isPublic(interaction) });
        if (!getUser(discordId)) throw new NotLinkedError();
        const recent = await getRecent(discordId);
        insertPlays(discordId, recentToPlayRows(recent));
        await interaction.editReply({ embeds: [nowPlayingEmbed(recent[0])] });
        return;
      }

      default: {
        await interaction.reply({ content: "Unknown command.", ephemeral: true });
      }
    }
  } catch (error) {
    console.error(`command ${interaction.commandName} failed for ${discordId}`, error);
    await replyError(interaction, error);
  }
}

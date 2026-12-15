import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  SlashCommandBuilder,
  escapeMarkdown,
  type ChatInputCommandInteraction,
  type SlashCommandOptionsOnlyBuilder,
} from "discord.js";
import { spotifyConfigured } from "./config";
import {
  addLoved,
  addShout,
  clearShouts,
  countLoved,
  deleteUser,
  follow,
  followCounts,
  getPlays,
  getUser,
  insertPlays,
  isFollowing,
  leaderboard,
  listLoved,
  listShouts,
  listFollowing,
  listFollowers,
  listUsers,
  unfollow,
  type LeaderboardMetric,
} from "./db";
import { buildDemo } from "./demo";
import {
  compareEmbed,
  errorEmbed,
  historyEmbed,
  leaderboardEmbed,
  lovedEmbed,
  nowPlayingEmbed,
  profileEmbed,
  recentEmbed,
  recommendEmbed,
  shoutEmbed,
  statsEmbed,
  topArtistsEmbed,
  topTracksEmbed,
  weeklyEmbed,
} from "./embeds";
import { summarizeHistory, weeklyChart } from "./history";
import { compareTaste, tasteLabel } from "./social";
import { listeningAge, obscurity, topGenre } from "./stats";
import {
  buildAuthorizeUrl,
  clearCache,
  getRecent,
  getTop,
  NotLinkedError,
  recentToPlayRows,
  searchArtists,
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
  PUBLIC_OPTION(
    new SlashCommandBuilder()
      .setName("weekly")
      .setDescription("Your last 7 days, compared with the week before")
  ),
  new SlashCommandBuilder()
    .setName("love")
    .setDescription("Save your last played track to loved tracks"),
  PUBLIC_OPTION(
    new SlashCommandBuilder()
      .setName("loved")
      .setDescription("Loved tracks")
      .addUserOption((option) =>
        option.setName("user").setDescription("Whose loved tracks").setRequired(false)
      )
  ),
  PUBLIC_OPTION(
    new SlashCommandBuilder()
      .setName("profile")
      .setDescription("Listening profile, followers and shouts")
      .addUserOption((option) =>
        option.setName("user").setDescription("Whose profile").setRequired(false)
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
    new SlashCommandBuilder()
      .setName("compare")
      .setDescription("Compare your taste with someone else")
      .addUserOption((option) =>
        option.setName("user").setDescription("Who to compare with").setRequired(true)
      )
      .addStringOption((option) =>
        option
          .setName("range")
          .setDescription("Time range")
          .addChoices(...RANGE_CHOICES)
          .setRequired(false)
      )
  ),
  new SlashCommandBuilder()
    .setName("follow")
    .setDescription("Follow someone's listening")
    .addUserOption((option) =>
      option.setName("user").setDescription("Who to follow").setRequired(true)
    ),
  new SlashCommandBuilder()
    .setName("unfollow")
    .setDescription("Stop following someone")
    .addUserOption((option) =>
      option.setName("user").setDescription("Who to unfollow").setRequired(true)
    ),
  new SlashCommandBuilder().setName("following").setDescription("People you follow"),
  new SlashCommandBuilder().setName("followers").setDescription("People following you"),
  PUBLIC_OPTION(
    new SlashCommandBuilder()
      .setName("leaderboard")
      .setDescription("Top listeners across the bot")
      .addStringOption((option) =>
        option
          .setName("metric")
          .setDescription("What to rank by")
          .setRequired(false)
          .addChoices(
            { name: "Scrobbles", value: "scrobbles" },
            { name: "Listening time", value: "hours" },
            { name: "Loved tracks", value: "loved" }
          )
      )
  ),
  PUBLIC_OPTION(
    new SlashCommandBuilder()
      .setName("neighbours")
      .setDescription("People you follow with the closest taste")
  ),
  new SlashCommandBuilder()
    .setName("shout")
    .setDescription("Leave a short public message on someone's profile")
    .addUserOption((option) =>
      option.setName("user").setDescription("Who to shout at").setRequired(true)
    )
    .addStringOption((option) =>
      option
        .setName("message")
        .setDescription("Up to 140 characters")
        .setRequired(true)
        .setMaxLength(140)
    ),
  new SlashCommandBuilder()
    .setName("clearshouts")
    .setDescription("Delete all shouts left on your profile")
    .addBooleanOption((option) =>
      option.setName("confirm").setDescription("Set to true to confirm").setRequired(true)
    ),
  PUBLIC_OPTION(
    new SlashCommandBuilder()
      .setName("recommend")
      .setDescription("New artists based on your top genre")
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

const RANGE_VALUES = new Set<string>(["short_term", "medium_term", "long_term"]);
const METRIC_VALUES = new Set<string>(["scrobbles", "hours", "loved"]);

function rangeOf(interaction: ChatInputCommandInteraction): Range {
  const value = interaction.options.getString("range");
  // Never cast unchecked: a stale command registration can deliver values
  // the current builder would not allow.
  return value && RANGE_VALUES.has(value) ? (value as Range) : "medium_term";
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

function ensureLinked(discordId: string, who: "you" | "that user" = "you") {
  const user = getUser(discordId);
  if (!user) {
    throw new NotLinkedError(
      who === "you"
        ? "Link your Spotify account first with /link."
        : "That user has not linked Spotify yet."
    );
  }
  return user;
}

function targetUserId(interaction: ChatInputCommandInteraction, required = false): string | null {
  const user = interaction.options.getUser("user", required);
  if (user?.bot) throw new Error("Bots do not have listening stats.");
  return user?.id ?? null;
}

function displayName(discordId: string): string {
  return getUser(discordId)?.displayName ?? "Unknown listener";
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
                  "`/unlink confirm:true` remove your account, social graph and history",
                  "`/stats [range]` summary",
                  "`/top kind:<tracks|artists> [range]` top lists",
                  "`/recent` last plays",
                  "`/history [range]` scrobbles, streaks, albums and clock",
                  "`/weekly` last 7 days vs the week before",
                  "`/nowplaying` last played track",
                  "`/love` love the last played track",
                  "`/loved [user]` loved tracks",
                  "`/profile [user]` profile, followers and shouts",
                  "`/compare user` taste compatibility",
                  "`/follow user` · `/unfollow user` · `/following` · `/followers`",
                  "`/neighbours` followed people with the closest taste",
                  "`/leaderboard [metric]` top listeners",
                  "`/shout user message:…` leave a public note on a profile",
                  "`/clearshouts confirm:true` delete shouts on your profile",
                  "`/recommend` artists from your top genre",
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
                  "Recent plays are stored locally so charts and history survive between sessions.",
                  "Linking a different Spotify account clears the previous plays instead of mixing them.",
                  "Social data is stored too: who you follow, your loved tracks, and shouts on profiles.",
                  "Your profile, top items and compatibility are visible to other users through social commands.",
                  "`/unlink confirm:true` deletes tokens, plays, follows, loved tracks and shouts for your Discord account.",
                  "`/clearshouts` deletes shouts other people left on your profile.",
                  "Nothing is posted publicly unless you pass `public:true`, except `/shout`, which is public by design.",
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

      case "weekly": {
        await interaction.deferReply({ ephemeral: !isPublic(interaction) });
        const user = ensureLinked(discordId);
        try {
          const recent = await getRecent(discordId);
          insertPlays(discordId, recentToPlayRows(recent));
        } catch {
          /* keep stored history */
        }
        const chart = weeklyChart(getPlays(discordId));
        await interaction.editReply({ embeds: [weeklyEmbed(user.displayName, chart)] });
        return;
      }

      case "love": {
        await interaction.deferReply({ ephemeral: true });
        ensureLinked(discordId);
        const recent = await getRecent(discordId);
        const track = recent[0]?.track;
        if (!track) throw new Error("Spotify returned no recent track to love.");
        addLoved(discordId, {
          trackId: track.id,
          name: track.name,
          artist: track.artist,
          album: track.album,
          image: track.image,
          url: track.url,
        });
        await interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(0xf778ba)
              .setDescription(`Loved **${escapeMarkdown(track.name)}** by ${escapeMarkdown(track.artist)}.`),
          ],
        });
        return;
      }

      case "loved": {
        await interaction.deferReply({ ephemeral: !isPublic(interaction) });
        const target = targetUserId(interaction) ?? discordId;
        const user = ensureLinked(target, target === discordId ? "you" : "that user");
        const tracks = listLoved(target, 10);
        await interaction.editReply({ embeds: [lovedEmbed(user.displayName, tracks)] });
        return;
      }

      case "profile": {
        await interaction.deferReply({ ephemeral: !isPublic(interaction) });
        const target = targetUserId(interaction) ?? discordId;
        const user = ensureLinked(target, target === discordId ? "you" : "that user");
        const range = rangeOf(interaction);
        let top: Awaited<ReturnType<typeof getTop>> = { tracks: [], artists: [] };
        try {
          top = await getTop(target, range);
        } catch {
          /* show history and social data even if their tokens failed */
        }
        const summary = summarizeHistory(getPlays(target), range);
        const counts = followCounts(target);
        const shouts = listShouts(target, 3).map((shout) => ({
          authorName: displayName(shout.authorId),
          message: shout.message,
          createdAt: shout.createdAt,
        }));

        await interaction.editReply({
          embeds: [
            profileEmbed({
              name: user.displayName,
              range,
              topArtist: top.artists[0]?.name ?? "n/a",
              topTrack: top.tracks[0]?.name ?? "n/a",
              genre: topGenre(top.artists),
              plays: summary.plays,
              hoursMilliseconds: summary.hoursMilliseconds,
              streak: summary.currentStreak,
              followers: counts.followers,
              following: counts.following,
              loved: countLoved(target),
              shouts,
            }),
          ],
        });
        return;
      }

      case "compare": {
        const target = targetUserId(interaction, true) as string;
        if (target === discordId) throw new Error("Pick someone other than yourself.");
        const selfUser = ensureLinked(discordId);
        const otherUser = ensureLinked(target, "that user");
        await interaction.deferReply({ ephemeral: !isPublic(interaction) });
        const range = rangeOf(interaction);
        const [selfTop, otherTop] = await Promise.all([
          getTop(discordId, range),
          getTop(target, range),
        ]);
        const result = compareTaste(
          { artists: selfTop.artists, tracks: selfTop.tracks },
          { artists: otherTop.artists, tracks: otherTop.tracks }
        );
        await interaction.editReply({
          embeds: [compareEmbed(selfUser.displayName, otherUser.displayName, result, range)],
        });
        return;
      }

      case "follow": {
        const target = targetUserId(interaction, true) as string;
        if (target === discordId) throw new Error("You cannot follow yourself.");
        ensureLinked(discordId);
        ensureLinked(target, "that user");
        if (isFollowing(discordId, target)) {
          await interaction.reply({ content: "You already follow them.", ephemeral: true });
          return;
        }
        follow(discordId, target);
        await interaction.reply({
          content: `Following **${escapeMarkdown(displayName(target))}**.`,
          ephemeral: true,
        });
        return;
      }

      case "unfollow": {
        const target = targetUserId(interaction, true) as string;
        unfollow(discordId, target);
        await interaction.reply({
          content: `Unfollowed **${escapeMarkdown(displayName(target))}**.`,
          ephemeral: true,
        });
        return;
      }

      case "following":
      case "followers": {
        const ids = interaction.commandName === "following" ? listFollowing(discordId) : listFollowers(discordId);
        const lines = ids.slice(0, 30).map((id) => `• ${escapeMarkdown(displayName(id))}`);
        await interaction.reply({
          content: lines.length
            ? `${interaction.commandName === "following" ? "Following" : "Followers"} (${ids.length})\n${lines.join("\n")}`
            : "Nobody yet.",
          ephemeral: true,
          allowedMentions: { parse: [] },
        });
        return;
      }

      case "leaderboard": {
        await interaction.deferReply({ ephemeral: !isPublic(interaction) });
        const metricValue = interaction.options.getString("metric");
        const metric: LeaderboardMetric =
          metricValue && METRIC_VALUES.has(metricValue) ? (metricValue as LeaderboardMetric) : "scrobbles";
        const rows = leaderboard(metric, 10).map((row) => ({
          name: displayName(row.discordId),
          value: row.value,
        }));
        await interaction.editReply({ embeds: [leaderboardEmbed(metric, rows)] });
        return;
      }

      case "neighbours": {
        await interaction.deferReply({ ephemeral: !isPublic(interaction) });
        ensureLinked(discordId);
        let candidates = [...new Set([...listFollowing(discordId), ...listFollowers(discordId)])]
          .filter((id) => id !== discordId && getUser(id))
          .slice(0, 8);

        if (!candidates.length) {
          candidates = listUsers()
            .map((user) => user.discordId)
            .filter((id) => id !== discordId)
            .slice(0, 6);
        }
        if (!candidates.length) {
          throw new Error("Nobody else has linked Spotify yet.");
        }

        const selfTop = await getTop(discordId, "medium_term");
        const settled = await Promise.allSettled(
          candidates.map(async (id) => {
            const otherTop = await getTop(id, "medium_term");
            const result = compareTaste(
              { artists: selfTop.artists, tracks: selfTop.tracks },
              { artists: otherTop.artists, tracks: otherTop.tracks }
            );
            return {
              name: displayName(id),
              score: result.score,
              shared: result.sharedArtists.slice(0, 2).join(", "),
            };
          })
        );
        const matches: Array<{ name: string; score: number; shared: string }> = [];
        for (const outcome of settled) {
          if (outcome.status === "fulfilled") matches.push(outcome.value);
          /* rejected: skip users whose tokens fail */
        }
        matches.sort((a, b) => b.score - a.score);

        await interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setTitle("Closest taste")
              .setDescription(
                matches.length
                  ? matches
                      .slice(0, 5)
                      .map(
                        (match, index) =>
                          `**${index + 1}. ${escapeMarkdown(match.name)} · ${match.score}%** · ${tasteLabel(match.score)}${
                            match.shared ? `\n${escapeMarkdown(match.shared)}` : ""
                          }`
                      )
                      .join("\n\n")
                  : "Could not compare with anyone in your follow graph."
              )
              .setColor(0xb7f0a1)
              .setFooter({ text: "Uses your 6-month top artists and tracks" }),
          ],
        });
        return;
      }

      case "shout": {
        const target = targetUserId(interaction, true) as string;
        if (target === discordId) throw new Error("You cannot shout at yourself.");
        ensureLinked(discordId);
        const targetUser = ensureLinked(target, "that user");
        const message = interaction.options.getString("message", true).trim();
        if (!message) throw new Error("Write a message first.");
        if (message.length > 140) throw new Error("Shouts are limited to 140 characters.");
        addShout(target, discordId, message);
        await interaction.reply({
          embeds: [shoutEmbed(displayName(discordId), targetUser.displayName, message)],
          allowedMentions: { parse: [] },
        });
        return;
      }

      case "clearshouts": {
        const confirm = interaction.options.getBoolean("confirm") ?? false;
        if (!confirm) {
          await interaction.reply({
            content: "Pass `confirm:true` to delete the shouts on your profile.",
            ephemeral: true,
          });
          return;
        }
        ensureLinked(discordId);
        const removed = clearShouts(discordId);
        await interaction.reply({
          content: removed ? `Deleted ${removed} shout${removed === 1 ? "" : "s"} from your profile.` : "Your profile has no shouts.",
          ephemeral: true,
        });
        return;
      }

      case "recommend": {
        await interaction.deferReply({ ephemeral: !isPublic(interaction) });
        ensureLinked(discordId);
        const top = await getTop(discordId, "medium_term");
        const genre = topGenre(top.artists);
        if (genre === "n/a") throw new Error("Spotify did not return genre tags for your top artists.");
        const known = new Set(top.artists.map((artist) => artist.id));
        const artists = (await searchArtists(discordId, `genre:"${genre}"`, 12))
          .filter((artist) => !known.has(artist.id))
          .slice(0, 5);
        await interaction.editReply({ embeds: [recommendEmbed(genre, artists)] });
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

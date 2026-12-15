import { Client, Events, GatewayIntentBits, OAuth2Scopes } from "discord.js";
import { commandData, handleCommand } from "./commands";
import { config, spotifyConfigured } from "./config";
import { closeDatabase } from "./db";
import { startServer } from "./oauth";
import { migratePlainSecrets } from "./spotify";

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
let httpServer: ReturnType<typeof startServer> | null = null;
let shuttingDown = false;

async function registerCommands(): Promise<void> {
  if (!client.application) return;
  if (config.discordGuildId) {
    await client.application.commands.set(commandData, config.discordGuildId);
    console.log(`[discord] registered commands in guild ${config.discordGuildId}`);
  } else {
    await client.application.commands.set(commandData);
    console.log("[discord] registered global commands (may take a few minutes to appear)");
  }
}

client.once(Events.ClientReady, async (ready) => {
  console.log(`[discord] logged in as ${ready.user.tag}`);

  try {
    await registerCommands();
    const invite = ready.generateInvite({
      scopes: [OAuth2Scopes.Bot, OAuth2Scopes.ApplicationsCommands],
    });
    console.log(`[discord] invite: ${invite}`);
  } catch (error) {
    console.error("[discord] command registration failed", error);
  }

  if (!spotifyConfigured()) {
    console.warn("[spotify] live mode is off: set SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET and PUBLIC_BASE_URL");
  }
  if (!config.tokenKey) {
    console.warn("[crypto] TOKEN_KEY is not set; Spotify tokens are stored without encryption");
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  try {
    await handleCommand(interaction);
  } catch (error) {
    console.error("[discord] unhandled interaction error", error);
  }
});

client.on(Events.Error, (error) => {
  console.error("[discord] client error", error);
});

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[bot] ${signal}, shutting down`);

  httpServer?.close();
  try {
    await client.destroy();
  } catch {
    /* ignore */
  }
  closeDatabase();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("unhandledRejection", (error) => {
  console.error("[bot] unhandled rejection", error);
});
process.on("uncaughtException", (error) => {
  console.error("[bot] uncaught exception", error);
  void shutdown("uncaughtException");
});

async function main(): Promise<void> {
  const migrated = migratePlainSecrets();
  if (migrated > 0) {
    console.log(`[crypto] resealed ${migrated} stored Spotify token(s)`);
  }
  httpServer = startServer();
  if (!config.discordToken) {
    throw new Error("Missing required environment variable: DISCORD_TOKEN (or run `npm run serve` for the web server only)");
  }
  await client.login(config.discordToken);
}

void main().catch((error) => {
  console.error("[bot] failed to start", error);
  closeDatabase();
  process.exit(1);
});

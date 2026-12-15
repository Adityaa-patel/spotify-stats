import path from "node:path";
import "dotenv/config";

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function optional(name: string): string {
  return process.env[name]?.trim() ?? "";
}

function integer(name: string, fallback: number): number {
  const parsed = Number.parseInt(optional(name), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

const publicBaseUrl = optional("PUBLIC_BASE_URL").replace(/\/+$/, "");
if (publicBaseUrl) {
  try {
    new URL(publicBaseUrl);
  } catch {
    throw new Error(`PUBLIC_BASE_URL is not a valid URL: ${publicBaseUrl}`);
  }
}

export const config = {
  discordToken: required("DISCORD_TOKEN"),
  discordGuildId: optional("DISCORD_GUILD_ID"),
  spotifyClientId: optional("SPOTIFY_CLIENT_ID"),
  spotifyClientSecret: optional("SPOTIFY_CLIENT_SECRET"),
  publicBaseUrl,
  webOrigins: optional("WEB_ORIGIN")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  port: integer("PORT", 8791),
  dbPath: path.resolve(optional("DB_PATH") || "./data/bot.db"),
  tokenKey: optional("TOKEN_KEY") || null,
  historyLimit: Math.max(500, integer("HISTORY_LIMIT", 5000)),
};

if (publicBaseUrl && !config.tokenKey) {
  throw new Error(
    "TOKEN_KEY is required when PUBLIC_BASE_URL is set: a public deployment must not store Spotify tokens in plain text."
  );
}

export const spotifyRedirectUri = publicBaseUrl ? `${publicBaseUrl}/auth/callback` : "";

export function spotifyConfigured(): boolean {
  return Boolean(config.spotifyClientId && config.spotifyClientSecret && config.publicBaseUrl);
}

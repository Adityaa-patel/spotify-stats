import path from "node:path";
import "dotenv/config";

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

const webDistEnv = optional("WEB_DIST");

export const config = {
  // Optional so the HTTP server (web BFF + callback + social API) can run
  // without the Discord gateway: `npm run serve`. index.ts requires it.
  discordToken: optional("DISCORD_TOKEN"),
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
  // Built web app served at the server root when present. Default: the
  // repo's dist/ next to bot/ (cwd is bot/ when run via npm scripts).
  webDist: path.resolve(webDistEnv || path.resolve(process.cwd(), "../dist")),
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

/** Just the Spotify app credentials: enough for the web BFF, whose redirect
 *  URI is derived from the browser's origin, with or without a tunnel. */
export function spotifyCredentialsConfigured(): boolean {
  return Boolean(config.spotifyClientId && config.spotifyClientSecret);
}

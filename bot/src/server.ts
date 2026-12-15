/**
 * HTTP-only entrypoint: web BFF, Spotify login callbacks and the social API,
 * without logging a Discord bot into the gateway. Useful for running just the
 * web app, or when the bot runs elsewhere.
 */
import { migratePlainSecrets } from "./spotify";
import { startServer } from "./oauth";

function main(): void {
  const migrated = migratePlainSecrets();
  if (migrated > 0) {
    console.log(`[crypto] resealed ${migrated} stored Spotify token(s)`);
  }
  startServer();
}

try {
  main();
} catch (error) {
  console.error("[server] failed to start", error);
  process.exit(1);
}

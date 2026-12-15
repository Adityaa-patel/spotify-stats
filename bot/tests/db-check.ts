/**
 * Integration checks for src/db.ts, run with tsx (`npm run test:db`, chained
 * from `npm test`). This runs outside Vitest because Vite cannot resolve the
 * `node:sqlite` builtin that db.ts imports.
 */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// db.ts reads config at import time, so point it at a throwaway database
// (and satisfy the required env) before importing it dynamically.
process.env.DISCORD_TOKEN ??= "test-token";
process.env.DB_PATH = path.join(mkdtempSync(path.join(tmpdir(), "spotbot-")), "bot.db");

async function main(): Promise<void> {
  const db = await import("../src/db");
  try {
    // One live link state per user.
    db.createState("state-old", "user-1", 60_000);
    db.createState("state-new", "user-1", 60_000);
    assert.equal(db.consumeState("state-old"), null);
    assert.equal(db.consumeState("state-new"), "user-1");

    // Unlink deletes pending states too.
    db.upsertUser("user-2", "spotify-2", "Two", "secret-2");
    db.createState("state-2", "user-2", 60_000);
    db.deleteUser("user-2");
    assert.equal(db.consumeState("state-2"), null);
    assert.equal(db.getUser("user-2"), null);

    // Compare-and-swap secret updates.
    db.upsertUser("user-3", "spotify-3", "Three", "secret-v1");
    assert.equal(db.updateUserSecret("user-3", "secret-v1", "secret-v2"), true);
    assert.equal(db.updateUserSecret("user-3", "secret-v1", "secret-stale"), false);
    assert.equal(db.getUser("user-3")?.secret, "secret-v2");

    // Account switch clears the old account's plays in the same transaction.
    db.upsertUser("user-4", "spotify-old", "Four", "secret-old");
    db.insertPlays("user-4", [
      {
        trackId: "t1",
        playedAt: 1_000,
        name: "Song",
        artist: "Artist",
        album: "Album",
        image: null,
        durationMs: 1000,
        releaseYear: 2024,
      },
    ]);
    assert.equal(db.countPlays("user-4"), 1);
    db.linkUser("user-4", "spotify-new", "Four", "secret-new", true);
    assert.equal(db.countPlays("user-4"), 0);
    assert.equal(db.getUser("user-4")?.spotifyId, "spotify-new");

    // Shouts: length enforced, rapid repeats deduped.
    db.addShout("target-1", "author-1", "nice one");
    db.addShout("target-1", "author-1", "nice one");
    assert.equal(db.listShouts("target-1").length, 1);
    assert.throws(() => db.addShout("target-1", "author-1", "x".repeat(141)));
    assert.throws(() => db.addShout("target-1", "author-1", "   "));

    console.log("db-check passed");
  } finally {
    db.closeDatabase();
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});

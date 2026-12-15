import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { config } from "./config";
import type { LovedTrack, PlayRow, Shout, UserRow } from "./types";

mkdirSync(path.dirname(config.dbPath), { recursive: true });

const db = new DatabaseSync(config.dbPath);
db.exec("PRAGMA journal_mode = WAL;");
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    discord_id   TEXT PRIMARY KEY,
    spotify_id   TEXT NOT NULL,
    display_name TEXT NOT NULL,
    secret       TEXT NOT NULL,
    linked_at    INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS states (
    state       TEXT PRIMARY KEY,
    discord_id  TEXT NOT NULL,
    expires_at  INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS plays (
    discord_id  TEXT NOT NULL,
    track_id    TEXT NOT NULL,
    played_at   INTEGER NOT NULL,
    name        TEXT NOT NULL,
    artist      TEXT NOT NULL,
    album       TEXT NOT NULL,
    image       TEXT,
    duration_ms INTEGER NOT NULL,
    release_year INTEGER,
    PRIMARY KEY (discord_id, track_id, played_at)
  );

  CREATE INDEX IF NOT EXISTS idx_plays_user_time ON plays(discord_id, played_at DESC);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_users_spotify ON users(spotify_id);

  CREATE TABLE IF NOT EXISTS follows (
    follower_id TEXT NOT NULL,
    target_id   TEXT NOT NULL,
    created_at  INTEGER NOT NULL,
    PRIMARY KEY (follower_id, target_id)
  );
  CREATE INDEX IF NOT EXISTS idx_follows_target ON follows(target_id);

  CREATE TABLE IF NOT EXISTS loved (
    discord_id TEXT NOT NULL,
    track_id   TEXT NOT NULL,
    name       TEXT NOT NULL,
    artist     TEXT NOT NULL,
    album      TEXT NOT NULL,
    image      TEXT,
    url        TEXT NOT NULL,
    loved_at   INTEGER NOT NULL,
    PRIMARY KEY (discord_id, track_id)
  );

  CREATE TABLE IF NOT EXISTS shouts (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    target_id  TEXT NOT NULL,
    author_id  TEXT NOT NULL,
    message    TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_shouts_target ON shouts(target_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS web_sessions (
    id_hash      TEXT PRIMARY KEY,
    spotify_id   TEXT NOT NULL,
    display_name TEXT NOT NULL,
    secret       TEXT NOT NULL,
    created_at   INTEGER NOT NULL,
    expires_at   INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS web_login_states (
    state        TEXT PRIMARY KEY,
    verifier     TEXT NOT NULL,
    redirect_uri TEXT NOT NULL,
    expires_at   INTEGER NOT NULL
  );
`);

function userFromRow(row: Record<string, unknown>): UserRow {
  return {
    discordId: String(row.discord_id),
    spotifyId: String(row.spotify_id),
    displayName: String(row.display_name),
    secret: String(row.secret),
    linkedAt: Number(row.linked_at),
  };
}

export function getUser(discordId: string): UserRow | null {
  const row = db
    .prepare("SELECT * FROM users WHERE discord_id = ?")
    .get(discordId) as Record<string, unknown> | undefined;
  return row ? userFromRow(row) : null;
}

export function getUserBySpotifyId(spotifyId: string): UserRow | null {
  const row = db
    .prepare("SELECT * FROM users WHERE spotify_id = ?")
    .get(spotifyId) as Record<string, unknown> | undefined;
  return row ? userFromRow(row) : null;
}

const UPSERT_USER_SQL = `INSERT INTO users (discord_id, spotify_id, display_name, secret, linked_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(discord_id) DO UPDATE SET
       spotify_id = excluded.spotify_id,
       display_name = excluded.display_name,
       secret = excluded.secret,
       linked_at = excluded.linked_at`;

export function upsertUser(
  discordId: string,
  spotifyId: string,
  displayName: string,
  secret: string
): void {
  db.prepare(UPSERT_USER_SQL).run(discordId, spotifyId, displayName, secret, Date.now());
}

/** Link (or re-link) an account atomically: when the Spotify account changed,
 *  the old account's plays/loved tracks are cleared inside the same
 *  transaction as the upsert, so a failure cannot wipe history and then
 *  leave the old secret behind. Callers must check spotify-id clashes first. */
export function linkUser(
  discordId: string,
  spotifyId: string,
  displayName: string,
  secret: string,
  clearAccountDataFirst: boolean
): void {
  db.exec("BEGIN");
  try {
    if (clearAccountDataFirst) {
      db.prepare("DELETE FROM plays WHERE discord_id = ?").run(discordId);
      db.prepare("DELETE FROM loved WHERE discord_id = ?").run(discordId);
    }
    db.prepare(UPSERT_USER_SQL).run(discordId, spotifyId, displayName, secret, Date.now());
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

/** Compare-and-swap secret update: only writes when the stored secret is
 *  still the one the caller read. Returns false when it changed underneath
 *  (unlink/relink during a refresh), so stale tokens cannot overwrite a
 *  newer link. */
export function updateUserSecret(
  discordId: string,
  expectedSecret: string,
  nextSecret: string
): boolean {
  const result = db
    .prepare("UPDATE users SET secret = ? WHERE discord_id = ? AND secret = ?")
    .run(nextSecret, discordId, expectedSecret);
  return Number(result.changes ?? 0) > 0;
}

export function listSecrets(): Array<{ discordId: string; secret: string }> {
  const rows = db
    .prepare("SELECT discord_id, secret FROM users")
    .all() as Array<Record<string, unknown>>;
  return rows.map((row) => ({
    discordId: String(row.discord_id),
    secret: String(row.secret),
  }));
}

export function deleteUser(discordId: string): void {
  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM plays WHERE discord_id = ?").run(discordId);
    db.prepare("DELETE FROM follows WHERE follower_id = ? OR target_id = ?").run(discordId, discordId);
    db.prepare("DELETE FROM loved WHERE discord_id = ?").run(discordId);
    db.prepare("DELETE FROM shouts WHERE target_id = ? OR author_id = ?").run(discordId, discordId);
    db.prepare("DELETE FROM states WHERE discord_id = ?").run(discordId);
    db.prepare("DELETE FROM users WHERE discord_id = ?").run(discordId);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function clearAccountData(discordId: string): void {
  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM plays WHERE discord_id = ?").run(discordId);
    db.prepare("DELETE FROM loved WHERE discord_id = ?").run(discordId);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function createState(state: string, discordId: string, ttlMs: number): void {
  db.prepare("DELETE FROM states WHERE expires_at < ?").run(Date.now());
  // One live link attempt per user: superseded states die immediately, so an
  // old /link button cannot resurrect a link after /unlink.
  db.prepare("DELETE FROM states WHERE discord_id = ?").run(discordId);
  db.prepare("INSERT INTO states (state, discord_id, expires_at) VALUES (?, ?, ?)").run(
    state,
    discordId,
    Date.now() + ttlMs
  );
}

export function consumeState(state: string): string | null {
  const row = db
    .prepare("SELECT discord_id, expires_at FROM states WHERE state = ?")
    .get(state) as { discord_id?: unknown; expires_at?: unknown } | undefined;
  if (!row) return null;

  db.prepare("DELETE FROM states WHERE state = ?").run(state);
  if (Number(row.expires_at) < Date.now()) return null;
  return String(row.discord_id);
}

export interface WebLoginStateRow {
  state: string;
  verifier: string;
  redirectUri: string;
  expiresAt: number;
}

export function createWebLoginState(
  state: string,
  verifier: string,
  redirectUri: string,
  ttlMs: number
): void {
  const now = Date.now();
  db.prepare("DELETE FROM web_login_states WHERE expires_at < ?").run(now);
  db.prepare(
    "INSERT INTO web_login_states (state, verifier, redirect_uri, expires_at) VALUES (?, ?, ?, ?)"
  ).run(state, verifier, redirectUri, now + ttlMs);
}

/** Single use: the row is deleted whether or not it had expired. */
export function consumeWebLoginState(state: string): WebLoginStateRow | null {
  const row = db
    .prepare("SELECT verifier, redirect_uri, expires_at FROM web_login_states WHERE state = ?")
    .get(state) as Record<string, unknown> | undefined;
  if (!row) return null;
  db.prepare("DELETE FROM web_login_states WHERE state = ?").run(state);
  if (Number(row.expires_at) < Date.now()) return null;
  return {
    state,
    verifier: String(row.verifier),
    redirectUri: String(row.redirect_uri),
    expiresAt: Number(row.expires_at),
  };
}

export interface WebSessionRow {
  idHash: string;
  spotifyId: string;
  displayName: string;
  secret: string;
  expiresAt: number;
}

function webSessionFromRow(row: Record<string, unknown>): WebSessionRow {
  return {
    idHash: String(row.id_hash),
    spotifyId: String(row.spotify_id),
    displayName: String(row.display_name),
    secret: String(row.secret),
    expiresAt: Number(row.expires_at),
  };
}

export function createWebSession(
  idHash: string,
  spotifyId: string,
  displayName: string,
  secret: string,
  ttlMs: number
): void {
  const now = Date.now();
  db.prepare(
    `INSERT INTO web_sessions (id_hash, spotify_id, display_name, secret, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(idHash, spotifyId, displayName, secret, now, now + ttlMs);
}

export function getWebSession(idHash: string): WebSessionRow | null {
  const row = db
    .prepare(
      "SELECT id_hash, spotify_id, display_name, secret, expires_at FROM web_sessions WHERE id_hash = ?"
    )
    .get(idHash) as Record<string, unknown> | undefined;
  if (!row) return null;
  const session = webSessionFromRow(row);
  if (session.expiresAt <= Date.now()) {
    db.prepare("DELETE FROM web_sessions WHERE id_hash = ?").run(idHash);
    return null;
  }
  return session;
}

/** Compare-and-swap on the sealed token blob, matching updateUserSecret. */
export function updateWebSessionSecret(
  idHash: string,
  expectedSecret: string,
  nextSecret: string
): boolean {
  const result = db
    .prepare("UPDATE web_sessions SET secret = ? WHERE id_hash = ? AND secret = ?")
    .run(nextSecret, idHash, expectedSecret);
  return Number(result.changes ?? 0) > 0;
}

export function touchWebSession(idHash: string, ttlMs: number): void {
  db.prepare("UPDATE web_sessions SET expires_at = ? WHERE id_hash = ?").run(
    Date.now() + ttlMs,
    idHash
  );
}

export function deleteWebSession(idHash: string): void {
  db.prepare("DELETE FROM web_sessions WHERE id_hash = ?").run(idHash);
}

export function purgeExpiredWebData(): void {
  const now = Date.now();
  db.prepare("DELETE FROM web_sessions WHERE expires_at <= ?").run(now);
  db.prepare("DELETE FROM web_login_states WHERE expires_at < ?").run(now);
}

export function insertPlays(discordId: string, rows: PlayRow[]): void {
  if (!rows.length) return;

  const statement = db.prepare(
    `INSERT OR IGNORE INTO plays
     (discord_id, track_id, played_at, name, artist, album, image, duration_ms, release_year)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  let inserted = 0;
  db.exec("BEGIN");
  try {
    for (const row of rows) {
      const result = statement.run(
        discordId,
        row.trackId,
        row.playedAt,
        row.name,
        row.artist,
        row.album,
        row.image,
        row.durationMs,
        row.releaseYear
      );
      if (Number(result.changes ?? 0) > 0) inserted += 1;
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  // Prune only when something was actually added; most inserts are
  // duplicates of the last 50 plays Spotify already returned.
  if (inserted > 0) {
    db.prepare(
      `DELETE FROM plays
       WHERE discord_id = ?
         AND rowid NOT IN (
           SELECT rowid FROM plays WHERE discord_id = ? ORDER BY played_at DESC LIMIT ?
         )`
    ).run(discordId, discordId, config.historyLimit);
  }
}

export function getPlays(discordId: string, limit = config.historyLimit): PlayRow[] {
  const rows = db
    .prepare(
      `SELECT track_id, played_at, name, artist, album, image, duration_ms, release_year
       FROM plays WHERE discord_id = ? ORDER BY played_at DESC LIMIT ?`
    )
    .all(discordId, limit) as Array<Record<string, unknown>>;

  return rows.map((row) => ({
    trackId: String(row.track_id),
    playedAt: Number(row.played_at),
    name: String(row.name),
    artist: String(row.artist),
    album: String(row.album),
    image: row.image === null || row.image === undefined ? null : String(row.image),
    durationMs: Number(row.duration_ms),
    releaseYear: row.release_year === null || row.release_year === undefined
      ? null
      : Number(row.release_year),
  }));
}

export function countPlays(discordId: string): number {
  const row = db
    .prepare("SELECT COUNT(*) AS total FROM plays WHERE discord_id = ?")
    .get(discordId) as { total?: unknown } | undefined;
  return Number(row?.total ?? 0);
}

export function follow(followerId: string, targetId: string): void {
  db.prepare(
    "INSERT OR IGNORE INTO follows (follower_id, target_id, created_at) VALUES (?, ?, ?)"
  ).run(followerId, targetId, Date.now());
}

export function unfollow(followerId: string, targetId: string): void {
  db.prepare("DELETE FROM follows WHERE follower_id = ? AND target_id = ?").run(
    followerId,
    targetId
  );
}

export function isFollowing(followerId: string, targetId: string): boolean {
  return Boolean(
    db
      .prepare("SELECT 1 FROM follows WHERE follower_id = ? AND target_id = ?")
      .get(followerId, targetId)
  );
}

export function listFollowing(discordId: string): string[] {
  return (
    db
      .prepare("SELECT target_id FROM follows WHERE follower_id = ? ORDER BY created_at DESC")
      .all(discordId) as Array<{ target_id: unknown }>
  ).map((row) => String(row.target_id));
}

export function listFollowers(discordId: string): string[] {
  return (
    db
      .prepare("SELECT follower_id FROM follows WHERE target_id = ? ORDER BY created_at DESC")
      .all(discordId) as Array<{ follower_id: unknown }>
  ).map((row) => String(row.follower_id));
}

export function followCounts(discordId: string): { following: number; followers: number } {
  const following = db
    .prepare("SELECT COUNT(*) AS total FROM follows WHERE follower_id = ?")
    .get(discordId) as { total?: unknown } | undefined;
  const followers = db
    .prepare("SELECT COUNT(*) AS total FROM follows WHERE target_id = ?")
    .get(discordId) as { total?: unknown } | undefined;
  return {
    following: Number(following?.total ?? 0),
    followers: Number(followers?.total ?? 0),
  };
}

export function addLoved(discordId: string, track: Omit<LovedTrack, "lovedAt">): void {
  db.prepare(
    `INSERT OR REPLACE INTO loved
     (discord_id, track_id, name, artist, album, image, url, loved_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    discordId,
    track.trackId,
    track.name,
    track.artist,
    track.album,
    track.image,
    track.url,
    Date.now()
  );
}

export function listLoved(discordId: string, limit = 10): LovedTrack[] {
  const rows = db
    .prepare(
      `SELECT track_id, name, artist, album, image, url, loved_at
       FROM loved WHERE discord_id = ? ORDER BY loved_at DESC LIMIT ?`
    )
    .all(discordId, limit) as Array<Record<string, unknown>>;

  return rows.map((row) => ({
    trackId: String(row.track_id),
    name: String(row.name),
    artist: String(row.artist),
    album: String(row.album),
    image: row.image === null || row.image === undefined ? null : String(row.image),
    url: String(row.url),
    lovedAt: Number(row.loved_at),
  }));
}

export function countLoved(discordId: string): number {
  const row = db
    .prepare("SELECT COUNT(*) AS total FROM loved WHERE discord_id = ?")
    .get(discordId) as { total?: unknown } | undefined;
  return Number(row?.total ?? 0);
}

export function listLovedIds(discordId: string, limit = 500): Set<string> {
  const rows = db
    .prepare("SELECT track_id FROM loved WHERE discord_id = ? LIMIT ?")
    .all(discordId, limit) as Array<{ track_id: unknown }>;
  return new Set(rows.map((row) => String(row.track_id)));
}

export function isLoved(discordId: string, trackId: string): boolean {
  return Boolean(
    db
      .prepare("SELECT 1 FROM loved WHERE discord_id = ? AND track_id = ?")
      .get(discordId, trackId)
  );
}

export function addShout(targetId: string, authorId: string, message: string): void {
  const trimmed = message.trim();
  if (!trimmed || trimmed.length > 140) {
    throw new Error("Shout must be between 1 and 140 characters.");
  }
  // Idempotency guard: a double-submit (web Enter key, Discord retry after a
  // slow reply) must not post the same shout twice.
  const duplicate = db
    .prepare(
      `SELECT 1 FROM shouts
       WHERE target_id = ? AND author_id = ? AND message = ? AND created_at > ?`
    )
    .get(targetId, authorId, trimmed, Date.now() - 10_000);
  if (duplicate) return;

  db.prepare(
    "INSERT INTO shouts (target_id, author_id, message, created_at) VALUES (?, ?, ?, ?)"
  ).run(targetId, authorId, trimmed, Date.now());
  db.prepare(
    `DELETE FROM shouts
     WHERE target_id = ?
       AND id NOT IN (
         SELECT id FROM shouts WHERE target_id = ? ORDER BY created_at DESC LIMIT 50
       )`
  ).run(targetId, targetId);
}

export function listShouts(targetId: string, limit = 5): Shout[] {
  const rows = db
    .prepare(
      "SELECT author_id, message, created_at FROM shouts WHERE target_id = ? ORDER BY created_at DESC LIMIT ?"
    )
    .all(targetId, limit) as Array<Record<string, unknown>>;
  return rows.map((row) => ({
    authorId: String(row.author_id),
    message: String(row.message),
    createdAt: Number(row.created_at),
  }));
}

export function clearShouts(targetId: string): number {
  const result = db.prepare("DELETE FROM shouts WHERE target_id = ?").run(targetId);
  return Number(result.changes ?? 0);
}

export function listUsers(): Array<{ discordId: string; displayName: string }> {
  const rows = db
    .prepare("SELECT discord_id, display_name FROM users ORDER BY linked_at DESC")
    .all() as Array<Record<string, unknown>>;
  return rows.map((row) => ({
    discordId: String(row.discord_id),
    displayName: String(row.display_name),
  }));
}

export type LeaderboardMetric = "scrobbles" | "hours" | "loved";

export function leaderboard(
  metric: LeaderboardMetric,
  limit = 10
): Array<{ discordId: string; value: number }> {
  const sql =
    metric === "hours"
      ? "SELECT discord_id, SUM(duration_ms) AS value FROM plays GROUP BY discord_id ORDER BY value DESC LIMIT ?"
      : metric === "loved"
        ? "SELECT discord_id, COUNT(*) AS value FROM loved GROUP BY discord_id ORDER BY value DESC LIMIT ?"
        : "SELECT discord_id, COUNT(*) AS value FROM plays GROUP BY discord_id ORDER BY value DESC LIMIT ?";

  const rows = db.prepare(sql).all(limit) as Array<{ discord_id: unknown; value: unknown }>;
  return rows.map((row) => ({ discordId: String(row.discord_id), value: Number(row.value) }));
}

export function closeDatabase(): void {
  db.close();
}

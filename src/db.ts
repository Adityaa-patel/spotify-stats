import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { config } from "./config";
import type { PlayRow, UserRow } from "./types";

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

export function upsertUser(
  discordId: string,
  spotifyId: string,
  displayName: string,
  secret: string
): void {
  db.prepare(
    `INSERT INTO users (discord_id, spotify_id, display_name, secret, linked_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(discord_id) DO UPDATE SET
       spotify_id = excluded.spotify_id,
       display_name = excluded.display_name,
       secret = excluded.secret,
       linked_at = excluded.linked_at`
  ).run(discordId, spotifyId, displayName, secret, Date.now());
}

export function updateUserSecret(discordId: string, secret: string): void {
  db.prepare("UPDATE users SET secret = ? WHERE discord_id = ?").run(secret, discordId);
}

export function deleteUser(discordId: string): void {
  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM plays WHERE discord_id = ?").run(discordId);
    db.prepare("DELETE FROM users WHERE discord_id = ?").run(discordId);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function createState(state: string, discordId: string, ttlMs: number): void {
  db.prepare("DELETE FROM states WHERE expires_at < ?").run(Date.now());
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

export function insertPlays(discordId: string, rows: PlayRow[]): void {
  if (!rows.length) return;

  const statement = db.prepare(
    `INSERT OR IGNORE INTO plays
     (discord_id, track_id, played_at, name, artist, album, image, duration_ms, release_year)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  db.exec("BEGIN");
  try {
    for (const row of rows) {
      statement.run(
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
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  db.prepare(
    `DELETE FROM plays
     WHERE discord_id = ?
       AND rowid NOT IN (
         SELECT rowid FROM plays WHERE discord_id = ? ORDER BY played_at DESC LIMIT ?
       )`
  ).run(discordId, discordId, config.historyLimit);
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

export function closeDatabase(): void {
  db.close();
}

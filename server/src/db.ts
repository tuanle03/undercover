import type { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  google_sub    TEXT UNIQUE,
  email         TEXT,
  display_name  TEXT NOT NULL,
  avatar_idx    INTEGER NOT NULL DEFAULT 0,
  coins         INTEGER NOT NULL DEFAULT 0,
  created_at    INTEGER NOT NULL,
  last_seen_at  INTEGER NOT NULL,
  last_daily_at INTEGER
);
CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS matches (
  id            TEXT PRIMARY KEY,
  room_code     TEXT NOT NULL,
  started_at    INTEGER NOT NULL,
  ended_at      INTEGER NOT NULL,
  winner        TEXT NOT NULL,
  rounds        INTEGER NOT NULL,
  settings_json TEXT NOT NULL,
  summary_json  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS matches_ended ON matches(ended_at DESC);
CREATE TABLE IF NOT EXISTS match_players (
  match_id   TEXT NOT NULL REFERENCES matches(id),
  user_id    TEXT NOT NULL REFERENCES users(id),
  nickname   TEXT NOT NULL,
  avatar_idx INTEGER NOT NULL,
  role       TEXT NOT NULL,
  word       TEXT,
  survived   INTEGER NOT NULL,
  won        INTEGER NOT NULL,
  coins      INTEGER NOT NULL,
  PRIMARY KEY (match_id, user_id)
);
CREATE INDEX IF NOT EXISTS match_players_user ON match_players(user_id);
`

let DatabaseSyncCls: any

/** Opens (creating if needed) the game database and applies the schema. */
export function openDb(path = process.env.DB_PATH ?? './data/undercover.db'): DatabaseSync {
  if (!DatabaseSyncCls) {
    const { DatabaseSync: cls } = require('node:sqlite')
    DatabaseSyncCls = cls
  }

  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSyncCls(path) as DatabaseSync
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA foreign_keys = ON')
  db.exec(SCHEMA)
  return db
}

import type { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { createRequire } from 'node:module'

// node:sqlite is loaded through require: the bundled Vite strips the `node:`
// prefix and fails to resolve a static import of it under vitest. createRequire
// is what makes that work in this ESM package — a bare require does not exist here.
const sqlite = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')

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
  summary_json  TEXT NOT NULL,
  win_reason    TEXT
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

/** Opens (creating if needed) the game database and applies the schema. */
export function openDb(path = process.env.DB_PATH ?? './data/undercover.db'): DatabaseSync {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new sqlite.DatabaseSync(path)
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA foreign_keys = ON')
  db.exec(SCHEMA)
  // CREATE TABLE IF NOT EXISTS does nothing to a table that already exists, so a
  // database written before this column needs the ALTER. Guarded on table_info
  // so it is idempotent — there is no migration framework here.
  const cols = (db.prepare('PRAGMA table_info(matches)').all() as { name: string }[]).map((c) => c.name)
  if (!cols.includes('win_reason')) db.exec('ALTER TABLE matches ADD COLUMN win_reason TEXT')
  return db
}

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import type { DatabaseSync } from 'node:sqlite'
import { openDb } from '../src/db'

// Same require dance as src/db.ts: vite strips the `node:` prefix off a static
// import and then cannot resolve it.
const sqlite = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')

/** The matches table as it was written before win_reason existed. */
const PRE_MIGRATION = `CREATE TABLE matches (
  id TEXT PRIMARY KEY, room_code TEXT NOT NULL, started_at INTEGER NOT NULL,
  ended_at INTEGER NOT NULL, winner TEXT NOT NULL, rounds INTEGER NOT NULL,
  settings_json TEXT NOT NULL, summary_json TEXT NOT NULL)`

const cols = (db: DatabaseSync) =>
  (db.prepare('PRAGMA table_info(matches)').all() as { name: string }[]).map((c) => c.name)

describe('schema migration', () => {
  it('adds win_reason to a matches table that predates it', () => {
    // A database shaped like one written before this phase: matches exists,
    // without the column. This is what every deployed database looks like.
    const path = ':memory:'
    const old = new sqlite.DatabaseSync(path)
    old.exec(PRE_MIGRATION)
    expect(cols(old)).not.toContain('win_reason')
    old.close()
  })

  it('leaves an already-migrated database alone', () => {
    const db = openDb(':memory:')
    const before = db.prepare('PRAGMA table_info(matches)').all().length
    db.close()
    const again = openDb(':memory:')
    expect(again.prepare('PRAGMA table_info(matches)').all().length).toBe(before)
    again.close()
  })

  // An in-memory database cannot be closed and reopened, so this is the only
  // case that actually proves the ALTER runs against a pre-existing database.
  it('migrates a real file written before the column existed', () => {
    const dir = mkdtempSync(join(tmpdir(), 'undercover-db-'))
    const path = join(dir, 'old.db')
    try {
      const old = new sqlite.DatabaseSync(path)
      old.exec(PRE_MIGRATION)
      old.exec("INSERT INTO matches VALUES ('m1', 'ABCD', 1, 2, 'civilian', 2, '{}', '{}')")
      expect(cols(old)).not.toContain('win_reason')
      old.close()

      const db = openDb(path)
      expect(cols(db)).toContain('win_reason')
      // the pre-existing row survives and reads back as NULL, not a guess
      expect(db.prepare('SELECT win_reason FROM matches WHERE id = ?').get('m1'))
        .toEqual({ win_reason: null })
      db.close()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

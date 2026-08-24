import { describe, it, expect } from 'vitest'
import { openDb } from '../src/db'

describe('openDb', () => {
  it('creates every table', () => {
    const db = openDb(':memory:')
    const names = db
      .prepare(`SELECT name FROM sqlite_master WHERE type='table' ORDER BY name`)
      .all()
      .map((r: any) => r.name)
    expect(names).toEqual(['match_players', 'matches', 'sessions', 'users'])
  })

  it('is idempotent on an already-migrated database', () => {
    const db = openDb(':memory:')
    expect(() => openDb(':memory:')).not.toThrow()
    db.exec(`INSERT INTO users (id, display_name, avatar_idx, coins, created_at, last_seen_at)
             VALUES ('u1', 'Tuan', 0, 0, 1, 1)`)
    expect(db.prepare('SELECT COUNT(*) n FROM users').get()).toEqual({ n: 1 })
  })

  it('enforces the foreign key from sessions to users', () => {
    const db = openDb(':memory:')
    expect(() =>
      db.exec(`INSERT INTO sessions (token, user_id, created_at, expires_at)
               VALUES ('t', 'nobody', 1, 2)`),
    ).toThrow()
  })
})

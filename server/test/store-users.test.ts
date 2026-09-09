import { describe, it, expect } from 'vitest'
import { openDb } from '../src/db'
import {
  SESSION_MS, addCoins, claimDailyBonus, createDevUser, createSession, deleteSession,
  getUser, resolveSession, updateProfile, upsertGoogleUser,
} from '../src/store'
import { AVATAR_COUNT } from '../../shared/types'

const fresh = () => openDb(':memory:')

describe('users', () => {
  it('creates a google user once and returns the same row afterwards', () => {
    const db = fresh()
    const a = upsertGoogleUser(db, { sub: 'g-1', email: 'a@b.c', name: 'Tuấn' })
    const b = upsertGoogleUser(db, { sub: 'g-1', email: 'a@b.c', name: 'Tuấn Đổi Tên' })
    expect(b.id).toBe(a.id)
    expect(b.displayName).toBe('Tuấn') // a later Google name never overwrites the chosen one
    expect(db.prepare('SELECT COUNT(*) n FROM users').get()).toEqual({ n: 1 })
  })

  it('gives a new user a starting avatar inside the valid range', () => {
    const db = fresh()
    const u = upsertGoogleUser(db, { sub: 'g-2', name: 'X' })
    expect(u.avatarIdx).toBeGreaterThanOrEqual(0)
    expect(u.avatarIdx).toBeLessThan(AVATAR_COUNT)
    expect(u.coins).toBe(0)
  })

  it('rejects a bad display name and accepts a good one', () => {
    const db = fresh()
    const u = createDevUser(db, 'Bảo')
    expect(updateProfile(db, u.id, { displayName: 'x' })).toEqual({ error: 'NAME_LENGTH' })
    expect(updateProfile(db, u.id, { avatarIdx: 99 })).toEqual({ error: 'INVALID_AVATAR' })
    const ok = updateProfile(db, u.id, { displayName: 'Bảo Béo', avatarIdx: 3 }) as any
    expect(ok.displayName).toBe('Bảo Béo')
    expect(ok.avatarIdx).toBe(3)
    expect(getUser(db, u.id)!.displayName).toBe('Bảo Béo')
  })

  it('falls back rather than persisting a name below the two-character floor', () => {
    const db = fresh()
    expect(upsertGoogleUser(db, { sub: 'g-3', name: 'A' }).displayName).toBe('Player')
    expect(createDevUser(db, ' B ').displayName).toBe('Player')
    expect(createDevUser(db, 'Bo').displayName).toBe('Bo')
  })
})

describe('sessions', () => {
  it('resolves a fresh token to its user', () => {
    const db = fresh()
    const u = createDevUser(db, 'Tuan')
    const token = createSession(db, u.id)
    expect(resolveSession(db, token)!.id).toBe(u.id)
  })

  it('refuses an unknown or deleted token', () => {
    const db = fresh()
    const u = createDevUser(db, 'Tuan')
    const token = createSession(db, u.id)
    expect(resolveSession(db, 'nope')).toBeNull()
    deleteSession(db, token)
    expect(resolveSession(db, token)).toBeNull()
  })

  it('refuses an expired token and drops the row', () => {
    const db = fresh()
    const u = createDevUser(db, 'Tuan')
    const token = createSession(db, u.id, 1_000)
    expect(resolveSession(db, token, 1_000 + SESSION_MS + 1)).toBeNull()
    expect(db.prepare('SELECT COUNT(*) n FROM sessions').get()).toEqual({ n: 0 })
  })

  it('slides the expiry once the token is more than five days old', () => {
    const db = fresh()
    const u = createDevUser(db, 'Tuan')
    const token = createSession(db, u.id, 1_000)
    const later = 1_000 + 6 * 24 * 60 * 60 * 1000
    resolveSession(db, token, later)
    const row = db.prepare('SELECT expires_at FROM sessions WHERE token = ?').get(token) as any
    expect(row.expires_at).toBe(later + SESSION_MS)
  })
})

describe('coins', () => {
  it('adds coins to the balance', () => {
    const db = fresh()
    const u = createDevUser(db, 'Tuan')
    addCoins(db, u.id, 30)
    addCoins(db, u.id, 12)
    expect(getUser(db, u.id)!.coins).toBe(42)
  })

  it('pays the daily bonus once per calendar day', () => {
    const db = fresh()
    const u = createDevUser(db, 'Tuan')
    const morning = new Date('2026-08-25T09:00:00').getTime()
    const evening = new Date('2026-08-25T21:00:00').getTime()
    const tomorrow = new Date('2026-08-26T08:00:00').getTime()
    expect(claimDailyBonus(db, u.id, morning)).toBe(true)
    expect(claimDailyBonus(db, u.id, evening)).toBe(false)
    expect(claimDailyBonus(db, u.id, tomorrow)).toBe(true)
  })
})

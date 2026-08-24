import { randomBytes, randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { AVATAR_COUNT } from '../../shared/types'

export const SESSION_MS = 30 * 24 * 60 * 60 * 1000
const SLIDE_AFTER_MS = 5 * 24 * 60 * 60 * 1000

export type User = {
  id: string
  googleSub: string | null
  email: string | null
  displayName: string
  avatarIdx: number
  coins: number
  createdAt: number
  lastSeenAt: number
  lastDailyAt: number | null
}

type UserRow = {
  id: string; google_sub: string | null; email: string | null; display_name: string
  avatar_idx: number; coins: number; created_at: number; last_seen_at: number
  last_daily_at: number | null
}

const toUser = (r: UserRow): User => ({
  id: r.id,
  googleSub: r.google_sub,
  email: r.email,
  displayName: r.display_name,
  avatarIdx: r.avatar_idx,
  coins: r.coins,
  createdAt: r.created_at,
  lastSeenAt: r.last_seen_at,
  lastDailyAt: r.last_daily_at,
})

/** Creation never rejects a name — a too-short one falls back, the way an empty one does. */
const normalizeName = (name: string): string => {
  const trimmed = name.trim().slice(0, 20)
  return trimmed.length >= 2 ? trimmed : 'Player'
}

export function getUser(db: DatabaseSync, id: string): User | null {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined
  return row ? toUser(row) : null
}

function insertUser(
  db: DatabaseSync,
  { googleSub, email, displayName, now }:
    { googleSub: string | null; email: string | null; displayName: string; now: number },
): User {
  const id = randomUUID()
  db.prepare(
    `INSERT INTO users (id, google_sub, email, display_name, avatar_idx, coins, created_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
  ).run(id, googleSub, email, displayName, Math.floor(Math.random() * AVATAR_COUNT), now, now)
  return getUser(db, id)!
}

/** First sight of a Google account creates the row; later logins only touch last_seen_at. */
export function upsertGoogleUser(
  db: DatabaseSync,
  p: { sub: string; email?: string; name?: string },
  now = Date.now(),
): User {
  const row = db.prepare('SELECT * FROM users WHERE google_sub = ?').get(p.sub) as UserRow | undefined
  if (row) {
    db.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').run(now, row.id)
    return getUser(db, row.id)!
  }
  const name = normalizeName(p.name ?? '')
  return insertUser(db, { googleSub: p.sub, email: p.email ?? null, displayName: name, now })
}

export function createDevUser(db: DatabaseSync, displayName: string, now = Date.now()): User {
  const name = normalizeName(displayName)
  return insertUser(db, { googleSub: null, email: null, displayName: name, now })
}

export function updateProfile(
  db: DatabaseSync,
  id: string,
  patch: { displayName?: string; avatarIdx?: number },
): User | { error: string } {
  const user = getUser(db, id)
  if (!user) return { error: 'NO_USER' }
  let { displayName, avatarIdx } = user
  if (patch.displayName !== undefined) {
    const name = patch.displayName.trim()
    if (name.length < 2 || name.length > 20) return { error: 'NAME_LENGTH' }
    displayName = name
  }
  if (patch.avatarIdx !== undefined) {
    if (!Number.isInteger(patch.avatarIdx) || patch.avatarIdx < 0 || patch.avatarIdx >= AVATAR_COUNT) {
      return { error: 'INVALID_AVATAR' }
    }
    avatarIdx = patch.avatarIdx
  }
  db.prepare('UPDATE users SET display_name = ?, avatar_idx = ? WHERE id = ?')
    .run(displayName, avatarIdx, id)
  return getUser(db, id)!
}

export function createSession(db: DatabaseSync, userId: string, now = Date.now()): string {
  const token = randomBytes(32).toString('hex')
  db.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run(token, userId, now, now + SESSION_MS)
  return token
}

/** Resolves a bearer/handshake token, dropping it when expired and sliding it when stale. */
export function resolveSession(db: DatabaseSync, token: string, now = Date.now()): User | null {
  if (!token) return null
  const row = db.prepare('SELECT user_id, created_at, expires_at FROM sessions WHERE token = ?')
    .get(token) as { user_id: string; created_at: number; expires_at: number } | undefined
  if (!row) return null
  if (row.expires_at <= now) {
    deleteSession(db, token)
    return null
  }
  if (now - row.created_at > SLIDE_AFTER_MS) {
    db.prepare('UPDATE sessions SET created_at = ?, expires_at = ? WHERE token = ?')
      .run(now, now + SESSION_MS, token)
  }
  db.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').run(now, row.user_id)
  return getUser(db, row.user_id)
}

export function deleteSession(db: DatabaseSync, token: string): void {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token)
}

export function addCoins(db: DatabaseSync, userId: string, n: number): void {
  if (!n) return
  db.prepare('UPDATE users SET coins = coins + ? WHERE id = ?').run(n, userId)
}

const dayKey = (ts: number): string => {
  const d = new Date(ts)
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}

/** True the first time it is called on a given local calendar day for this user. */
export function claimDailyBonus(db: DatabaseSync, userId: string, now = Date.now()): boolean {
  const user = getUser(db, userId)
  if (!user) return false
  if (user.lastDailyAt !== null && dayKey(user.lastDailyAt) === dayKey(now)) return false
  db.prepare('UPDATE users SET last_daily_at = ? WHERE id = ?').run(now, userId)
  return true
}

import { randomBytes, randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { AVATAR_COUNT, type Role, type RoomSettings, type Winner, type WinReason } from '../../shared/types'
/* Wire shapes live in shared/ so the client reads the same declaration the SQL
   mappers below write. Re-exported here because that is where callers look. */
import type {
  LeaderboardResult, LeaderRow, MatchListRow, MatchSummary, ReplayView, RoleStat, Stats,
} from '../../shared/wire'
export type { LeaderboardResult, LeaderRow, MatchListRow, MatchSummary, ReplayView, RoleStat, Stats }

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

export type MatchRecord = {
  id: string
  roomCode: string
  startedAt: number
  endedAt: number
  winner: Winner
  /** why the match ended; undefined when no vote ever concluded (a forfeit) */
  winReason?: WinReason
  rounds: number
  settings: RoomSettings
  summary: MatchSummary
  players: {
    userId: string; nickname: string; avatarIdx: number
    role: Role; word?: string; survived: boolean; won: boolean; coins: number
  }[]
}

/** Writes a finished match and pays out its coins in one transaction. */
export function recordMatch(db: DatabaseSync, rec: MatchRecord): void {
  db.exec('BEGIN')
  try {
    db.prepare(
      `INSERT INTO matches (id, room_code, started_at, ended_at, winner, rounds, settings_json, summary_json, win_reason)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(rec.id, rec.roomCode, rec.startedAt, rec.endedAt, rec.winner, rec.rounds,
      JSON.stringify(rec.settings), JSON.stringify(rec.summary), rec.winReason ?? null)
    const ins = db.prepare(
      `INSERT INTO match_players (match_id, user_id, nickname, avatar_idx, role, word, survived, won, coins)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    for (const p of rec.players) {
      ins.run(rec.id, p.userId, p.nickname, p.avatarIdx, p.role, p.word ?? null,
        p.survived ? 1 : 0, p.won ? 1 : 0, p.coins)
      addCoins(db, p.userId, p.coins)
    }
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

export function getUserMatches(
  db: DatabaseSync,
  userId: string,
  opts: { before?: number; limit?: number } = {},
): MatchListRow[] {
  const limit = Math.min(50, Math.max(1, opts.limit ?? 20))
  const before = opts.before ?? Number.MAX_SAFE_INTEGER
  const rows = db.prepare(
    `SELECT m.id, m.room_code, m.ended_at, m.winner, m.rounds,
            mp.role, mp.word, mp.survived, mp.won, mp.coins
       FROM match_players mp JOIN matches m ON m.id = mp.match_id
      WHERE mp.user_id = ? AND m.ended_at < ?
      ORDER BY m.ended_at DESC LIMIT ?`,
  ).all(userId, before, limit) as any[]
  return rows.map((r) => ({
    id: r.id, roomCode: r.room_code, endedAt: r.ended_at, winner: r.winner, rounds: r.rounds,
    role: r.role, word: r.word, survived: !!r.survived, won: !!r.won, coins: r.coins,
  }))
}

const WIN_REASON_SET = {
  exposed: true, survived: true, guessed: true,
  misguessed: true, outnumbered: true, deadlock: true,
} satisfies Record<WinReason, true>

/** Replays are private to the people who were in the match. */
export function getReplay(db: DatabaseSync, matchId: string, viewerId: string): ReplayView | null {
  const seat = db.prepare(
    'SELECT role, word, won, coins FROM match_players WHERE match_id = ? AND user_id = ?',
  ).get(matchId, viewerId) as
    { role: Role; word: string | null; won: number; coins: number } | undefined
  if (!seat) return null
  const row = db.prepare(
    'SELECT room_code, ended_at, winner, rounds, win_reason, summary_json FROM matches WHERE id = ?',
  ).get(matchId) as {
    room_code: string; ended_at: number; winner: Winner; rounds: number
    win_reason: string | null; summary_json: string
  } | undefined
  if (!row) return null
  // win_reason is a plain TEXT column, so an unrecognised value is treated as
  // absent rather than cast into the union and rendered as a missing string.
  // The set is keyed, not listed: `satisfies Record<WinReason, true>` demands
  // every variant and rejects extras, so the compiler catches drift both ways.
  // hasOwn, not `in`: `in` also answers true for 'constructor' and 'toString'.
  const winReason = row.win_reason && Object.hasOwn(WIN_REASON_SET, row.win_reason)
    ? (row.win_reason as WinReason) : undefined
  return {
    id: matchId,
    roomCode: row.room_code,
    endedAt: row.ended_at,
    rounds: row.rounds,
    winner: row.winner,
    ...(winReason ? { winReason } : {}),
    me: { role: seat.role, word: seat.word, won: !!seat.won, coins: seat.coins },
    summary: JSON.parse(row.summary_json) as MatchSummary,
  }
}

export function getUserStats(db: DatabaseSync, userId: string): Stats {
  const byRoleRows = db.prepare(
    `SELECT role, COUNT(*) played, SUM(won) won FROM match_players
      WHERE user_id = ? GROUP BY role`,
  ).all(userId) as { role: Role; played: number; won: number }[]
  const byRole: RoleStat[] = (['civilian', 'undercover', 'mrwhite'] as Role[]).map((role) => {
    const hit = byRoleRows.find((r) => r.role === role)
    return { role, played: hit?.played ?? 0, won: hit?.won ?? 0 }
  })
  const results = db.prepare(
    `SELECT mp.won FROM match_players mp JOIN matches m ON m.id = mp.match_id
      WHERE mp.user_id = ? ORDER BY m.ended_at DESC`,
  ).all(userId) as { won: number }[]
  let streak = 0
  for (const r of results) {
    if (!r.won) break
    streak++
  }
  let best = 0
  let run = 0
  for (const r of [...results].reverse()) {
    run = r.won ? run + 1 : 0
    if (run > best) best = run
  }
  return {
    played: byRole.reduce((n, r) => n + r.played, 0),
    won: byRole.reduce((n, r) => n + r.won, 0),
    coins: getUser(db, userId)?.coins ?? 0,
    byRole,
    streak,
    bestStreak: best,
  }
}

export function getLeaderboard(db: DatabaseSync, sort: 'coins' | 'wins', limit = 50): LeaderRow[] {
  const order = sort === 'wins' ? 'wins DESC, u.coins DESC, u.id' : 'u.coins DESC, wins DESC, u.id'
  const rows = db.prepare(
    `SELECT u.id, u.display_name, u.avatar_idx, u.coins,
            COALESCE(SUM(mp.won), 0) wins, COUNT(mp.match_id) played
       FROM users u LEFT JOIN match_players mp ON mp.user_id = u.id
      GROUP BY u.id ORDER BY ${order} LIMIT ?`,
  ).all(Math.min(50, Math.max(1, limit))) as any[]
  return rows.map((r) => ({
    userId: r.id, displayName: r.display_name, avatarIdx: r.avatar_idx,
    coins: r.coins, wins: r.wins, played: r.played,
  }))
}

/** 1-based position under the SAME ordering getLeaderboard uses, so a rank
    never disagrees with the list it is shown against. */
export function rankOf(db: DatabaseSync, sort: 'coins' | 'wins', userId: string): number | null {
  const rows = db.prepare(
    `SELECT u.id, u.coins, COALESCE(SUM(mp.won), 0) wins
       FROM users u LEFT JOIN match_players mp ON mp.user_id = u.id
      GROUP BY u.id`,
  ).all() as { id: string; coins: number; wins: number }[]
  const mine = rows.find((r) => r.id === userId)
  if (!mine) return null
  // Same three-key ordering as getLeaderboard's ORDER BY, id ascending last,
  // so a fully-tied group still gets one distinct rank per row.
  const ahead = rows.filter((r) =>
    sort === 'wins'
      ? r.wins > mine.wins
        || (r.wins === mine.wins && r.coins > mine.coins)
        || (r.wins === mine.wins && r.coins === mine.coins && r.id < mine.id)
      : r.coins > mine.coins
        || (r.coins === mine.coins && r.wins > mine.wins)
        || (r.coins === mine.coins && r.wins === mine.wins && r.id < mine.id),
  ).length
  return ahead + 1
}

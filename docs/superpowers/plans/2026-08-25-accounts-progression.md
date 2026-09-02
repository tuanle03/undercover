# Accounts, Match History & Progression — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give Undercover persistent Google-backed accounts with a profile, recorded match history with a replay summary, a leaderboard, and coins awarded for performance.

**Architecture:** An account layer wraps the existing in-memory `Room`. A SQLite file (via Node's built-in `node:sqlite`) stores users, sessions, matches and per-match player rows. `Room` keeps its own ephemeral player-id space and gains only a `userId` per seat, a round history, a start timestamp, and an `onMatchEnd` hook; everything that touches the database lives outside `Room`.

**Tech Stack:** Node 26 (`node:sqlite` built in), Express 4, Socket.IO 4, React 18, Vite 5, Vitest 2, `google-auth-library` (the only new dependency).

**Spec:** `docs/superpowers/specs/2026-08-25-accounts-progression-design.md`

## Global Constraints

- **One new dependency total:** `google-auth-library` in `server`. No other package may be added — no ORM, no migration tool, no test HTTP client (use global `fetch`), no React testing library.
- **Database:** `node:sqlite` (`DatabaseSync`). Path from `DB_PATH`, default `./data/undercover.db`. Tests use `:memory:`.
- **Auth modes:** `AUTH_MODE` is `google` (default) or `dev`. In `google` mode a missing `GOOGLE_CLIENT_ID` must abort boot. `/auth/dev` must 404 outside `dev` mode.
- **The 22 existing files in `server/test/` must keep passing unchanged.** That is the acceptance criterion for `dev` mode. Never edit them.
- **Identity is server-owned in `google` mode:** seat nickname and avatar come from the `users` row; the client payload is ignored. In `dev` mode the payload still wins.
- **localStorage keys:** account session lives under `undercover-auth`. The existing `undercover-session` room cache keeps its current meaning — do not overload it.
- **Every user-visible string** goes through `client/src/i18n/vi.ts` and `en.ts`. Vietnamese is the default language.
- **TypeScript strict.** `npm run build` (client tsc + server typecheck) must pass at every commit.
- **Money/identity paths get tests.** Never weaken a check to make a test pass.

---

### Task 1: Database module and schema

**Files:**
- Create: `server/src/db.ts`
- Create: `server/vitest.config.ts`
- Create: `server/test/db.test.ts`
- Modify: `.gitignore`

**Interfaces:**
- Consumes: nothing.
- Produces: `openDb(path?: string): DatabaseSync` — an open, migrated handle. Every later server task takes this handle as its first argument.

- [ ] **Step 1: Write the failing test**

Create `server/test/db.test.ts`:

```ts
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
```

- [ ] **Step 2: Run the test and watch it fail**

Run: `npm test -w server -- db.test.ts`
Expected: FAIL — `Cannot find module '../src/db'`.

- [ ] **Step 3: Write the implementation**

Create `server/src/db.ts`:

```ts
import { DatabaseSync } from 'node:sqlite'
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

/** Opens (creating if needed) the game database and applies the schema. */
export function openDb(path = process.env.DB_PATH ?? './data/undercover.db'): DatabaseSync {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA foreign_keys = ON')
  db.exec(SCHEMA)
  return db
}
```

Create `server/vitest.config.ts` so every server test runs in dev-auth mode against an in-memory database:

```ts
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    env: { AUTH_MODE: 'dev', DB_PATH: ':memory:' },
  },
})
```

Append to `.gitignore`:

```
data/
```

- [ ] **Step 4: Run the tests and watch them pass**

Run: `npm test -w server -- db.test.ts`
Expected: 3 passed.

- [ ] **Step 5: Check nothing else broke**

Run: `npm test -w server`
Expected: every existing suite still passes.

- [ ] **Step 6: Commit**

```bash
git add server/src/db.ts server/vitest.config.ts server/test/db.test.ts .gitignore
git commit -m "feat(server): sqlite schema for users, sessions and matches"
```

---

### Task 2: User and session storage

**Files:**
- Create: `server/src/store.ts`
- Create: `server/test/store-users.test.ts`

**Interfaces:**
- Consumes: `openDb` from Task 1.
- Produces:
  - `type User = { id: string; googleSub: string | null; email: string | null; displayName: string; avatarIdx: number; coins: number; createdAt: number; lastSeenAt: number; lastDailyAt: number | null }`
  - `upsertGoogleUser(db, p: { sub: string; email?: string; name?: string }, now?: number): User`
  - `createDevUser(db, displayName: string, now?: number): User`
  - `getUser(db, id: string): User | null`
  - `updateProfile(db, id: string, patch: { displayName?: string; avatarIdx?: number }): User | { error: string }`
  - `createSession(db, userId: string, now?: number): string`
  - `resolveSession(db, token: string, now?: number): User | null`
  - `deleteSession(db, token: string): void`
  - `addCoins(db, userId: string, n: number): void`
  - `claimDailyBonus(db, userId: string, now?: number): boolean`
  - `SESSION_MS = 30 * 24 * 60 * 60 * 1000`

- [ ] **Step 1: Write the failing test**

Create `server/test/store-users.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { openDb } from '../src/db'
import {
  SESSION_MS, addCoins, claimDailyBonus, createDevUser, createSession, deleteSession,
  getUser, resolveSession, updateProfile, upsertGoogleUser,
} from '../src/store'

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
    expect(u.avatarIdx).toBeLessThan(12)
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
```

- [ ] **Step 2: Run the test and watch it fail**

Run: `npm test -w server -- store-users.test.ts`
Expected: FAIL — `Cannot find module '../src/store'`.

- [ ] **Step 3: Write the implementation**

Create `server/src/store.ts`:

```ts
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
  const name = (p.name ?? '').trim().slice(0, 20) || 'Player'
  return insertUser(db, { googleSub: p.sub, email: p.email ?? null, displayName: name, now })
}

export function createDevUser(db: DatabaseSync, displayName: string, now = Date.now()): User {
  const name = displayName.trim().slice(0, 20) || 'Player'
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
```

- [ ] **Step 4: Run the tests and watch them pass**

Run: `npm test -w server -- store-users.test.ts`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add server/src/store.ts server/test/store-users.test.ts
git commit -m "feat(server): user, session and coin-balance storage"
```

---

### Task 3: Match storage, stats and leaderboard

**Files:**
- Modify: `server/src/store.ts` (append)
- Create: `server/test/store-matches.test.ts`

**Interfaces:**
- Consumes: `openDb`, `createDevUser` from Tasks 1-2.
- Produces:
  - `type MatchSummary = { players: { userId: string; nickname: string; avatarIdx: number; role: Role; word?: string; survived: boolean }[]; rounds: { round: number; clues: { userId: string; text: string }[]; votes: { voterId: string; target: string }[]; counts: Record<string, number>; eliminatedId: string | null; revealedRole?: Role }[]; mrWhiteGuess?: { userId: string; word: string; correct: boolean } }`
  - `type MatchRecord = { id: string; roomCode: string; startedAt: number; endedAt: number; winner: Winner; rounds: number; settings: RoomSettings; summary: MatchSummary; players: { userId: string; nickname: string; avatarIdx: number; role: Role; word?: string; survived: boolean; won: boolean; coins: number }[] }`
  - `recordMatch(db, rec: MatchRecord): void`
  - `type MatchListRow = { id: string; roomCode: string; endedAt: number; winner: Winner; rounds: number; role: Role; word: string | null; survived: boolean; won: boolean; coins: number }`
  - `getUserMatches(db, userId: string, opts?: { before?: number; limit?: number }): MatchListRow[]`
  - `getMatchSummary(db, matchId: string, viewerId: string): MatchSummary | null`
  - `type RoleStat = { role: Role; played: number; won: number }`
  - `type Stats = { played: number; won: number; coins: number; byRole: RoleStat[]; streak: number; bestStreak: number }`
  - `getUserStats(db, userId: string): Stats`
  - `type LeaderRow = { userId: string; displayName: string; avatarIdx: number; coins: number; wins: number; played: number }`
  - `getLeaderboard(db, sort: 'coins' | 'wins', limit?: number): LeaderRow[]`

- [ ] **Step 1: Write the failing test**

Create `server/test/store-matches.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { openDb } from '../src/db'
import {
  createDevUser, getLeaderboard, getMatchSummary, getUser, getUserMatches, getUserStats,
  recordMatch, type MatchRecord,
} from '../src/store'
import { DEFAULT_SETTINGS } from '../../shared/types'

const mk = (db: any, n: number) => Array.from({ length: n }, (_, i) => createDevUser(db, `P${i}`))

function match(id: string, ids: string[], endedAt: number, winnerIdx: number[]): MatchRecord {
  return {
    id,
    roomCode: 'ABCD',
    startedAt: endedAt - 60_000,
    endedAt,
    winner: 'civilian',
    rounds: 2,
    settings: DEFAULT_SETTINGS,
    summary: {
      players: ids.map((u, i) => ({
        userId: u, nickname: `P${i}`, avatarIdx: i, role: i === 0 ? 'undercover' : 'civilian',
        word: 'phở', survived: i !== 0,
      })),
      rounds: [
        {
          round: 1,
          clues: [{ userId: ids[1], text: 'nóng' }],
          votes: [{ voterId: ids[1], target: ids[0] }],
          counts: { [ids[0]]: 1 },
          eliminatedId: ids[0],
          revealedRole: 'undercover',
        },
      ],
    },
    players: ids.map((u, i) => ({
      userId: u, nickname: `P${i}`, avatarIdx: i, role: i === 0 ? 'undercover' : 'civilian',
      word: 'phở', survived: i !== 0, won: winnerIdx.includes(i), coins: winnerIdx.includes(i) ? 30 : 10,
    })),
  }
}

describe('recordMatch', () => {
  it('writes the match, its players, and pays the listed coins', () => {
    const db = openDb(':memory:')
    const users = mk(db, 4)
    const ids = users.map((u) => u.id)
    recordMatch(db, match('m1', ids, 1_000, [1, 2, 3]))
    expect(db.prepare('SELECT COUNT(*) n FROM matches').get()).toEqual({ n: 1 })
    expect(db.prepare('SELECT COUNT(*) n FROM match_players').get()).toEqual({ n: 4 })
    expect(getUser(db, ids[0])!.coins).toBe(10)
    expect(getUser(db, ids[1])!.coins).toBe(30)
  })

  it('lists the matches newest first and pages with `before`', () => {
    const db = openDb(':memory:')
    const ids = mk(db, 4).map((u) => u.id)
    recordMatch(db, match('m1', ids, 1_000, [1]))
    recordMatch(db, match('m2', ids, 2_000, [1]))
    const rows = getUserMatches(db, ids[0])
    expect(rows.map((r) => r.id)).toEqual(['m2', 'm1'])
    expect(rows[0].role).toBe('undercover')
    expect(rows[0].won).toBe(false)
    expect(getUserMatches(db, ids[0], { before: 2_000 }).map((r) => r.id)).toEqual(['m1'])
  })

  it('shows the summary to a participant and hides it from everyone else', () => {
    const db = openDb(':memory:')
    const ids = mk(db, 4).map((u) => u.id)
    const outsider = createDevUser(db, 'Nosy')
    recordMatch(db, match('m1', ids, 1_000, [1]))
    expect(getMatchSummary(db, 'm1', ids[0])!.rounds[0].eliminatedId).toBe(ids[0])
    expect(getMatchSummary(db, 'm1', outsider.id)).toBeNull()
    expect(getMatchSummary(db, 'nope', ids[0])).toBeNull()
  })
})

describe('stats and leaderboard', () => {
  it('aggregates per-role play and win counts', () => {
    const db = openDb(':memory:')
    const ids = mk(db, 4).map((u) => u.id)
    recordMatch(db, match('m1', ids, 1_000, [1, 2, 3]))
    recordMatch(db, match('m2', ids, 2_000, [1, 2, 3]))
    const s = getUserStats(db, ids[1])
    expect(s.played).toBe(2)
    expect(s.won).toBe(2)
    expect(s.byRole.find((r) => r.role === 'civilian')).toEqual({ role: 'civilian', played: 2, won: 2 })
    expect(s.streak).toBe(2)
    expect(s.bestStreak).toBe(2)
    expect(getUserStats(db, ids[0]).streak).toBe(0)
  })

  it('ranks by coins or by wins', () => {
    const db = openDb(':memory:')
    const ids = mk(db, 4).map((u) => u.id)
    recordMatch(db, match('m1', ids, 1_000, [1]))
    const byCoins = getLeaderboard(db, 'coins')
    expect(byCoins[0].userId).toBe(ids[1])
    expect(byCoins[0].coins).toBe(30)
    expect(getLeaderboard(db, 'wins')[0].wins).toBe(1)
    expect(byCoins).toHaveLength(4)
  })
})
```

- [ ] **Step 2: Run the test and watch it fail**

Run: `npm test -w server -- store-matches.test.ts`
Expected: FAIL — `recordMatch is not a function`.

- [ ] **Step 3: Write the implementation**

Append to `server/src/store.ts` (and extend the existing import from `../../shared/types` to `import { AVATAR_COUNT, type Role, type RoomSettings, type Winner } from '../../shared/types'`):

```ts
export type MatchSummary = {
  players: {
    userId: string; nickname: string; avatarIdx: number
    role: Role; word?: string; survived: boolean
  }[]
  rounds: {
    round: number
    clues: { userId: string; text: string }[]
    votes: { voterId: string; target: string }[]
    counts: Record<string, number>
    eliminatedId: string | null
    revealedRole?: Role
  }[]
  mrWhiteGuess?: { userId: string; word: string; correct: boolean }
}

export type MatchRecord = {
  id: string
  roomCode: string
  startedAt: number
  endedAt: number
  winner: Winner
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
      `INSERT INTO matches (id, room_code, started_at, ended_at, winner, rounds, settings_json, summary_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(rec.id, rec.roomCode, rec.startedAt, rec.endedAt, rec.winner, rec.rounds,
      JSON.stringify(rec.settings), JSON.stringify(rec.summary))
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

export type MatchListRow = {
  id: string; roomCode: string; endedAt: number; winner: Winner; rounds: number
  role: Role; word: string | null; survived: boolean; won: boolean; coins: number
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

/** Replay summaries are private to the people who were in the match. */
export function getMatchSummary(db: DatabaseSync, matchId: string, viewerId: string): MatchSummary | null {
  const seat = db.prepare('SELECT 1 FROM match_players WHERE match_id = ? AND user_id = ?')
    .get(matchId, viewerId)
  if (!seat) return null
  const row = db.prepare('SELECT summary_json FROM matches WHERE id = ?')
    .get(matchId) as { summary_json: string } | undefined
  return row ? (JSON.parse(row.summary_json) as MatchSummary) : null
}

export type RoleStat = { role: Role; played: number; won: number }
export type Stats = {
  played: number; won: number; coins: number
  byRole: RoleStat[]; streak: number; bestStreak: number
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

export type LeaderRow = {
  userId: string; displayName: string; avatarIdx: number
  coins: number; wins: number; played: number
}

export function getLeaderboard(db: DatabaseSync, sort: 'coins' | 'wins', limit = 50): LeaderRow[] {
  const order = sort === 'wins' ? 'wins DESC, u.coins DESC' : 'u.coins DESC, wins DESC'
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
```

- [ ] **Step 4: Run the tests and watch them pass**

Run: `npm test -w server -- store-matches.test.ts`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add server/src/store.ts server/test/store-matches.test.ts
git commit -m "feat(server): match records, per-role stats and leaderboard queries"
```

---

### Task 4: Coin award table

**Files:**
- Create: `server/src/coins.ts`
- Create: `server/test/coins.test.ts`

**Interfaces:**
- Consumes: nothing (pure module).
- Produces:
  - `COIN_TABLE` — the exported constant holding every number in the spec's award table.
  - `type CoinRound = { votes: { voterId: string; target: string }[]; eliminatedId: string | null; revealedRole?: Role }`
  - `type CoinInput = { winner: Winner; players: { userId: string; role: Role; survived: boolean }[]; rounds: CoinRound[]; dailyBonusFor?: string[] }`
  - `awardCoins(input: CoinInput): Record<string, number>` — every player id appears in the result, keyed by `userId`.

- [ ] **Step 1: Write the failing test**

Create `server/test/coins.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { COIN_TABLE, awardCoins, type CoinInput } from '../src/coins'

const base = (over: Partial<CoinInput> = {}): CoinInput => ({
  winner: 'civilian',
  players: [
    { userId: 'u1', role: 'undercover', survived: false },
    { userId: 'c1', role: 'civilian', survived: true },
    { userId: 'c2', role: 'civilian', survived: true },
    { userId: 'c3', role: 'civilian', survived: true },
  ],
  rounds: [],
  ...over,
})

describe('awardCoins', () => {
  it('pays everyone for finishing and the winners on top', () => {
    const got = awardCoins(base())
    expect(got.u1).toBe(COIN_TABLE.finish)
    expect(got.c1).toBe(COIN_TABLE.finish + COIN_TABLE.win)
  })

  it('pays a civilian for each vote that removed a bad player, up to the cap', () => {
    const rounds = Array.from({ length: 4 }, () => ({
      votes: [{ voterId: 'c1', target: 'u1' }, { voterId: 'c2', target: 'skip' }],
      eliminatedId: 'u1',
      revealedRole: 'undercover' as const,
    }))
    const got = awardCoins(base({ rounds }))
    expect(got.c1).toBe(COIN_TABLE.finish + COIN_TABLE.win + COIN_TABLE.civilianVoteCap)
    expect(got.c2).toBe(COIN_TABLE.finish + COIN_TABLE.win)
  })

  it('pays nothing extra for voting out a fellow civilian', () => {
    const got = awardCoins(base({
      rounds: [{
        votes: [{ voterId: 'c1', target: 'c3' }],
        eliminatedId: 'c3',
        revealedRole: 'civilian',
      }],
    }))
    expect(got.c1).toBe(COIN_TABLE.finish + COIN_TABLE.win)
  })

  it('pays the undercover extra for winning and for surviving', () => {
    const got = awardCoins(base({
      winner: 'undercover',
      players: [
        { userId: 'u1', role: 'undercover', survived: true },
        { userId: 'c1', role: 'civilian', survived: false },
        { userId: 'c2', role: 'civilian', survived: true },
        { userId: 'c3', role: 'civilian', survived: false },
      ],
    }))
    expect(got.u1).toBe(
      COIN_TABLE.finish + COIN_TABLE.win + COIN_TABLE.undercoverWin + COIN_TABLE.undercoverSurvive,
    )
    expect(got.c1).toBe(COIN_TABLE.finish)
  })

  it('pays Mr. White for guessing the word, and for reaching the endgame alive', () => {
    const got = awardCoins({
      winner: 'mrwhite',
      players: [
        { userId: 'w1', role: 'mrwhite', survived: true },
        { userId: 'c1', role: 'civilian', survived: true },
        { userId: 'c2', role: 'civilian', survived: true },
        { userId: 'c3', role: 'civilian', survived: false },
      ],
      rounds: [],
    })
    expect(got.w1).toBe(
      COIN_TABLE.finish + COIN_TABLE.win + COIN_TABLE.mrWhiteWin + COIN_TABLE.mrWhiteEndgame,
    )
  })

  it('adds the daily bonus only for the listed players', () => {
    const got = awardCoins(base({ dailyBonusFor: ['c1'] }))
    expect(got.c1).toBe(COIN_TABLE.finish + COIN_TABLE.win + COIN_TABLE.daily)
    expect(got.c2).toBe(COIN_TABLE.finish + COIN_TABLE.win)
  })
})
```

- [ ] **Step 2: Run the test and watch it fail**

Run: `npm test -w server -- coins.test.ts`
Expected: FAIL — `Cannot find module '../src/coins'`.

- [ ] **Step 3: Write the implementation**

Create `server/src/coins.ts`:

```ts
import type { Role, Winner } from '../../shared/types'

/** Every number the economy is balanced with. Tuning happens here and nowhere else. */
export const COIN_TABLE = {
  finish: 10,
  win: 20,
  civilianCorrectVote: 5,
  civilianVoteCap: 15,
  undercoverWin: 10,
  undercoverSurvive: 5,
  mrWhiteWin: 25,
  mrWhiteEndgame: 5,
  daily: 25,
} as const

export type CoinRound = {
  votes: { voterId: string; target: string }[]
  eliminatedId: string | null
  revealedRole?: Role
}

export type CoinInput = {
  winner: Winner
  players: { userId: string; role: Role; survived: boolean }[]
  rounds: CoinRound[]
  /** users who have not been paid a daily bonus yet today */
  dailyBonusFor?: string[]
}

const isWinner = (winner: Winner, role: Role): boolean =>
  winner === 'civilian' ? role === 'civilian'
  : winner === 'undercover' ? role === 'undercover' || role === 'mrwhite'
  : role === 'mrwhite'

export function awardCoins(input: CoinInput): Record<string, number> {
  const daily = new Set(input.dailyBonusFor ?? [])
  const aliveAtEnd = input.players.filter((p) => p.survived).length
  const out: Record<string, number> = {}

  for (const p of input.players) {
    let n = COIN_TABLE.finish
    const won = isWinner(input.winner, p.role)
    if (won) n += COIN_TABLE.win

    if (p.role === 'civilian') {
      let bonus = 0
      for (const r of input.rounds) {
        const badWentOut = r.eliminatedId !== null
          && (r.revealedRole === 'undercover' || r.revealedRole === 'mrwhite')
        if (!badWentOut) continue
        if (r.votes.some((v) => v.voterId === p.userId && v.target === r.eliminatedId)) {
          bonus += COIN_TABLE.civilianCorrectVote
        }
      }
      n += Math.min(COIN_TABLE.civilianVoteCap, bonus)
    }

    if (p.role === 'undercover') {
      if (won) n += COIN_TABLE.undercoverWin
      if (p.survived) n += COIN_TABLE.undercoverSurvive
    }

    if (p.role === 'mrwhite') {
      if (input.winner === 'mrwhite') n += COIN_TABLE.mrWhiteWin
      if (p.survived && aliveAtEnd <= 3) n += COIN_TABLE.mrWhiteEndgame
    }

    if (daily.has(p.userId)) n += COIN_TABLE.daily
    out[p.userId] = n
  }
  return out
}
```

- [ ] **Step 4: Run the tests and watch them pass**

Run: `npm test -w server -- coins.test.ts`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add server/src/coins.ts server/test/coins.test.ts
git commit -m "feat(server): performance-based coin award table"
```

---

### Task 5: Room learns who is playing

**Files:**
- Modify: `server/src/room.ts` (`ServerPlayer`, constructor, `addPlayer`, `start`, `endVoting`, `guess`, `gameOver`)
- Create: `server/test/room-match-end.test.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces (exported from `server/src/room.ts`):
  - `type RoundRecord = { round: number; clues: { playerId: string; text: string }[]; votes: VoteRecord[]; counts: Record<string, number>; eliminatedId: string | null; revealedRole?: Role }`
  - `type MatchEndRecord = { code: string; startedAt: number; endedAt: number; winner: Winner; rounds: number; startedSeats: number; settings: RoomSettings; players: { playerId: string; userId: string | null; nickname: string; avatarIdx: number; role: Role; word?: string; survived: boolean }[]; history: RoundRecord[]; mrWhiteGuess?: { playerId: string; word: string; correct: boolean } }`
  - `type MatchEndFn = (rec: MatchEndRecord) => void`
  - `new Room(code, send, onMatchEnd?: MatchEndFn)`
  - `addPlayer(nickname: string, avatarIdx: number, userId?: string)` — third argument is optional so no existing test changes.

- [ ] **Step 1: Write the failing test**

Create `server/test/room-match-end.test.ts`:

```ts
import { describe, it, expect, vi } from 'vitest'
import { Room, type MatchEndRecord } from '../src/room'
import { DEFAULT_SETTINGS } from '../../shared/types'

/** Drives a room to game over by having civilians vote the undercover out. */
function playToEnd(onEnd: (r: MatchEndRecord) => void) {
  vi.useFakeTimers()
  const room = new Room('ABCD', () => {}, onEnd)
  const ids = ['A', 'B', 'C', 'D'].map((n, i) => {
    const r = room.addPlayer(n, i, `user-${n}`)
    if ('error' in r) throw new Error(r.error)
    return r.id
  })
  room.updateSettings(ids[0], { undercovers: 1, mrWhites: 0 })
  for (const id of ids) room.setReady(id, true)
  expect(room.start(ids[0])).toBeNull()
  vi.runOnlyPendingTimers() // reveal -> describing
  // describing is turn-based: only the player whose turn it is may submit
  while (room.phase === 'describing') {
    room.submitDescription(room.turnOrder[room.turnIndex], 'clue')
  }
  vi.runOnlyPendingTimers() // discussion -> voting
  const bad = ids.find((id) => room.players.get(id)!.role === 'undercover')!
  for (const id of ids) room.castVote(id, bad)
  vi.runOnlyPendingTimers() // voting -> result
  vi.runOnlyPendingTimers() // result -> game over
  vi.useRealTimers()
  return { room, ids, bad }
}

describe('match end hook', () => {
  it('reports the seats, the roles and who survived', () => {
    const seen: MatchEndRecord[] = []
    const { bad } = playToEnd((r) => seen.push(r))
    expect(seen).toHaveLength(1)
    const rec = seen[0]
    expect(rec.code).toBe('ABCD')
    expect(rec.winner).toBe('civilian')
    expect(rec.startedSeats).toBe(4)
    expect(rec.players).toHaveLength(4)
    expect(rec.players.every((p) => p.userId?.startsWith('user-'))).toBe(true)
    expect(rec.players.find((p) => p.playerId === bad)!.survived).toBe(false)
    expect(rec.startedAt).toBeLessThanOrEqual(rec.endedAt)
    expect(rec.settings.undercovers).toBe(DEFAULT_SETTINGS.undercovers)
  })

  it('keeps a per-round history of clues and votes', () => {
    const seen: MatchEndRecord[] = []
    const { bad } = playToEnd((r) => seen.push(r))
    const round = seen[0].history[0]
    expect(round.round).toBe(1)
    expect(round.clues).toHaveLength(4)
    expect(round.votes).toHaveLength(4)
    expect(round.eliminatedId).toBe(bad)
    expect(round.revealedRole).toBe('undercover')
  })

  it('does not fire the hook when no callback was given', () => {
    expect(() => playToEnd(() => {})).not.toThrow()
    const room = new Room('EFGH', () => {})
    expect(room.players.size).toBe(0)
  })
})
```

- [ ] **Step 2: Run the test and watch it fail**

Run: `npm test -w server -- room-match-end.test.ts`
Expected: FAIL — `MatchEndRecord` is not exported and `addPlayer` takes two arguments.

- [ ] **Step 3: Write the implementation**

In `server/src/room.ts`:

1. Add `userId?: string` to `ServerPlayer`.
2. Export the two record types and the callback type near `SendFn`:

```ts
export type RoundRecord = {
  round: number
  clues: { playerId: string; text: string }[]
  votes: VoteRecord[]
  counts: Record<string, number>
  eliminatedId: string | null
  revealedRole?: Role
}

export type MatchEndRecord = {
  code: string
  startedAt: number
  endedAt: number
  winner: Winner
  rounds: number
  /** seats present when the match started — the anti-farm gate reads this */
  startedSeats: number
  settings: RoomSettings
  players: {
    playerId: string; userId: string | null; nickname: string; avatarIdx: number
    role: Role; word?: string; survived: boolean
  }[]
  history: RoundRecord[]
  mrWhiteGuess?: { playerId: string; word: string; correct: boolean }
}

export type MatchEndFn = (rec: MatchEndRecord) => void
```

(`VoteRecord` joins the existing `import type { ... }` list from `../../shared/types`.)

3. Constructor and new fields:

```ts
  startedAt = 0
  startedSeats = 0
  roundHistory: RoundRecord[] = []
  protected mrWhiteGuess?: { playerId: string; word: string; correct: boolean }

  constructor(
    public code: string,
    protected send: SendFn,
    protected onMatchEnd?: MatchEndFn,
  ) {}
```

4. `addPlayer(nickname: string, avatarIdx: number, userId?: string)` — put `userId` on the created `ServerPlayer` literal (`userId`).

5. In `start()`, next to `this.round = 1`:

```ts
    this.startedAt = Date.now()
    this.startedSeats = players.length
    this.roundHistory = []
    this.mrWhiteGuess = undefined
```

6. In `endVoting()`, after `this.lastResult = {...}`:

```ts
    this.roundHistory.push({
      round: this.round,
      clues: this.clueLog
        .filter((c) => c.round === this.round)
        .map((c) => ({ playerId: c.playerId, text: c.text })),
      votes,
      counts,
      eliminatedId,
      revealedRole: this.lastResult.revealedRole,
    })
```

7. In `guess()`, record the attempt before branching:

```ts
    const correct = normalizeGuess(word) === normalizeGuess(this.wordPair![0])
    this.mrWhiteGuess = { playerId: p.id, word, correct }
    if (correct) {
      this.gameOver('mrwhite')
    } else {
      this.afterElimination()
    }
    return null
```

8. At the end of `gameOver()`, after `this.setPhase('game_over', null)`:

```ts
    this.onMatchEnd?.({
      code: this.code,
      startedAt: this.startedAt,
      endedAt: Date.now(),
      winner,
      rounds: this.round,
      startedSeats: this.startedSeats,
      settings: { ...this.settings },
      players: [...this.players.values()]
        .sort((a, b) => a.joinOrder - b.joinOrder)
        .map((p) => ({
          playerId: p.id,
          userId: p.userId ?? null,
          nickname: p.nickname,
          avatarIdx: p.avatarIdx,
          role: p.role!,
          word: p.word,
          survived: p.alive,
        })),
      history: this.roundHistory,
      mrWhiteGuess: this.mrWhiteGuess,
    })
```

- [ ] **Step 4: Run the new test and the whole server suite**

Run: `npm test -w server`
Expected: the new file passes and all 22 existing files still pass, untouched.

- [ ] **Step 5: Commit**

```bash
git add server/src/room.ts server/test/room-match-end.test.ts
git commit -m "feat(server): room reports a finished match through an onMatchEnd hook"
```

---

### Task 6: Turning a finished room into a match record

**Files:**
- Create: `server/src/match.ts`
- Create: `server/test/match-build.test.ts`

**Interfaces:**
- Consumes: `MatchEndRecord` (Task 5), `MatchRecord`/`MatchSummary` (Task 3), `awardCoins` (Task 4).
- Produces:
  - `isRecordable(end: MatchEndRecord): boolean` — the whole anti-farm gate: at least `MIN_PLAYERS` starting seats and every seat has a `userId`.
  - `buildMatchRecord(end: MatchEndRecord, awards: Record<string, number>, id: string): MatchRecord` — maps room player ids to user ids everywhere, including inside vote targets and tallies.

- [ ] **Step 1: Write the failing test**

Create `server/test/match-build.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { buildMatchRecord, isRecordable } from '../src/match'
import { DEFAULT_SETTINGS, type Winner } from '../../shared/types'
import type { MatchEndRecord } from '../src/room'

const end = (over: Partial<MatchEndRecord> = {}): MatchEndRecord => ({
  code: 'ABCD',
  startedAt: 1_000,
  endedAt: 2_000,
  winner: 'civilian' as Winner,
  rounds: 1,
  startedSeats: 4,
  settings: DEFAULT_SETTINGS,
  players: [
    { playerId: 'p1', userId: 'u1', nickname: 'A', avatarIdx: 0, role: 'undercover', word: 'bún', survived: false },
    { playerId: 'p2', userId: 'u2', nickname: 'B', avatarIdx: 1, role: 'civilian', word: 'phở', survived: true },
    { playerId: 'p3', userId: 'u3', nickname: 'C', avatarIdx: 2, role: 'civilian', word: 'phở', survived: true },
    { playerId: 'p4', userId: 'u4', nickname: 'D', avatarIdx: 3, role: 'civilian', word: 'phở', survived: true },
  ],
  history: [{
    round: 1,
    clues: [{ playerId: 'p2', text: 'nóng' }],
    votes: [{ voterId: 'p2', target: 'p1' }, { voterId: 'p3', target: 'skip' }],
    counts: { p1: 1, skip: 1 },
    eliminatedId: 'p1',
    revealedRole: 'undercover',
  }],
  ...over,
})

describe('isRecordable', () => {
  it('accepts a normal four-player match', () => {
    expect(isRecordable(end())).toBe(true)
  })

  it('rejects a match that started below the minimum seat count', () => {
    expect(isRecordable(end({ startedSeats: 3 }))).toBe(false)
  })

  it('rejects a match where a seat has no account', () => {
    const e = end()
    e.players[0].userId = null
    expect(isRecordable(e)).toBe(false)
  })
})

describe('buildMatchRecord', () => {
  it('rewrites every player id into a user id', () => {
    const rec = buildMatchRecord(end(), { u1: 10, u2: 30, u3: 30, u4: 30 }, 'm1')
    expect(rec.id).toBe('m1')
    expect(rec.summary.players.map((p) => p.userId)).toEqual(['u1', 'u2', 'u3', 'u4'])
    const round = rec.summary.rounds[0]
    expect(round.clues[0].userId).toBe('u2')
    expect(round.votes).toEqual([{ voterId: 'u2', target: 'u1' }, { voterId: 'u3', target: 'skip' }])
    expect(round.counts).toEqual({ u1: 1, skip: 1 })
    expect(round.eliminatedId).toBe('u1')
  })

  it('marks the winning side and carries the awarded coins', () => {
    const rec = buildMatchRecord(end(), { u1: 10, u2: 30, u3: 30, u4: 30 }, 'm1')
    expect(rec.players.find((p) => p.userId === 'u1')).toMatchObject({ won: false, coins: 10, survived: false })
    expect(rec.players.find((p) => p.userId === 'u2')).toMatchObject({ won: true, coins: 30, role: 'civilian' })
  })

  it('counts an undercover win for Mr. White too', () => {
    const rec = buildMatchRecord(end({ winner: 'undercover' }), {}, 'm1')
    expect(rec.players.find((p) => p.userId === 'u1')!.won).toBe(true)
    expect(rec.players.find((p) => p.userId === 'u2')!.won).toBe(false)
  })

  it('maps the Mr. White guess', () => {
    const rec = buildMatchRecord(
      end({ mrWhiteGuess: { playerId: 'p1', word: 'phở', correct: true } }), {}, 'm1',
    )
    expect(rec.summary.mrWhiteGuess).toEqual({ userId: 'u1', word: 'phở', correct: true })
  })
})
```

- [ ] **Step 2: Run the test and watch it fail**

Run: `npm test -w server -- match-build.test.ts`
Expected: FAIL — `Cannot find module '../src/match'`.

- [ ] **Step 3: Write the implementation**

Create `server/src/match.ts`:

```ts
import { MIN_PLAYERS, type Role, type Winner } from '../../shared/types'
import type { MatchEndRecord } from './room'
import type { MatchRecord, MatchSummary } from './store'

/** A match counts only when four real accounts played it to the end. */
export function isRecordable(end: MatchEndRecord): boolean {
  return end.startedSeats >= MIN_PLAYERS && end.players.every((p) => !!p.userId)
}

const won = (winner: Winner, role: Role): boolean =>
  winner === 'civilian' ? role === 'civilian'
  : winner === 'undercover' ? role === 'undercover' || role === 'mrwhite'
  : role === 'mrwhite'

export function buildMatchRecord(
  end: MatchEndRecord,
  awards: Record<string, number>,
  id: string,
): MatchRecord {
  const uid = new Map(end.players.map((p) => [p.playerId, p.userId!]))
  /** vote targets are a player id or the literal 'skip' */
  const target = (t: string): string => uid.get(t) ?? t

  const summary: MatchSummary = {
    players: end.players.map((p) => ({
      userId: p.userId!, nickname: p.nickname, avatarIdx: p.avatarIdx,
      role: p.role, word: p.word, survived: p.survived,
    })),
    rounds: end.history.map((r) => ({
      round: r.round,
      clues: r.clues.map((c) => ({ userId: uid.get(c.playerId)!, text: c.text })),
      votes: r.votes.map((v) => ({ voterId: uid.get(v.voterId)!, target: target(v.target) })),
      counts: Object.fromEntries(Object.entries(r.counts).map(([k, n]) => [target(k), n])),
      eliminatedId: r.eliminatedId ? uid.get(r.eliminatedId)! : null,
      revealedRole: r.revealedRole,
    })),
    mrWhiteGuess: end.mrWhiteGuess
      ? {
          userId: uid.get(end.mrWhiteGuess.playerId)!,
          word: end.mrWhiteGuess.word,
          correct: end.mrWhiteGuess.correct,
        }
      : undefined,
  }

  return {
    id,
    roomCode: end.code,
    startedAt: end.startedAt,
    endedAt: end.endedAt,
    winner: end.winner,
    rounds: end.rounds,
    settings: end.settings,
    summary,
    players: end.players.map((p) => ({
      userId: p.userId!, nickname: p.nickname, avatarIdx: p.avatarIdx,
      role: p.role, word: p.word, survived: p.survived,
      won: won(end.winner, p.role), coins: awards[p.userId!] ?? 0,
    })),
  }
}
```

- [ ] **Step 4: Run the tests and watch them pass**

Run: `npm test -w server -- match-build.test.ts`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add server/src/match.ts server/test/match-build.test.ts
git commit -m "feat(server): build a storable match record from a finished room"
```

---

### Task 7: Authentication module

**Files:**
- Modify: `server/package.json` (add `google-auth-library`)
- Create: `server/src/auth.ts`
- Create: `server/test/auth.test.ts`

**Interfaces:**
- Consumes: `store` (Task 2).
- Produces:
  - `authMode(): 'google' | 'dev'` — reads `AUTH_MODE`, defaults to `google`.
  - `assertAuthConfig(): void` — throws when `google` mode has no `GOOGLE_CLIENT_ID`. Called once at boot.
  - `verifyGoogleIdToken(idToken: string): Promise<{ sub: string; email?: string; name?: string }>` — throws `Error('BAD_TOKEN')` on anything invalid.
  - `loginWithGoogle(db, idToken: string): Promise<{ token: string; user: User }>`
  - `loginDev(db, displayName: string): { token: string; user: User }`
  - `bearer(req): string` — pulls the token out of an `Authorization: Bearer …` header.

- [ ] **Step 1: Install the dependency**

Run: `npm install google-auth-library -w server`

- [ ] **Step 2: Write the failing test**

Create `server/test/auth.test.ts`:

```ts
import { describe, it, expect, afterEach } from 'vitest'
import { openDb } from '../src/db'
import { resolveSession } from '../src/store'
import { assertAuthConfig, authMode, bearer, loginDev } from '../src/auth'

// authMode() and assertAuthConfig() read process.env on every call, so the
// mode can be flipped in-place — no module reloading needed.
const saved = { ...process.env }
afterEach(() => {
  process.env = { ...saved }
})

describe('auth mode', () => {
  it('defaults to google when AUTH_MODE is unset', () => {
    delete process.env.AUTH_MODE
    expect(authMode()).toBe('google')
  })

  it('refuses to run in google mode without a client id', () => {
    process.env.AUTH_MODE = 'google'
    delete process.env.GOOGLE_CLIENT_ID
    expect(() => assertAuthConfig()).toThrow(/GOOGLE_CLIENT_ID/)
  })

  it('accepts google mode once a client id is present', () => {
    process.env.AUTH_MODE = 'google'
    process.env.GOOGLE_CLIENT_ID = 'client-123'
    expect(() => assertAuthConfig()).not.toThrow()
  })

  it('needs no client id in dev mode', () => {
    process.env.AUTH_MODE = 'dev'
    delete process.env.GOOGLE_CLIENT_ID
    expect(() => assertAuthConfig()).not.toThrow()
  })
})

describe('loginDev', () => {
  it('mints a session that resolves back to the new user', () => {
    const db = openDb(':memory:')
    const { token, user } = loginDev(db, 'Tuấn')
    expect(user.displayName).toBe('Tuấn')
    expect(resolveSession(db, token)!.id).toBe(user.id)
  })
})

describe('bearer', () => {
  it('extracts the token and ignores anything else', () => {
    expect(bearer({ headers: { authorization: 'Bearer abc' } } as any)).toBe('abc')
    expect(bearer({ headers: { authorization: 'Basic abc' } } as any)).toBe('')
    expect(bearer({ headers: {} } as any)).toBe('')
  })
})
```

- [ ] **Step 3: Run the test and watch it fail**

Run: `npm test -w server -- auth.test.ts`
Expected: FAIL — `Cannot find module '../src/auth'`.

- [ ] **Step 4: Write the implementation**

Create `server/src/auth.ts`:

```ts
import { OAuth2Client } from 'google-auth-library'
import type { DatabaseSync } from 'node:sqlite'
import { createSession, createDevUser, upsertGoogleUser, type User } from './store'

export type AuthMode = 'google' | 'dev'

export const authMode = (): AuthMode => (process.env.AUTH_MODE === 'dev' ? 'dev' : 'google')

/** Boot guard: a production-mode server with no client id must not start. */
export function assertAuthConfig(): void {
  if (authMode() === 'google' && !process.env.GOOGLE_CLIENT_ID) {
    throw new Error(
      'GOOGLE_CLIENT_ID is required when AUTH_MODE=google. ' +
        'Create an OAuth client at https://console.cloud.google.com/apis/credentials, ' +
        'authorize this origin, then set GOOGLE_CLIENT_ID — or run with AUTH_MODE=dev locally.',
    )
  }
}

let client: OAuth2Client | null = null
const oauth = (): OAuth2Client => (client ??= new OAuth2Client(process.env.GOOGLE_CLIENT_ID))

export async function verifyGoogleIdToken(
  idToken: string,
): Promise<{ sub: string; email?: string; name?: string }> {
  try {
    const ticket = await oauth().verifyIdToken({
      idToken,
      audience: process.env.GOOGLE_CLIENT_ID!,
    })
    const p = ticket.getPayload()
    if (!p?.sub) throw new Error('BAD_TOKEN')
    return { sub: p.sub, email: p.email, name: p.name }
  } catch {
    throw new Error('BAD_TOKEN')
  }
}

export async function loginWithGoogle(
  db: DatabaseSync,
  idToken: string,
): Promise<{ token: string; user: User }> {
  const profile = await verifyGoogleIdToken(idToken)
  const user = upsertGoogleUser(db, profile)
  return { token: createSession(db, user.id), user }
}

export function loginDev(db: DatabaseSync, displayName: string): { token: string; user: User } {
  const user = createDevUser(db, displayName)
  return { token: createSession(db, user.id), user }
}

export function bearer(req: { headers: Record<string, unknown> }): string {
  const h = req.headers['authorization']
  return typeof h === 'string' && h.startsWith('Bearer ') ? h.slice(7) : ''
}
```

- [ ] **Step 5: Run the tests and watch them pass**

Run: `npm test -w server -- auth.test.ts`
Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add server/package.json package-lock.json server/src/auth.ts server/test/auth.test.ts
git commit -m "feat(server): google id-token verification and session login"
```

---

### Task 8: HTTP API

**Files:**
- Create: `server/src/routes.ts`
- Modify: `server/src/index.ts` (open the db, mount the routes, boot guard)
- Create: `server/test/api.test.ts`

**Interfaces:**
- Consumes: everything from Tasks 1-3 and 7.
- Produces:
  - `mountRoutes(app: Express, db: DatabaseSync): void` — mounts every route in the spec's table.
  - `createApp()` gains a `db` field on its return value: `{ app, http, io, rooms, db }`.

- [ ] **Step 1: Write the failing test**

Create `server/test/api.test.ts`:

```ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import type { AddressInfo } from 'node:net'
import { createApp } from '../src/index'

const { http } = createApp()
let base = ''
beforeAll(async () => {
  await new Promise<void>((r) => http.listen(0, r))
  base = `http://localhost:${(http.address() as AddressInfo).port}`
})
afterAll(() => http.close())

const post = (path: string, body: unknown, token?: string) =>
  fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  })

const get = (path: string, token?: string) =>
  fetch(base + path, { headers: token ? { authorization: `Bearer ${token}` } : {} })

const login = async (name: string) => {
  const r = await post('/auth/dev', { displayName: name })
  return (await r.json()) as { token: string; user: { id: string; displayName: string } }
}

describe('auth routes', () => {
  it('mints a dev session', async () => {
    const { token, user } = await login('Tuấn')
    expect(token).toHaveLength(64)
    expect(user.displayName).toBe('Tuấn')
  })

  it('returns the profile behind the bearer token', async () => {
    const { token, user } = await login('Bảo')
    const me = await (await get('/api/me', token)).json()
    expect(me.id).toBe(user.id)
    expect(me.coins).toBe(0)
  })

  it('rejects an unauthenticated or bogus request', async () => {
    expect((await get('/api/me')).status).toBe(401)
    expect((await get('/api/me', 'garbage')).status).toBe(401)
  })

  it('edits the profile and validates the input', async () => {
    const { token } = await login('Cũ')
    const ok = await fetch(base + '/api/me', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ displayName: 'Tên Mới', avatarIdx: 5 }),
    })
    expect((await ok.json()).displayName).toBe('Tên Mới')
    const bad = await fetch(base + '/api/me', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ displayName: 'x' }),
    })
    expect(bad.status).toBe(400)
    expect((await bad.json()).error).toBe('NAME_LENGTH')
  })

  it('logs out so the token stops working', async () => {
    const { token } = await login('Đi')
    expect((await post('/auth/logout', {}, token)).status).toBe(200)
    expect((await get('/api/me', token)).status).toBe(401)
  })
})

describe('data routes', () => {
  it('serves empty stats, history and a leaderboard for a new user', async () => {
    const { token, user } = await login('Mới')
    const stats = await (await get('/api/me/stats', token)).json()
    expect(stats).toMatchObject({ played: 0, won: 0, coins: 0, streak: 0 })
    expect(stats.byRole).toHaveLength(3)
    expect(await (await get('/api/me/matches', token)).json()).toEqual([])
    const board = await (await get('/api/leaderboard')).json()
    expect(board.some((r: any) => r.userId === user.id)).toBe(true)
  })

  it('hides a match summary from a non-participant', async () => {
    const { token } = await login('Ngoài')
    expect((await get('/api/matches/does-not-exist', token)).status).toBe(404)
  })
})
```

- [ ] **Step 2: Run the test and watch it fail**

Run: `npm test -w server -- api.test.ts`
Expected: FAIL — every route 404s (Express falls through to the SPA handler).

- [ ] **Step 3: Write the implementation**

Create `server/src/routes.ts`:

```ts
import type { Express, NextFunction, Request, Response } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { authMode, bearer, loginDev, loginWithGoogle } from './auth'
import {
  deleteSession, getLeaderboard, getMatchSummary, getUserMatches, getUserStats,
  resolveSession, updateProfile, type User,
} from './store'

type AuthedRequest = Request & { user?: User }

const publicUser = (u: User) => ({
  id: u.id, displayName: u.displayName, avatarIdx: u.avatarIdx, coins: u.coins,
})

export function mountRoutes(app: Express, db: DatabaseSync): void {
  const requireUser = (req: AuthedRequest, res: Response, next: NextFunction) => {
    const user = resolveSession(db, bearer(req))
    if (!user) return res.status(401).json({ error: 'NOT_AUTHED' })
    req.user = user
    next()
  }

  app.post('/auth/google', async (req, res) => {
    if (authMode() !== 'google') return res.status(404).json({ error: 'NOT_FOUND' })
    const idToken = String(req.body?.idToken ?? '')
    try {
      const { token, user } = await loginWithGoogle(db, idToken)
      res.json({ token, user: publicUser(user) })
    } catch {
      res.status(401).json({ error: 'BAD_TOKEN' })
    }
  })

  app.post('/auth/dev', (req, res) => {
    if (authMode() !== 'dev') return res.status(404).json({ error: 'NOT_FOUND' })
    const name = String(req.body?.displayName ?? '').trim() || 'Player'
    const { token, user } = loginDev(db, name.slice(0, 20))
    res.json({ token, user: publicUser(user) })
  })

  app.post('/auth/logout', (req, res) => {
    deleteSession(db, bearer(req))
    res.json({ ok: true })
  })

  app.get('/api/me', requireUser, (req: AuthedRequest, res) => res.json(publicUser(req.user!)))

  app.patch('/api/me', requireUser, (req: AuthedRequest, res) => {
    const patch: { displayName?: string; avatarIdx?: number } = {}
    if (req.body?.displayName !== undefined) patch.displayName = String(req.body.displayName)
    if (req.body?.avatarIdx !== undefined) patch.avatarIdx = Number(req.body.avatarIdx)
    const out = updateProfile(db, req.user!.id, patch)
    if ('error' in out) return res.status(400).json({ error: out.error })
    res.json(publicUser(out))
  })

  app.get('/api/me/stats', requireUser, (req: AuthedRequest, res) =>
    res.json(getUserStats(db, req.user!.id)))

  app.get('/api/me/matches', requireUser, (req: AuthedRequest, res) => {
    const before = Number(req.query.before)
    const limit = Number(req.query.limit)
    res.json(getUserMatches(db, req.user!.id, {
      before: Number.isFinite(before) ? before : undefined,
      limit: Number.isFinite(limit) ? limit : undefined,
    }))
  })

  app.get('/api/matches/:id', requireUser, (req: AuthedRequest, res) => {
    const summary = getMatchSummary(db, String(req.params.id), req.user!.id)
    if (!summary) return res.status(404).json({ error: 'NOT_FOUND' })
    res.json(summary)
  })

  app.get('/api/leaderboard', (req, res) =>
    res.json(getLeaderboard(db, req.query.sort === 'wins' ? 'wins' : 'coins')))
}
```

In `server/src/index.ts`:

1. Add the imports:

```ts
import { openDb } from './db'
import { mountRoutes } from './routes'
import { assertAuthConfig } from './auth'
```

2. Inside `createApp()`, **before** the static-file middleware and the `app.get('*')` SPA fallback (order matters — the fallback swallows anything mounted after it):

```ts
  const db = openDb()
  app.use(express.json({ limit: '16kb' }))
  mountRoutes(app, db)
```

3. Return `db` alongside the rest: `return { app, http, io, rooms, db }`.

4. In the `isMain` block, guard the boot:

```ts
if (isMain) {
  assertAuthConfig()
  const { http } = createApp()
  ...
}
```

- [ ] **Step 4: Run the tests and watch them pass**

Run: `npm test -w server -- api.test.ts`
Expected: all pass.

- [ ] **Step 5: Check the whole suite and the typecheck**

Run: `npm test -w server && npm run typecheck -w server`
Expected: green.

- [ ] **Step 6: Commit**

```bash
git add server/src/routes.ts server/src/index.ts server/test/api.test.ts
git commit -m "feat(server): profile, history, replay and leaderboard endpoints"
```

---

### Task 9: Socket authentication and match recording

**Files:**
- Modify: `server/src/index.ts` (connection handler, `room:create`, `room:join`, room construction)
- Create: `server/test/socket-auth.test.ts`

**Interfaces:**
- Consumes: everything above.
- Produces: sockets carry `auth.session`; `room:create`/`room:join` answer `NOT_AUTHED` in google mode without one; finished matches land in the database.

- [ ] **Step 1: Write the failing test**

Create `server/test/socket-auth.test.ts`:

```ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { io as connect, type Socket } from 'socket.io-client'
import type { AddressInfo } from 'node:net'
import { createApp } from '../src/index'
import { getUserMatches, getUserStats } from '../src/store'
import type { ClientRoomState } from '../../shared/types'

const { http, db } = createApp()
let base = ''
beforeAll(async () => {
  await new Promise<void>((r) => http.listen(0, r))
  base = `http://localhost:${(http.address() as AddressInfo).port}`
})
afterAll(() => http.close())

const login = async (name: string) => {
  const r = await fetch(base + '/auth/dev', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ displayName: name }),
  })
  return (await r.json()) as { token: string; user: { id: string; displayName: string } }
}

const open = (session?: string): Promise<Socket> =>
  new Promise((res) => {
    const s = connect(base, { auth: session ? { session } : {} })
    s.on('connect', () => res(s))
  })

const ask = <T = any>(s: Socket, ev: string, p: unknown = {}): Promise<T> =>
  new Promise((res) => s.emit(ev, p, res))

describe('socket sessions', () => {
  it('seats a player under the name on their account, not the payload', async () => {
    const { token } = await login('Tên Thật')
    const s = await open(token)
    const state = new Promise<ClientRoomState>((r) => s.on('room:state', r))
    const ack = await ask(s, 'room:create', { nickname: 'Tên Giả', avatarIdx: 0 })
    expect(ack.ok).toBe(true)
    expect((await state).players[0].nickname).toBe('Tên Thật')
    s.close()
  })

  it('refuses a second seat for the same account in one room', async () => {
    const { token } = await login('Nhân Bản')
    const a = await open(token)
    const created = await ask(a, 'room:create', { nickname: 'x', avatarIdx: 0 })
    const b = await open(token)
    const joined = await ask(b, 'room:join', { code: created.code, nickname: 'x', avatarIdx: 1 })
    expect(joined).toEqual({ ok: false, error: 'ALREADY_IN_ROOM' })
    a.close()
    b.close()
  })
})

describe('recording a finished match', () => {
  it('stores the match and pays coins to every account', async () => {
    const users = await Promise.all(['A', 'B', 'C', 'D'].map((n) => login(n)))
    const socks = await Promise.all(users.map((u) => open(u.token)))
    const states = socks.map(() => ({ last: null as ClientRoomState | null }))
    socks.forEach((s, i) => s.on('room:state', (st: ClientRoomState) => (states[i].last = st)))

    const created = await ask(socks[0], 'room:create', { nickname: 'A', avatarIdx: 0 })
    for (const s of socks.slice(1)) {
      expect((await ask(s, 'room:join', { code: created.code, nickname: 'x', avatarIdx: 0 })).ok).toBe(true)
    }
    await ask(socks[0], 'lobby:updateSettings', {
      undercovers: 1, mrWhites: 0, revealSecs: 3, describeSecs: 10,
      discussionSecs: 30, votingSecs: 15, resultSecs: 5,
    })
    for (const s of socks) await ask(s, 'lobby:ready', { ready: true })
    expect((await ask(socks[0], 'lobby:start')).ok).toBe(true)

    // play: describe, force the vote, everyone votes the undercover out
    const until = async (fn: () => boolean) => {
      for (let i = 0; i < 200 && !fn(); i++) await new Promise((r) => setTimeout(r, 50))
      expect(fn()).toBe(true)
    }
    await until(() => states[0].last?.phase === 'describing')
    while (states[0].last?.phase === 'describing') {
      const st = states[0].last!
      const turnId = st.turnOrder![st.turnIndex!]
      const idx = states.findIndex((x) => x.last?.you.id === turnId)
      await ask(socks[idx], 'describe:submit', { text: 'gợi ý' })
      await new Promise((r) => setTimeout(r, 30))
    }
    await until(() => states[0].last?.phase === 'discussion')
    await ask(socks[0], 'game:forceVoting')
    await until(() => states[0].last?.phase === 'voting')
    const badIdx = states.findIndex((s) => s.last?.you.role === 'undercover')
    const badId = states[badIdx].last!.you.id
    for (const s of socks) await ask(s, 'vote:cast', { target: badId })
    await until(() => states[0].last?.phase === 'game_over')

    const goodIdx = badIdx === 0 ? 1 : 0
    await until(() => getUserMatches(db, users[goodIdx].user.id).length === 1)
    const rows = getUserMatches(db, users[goodIdx].user.id)
    expect(rows[0].won).toBe(true)
    expect(rows[0].coins).toBeGreaterThanOrEqual(30)
    const stats = getUserStats(db, users[goodIdx].user.id)
    expect(stats.played).toBe(1)
    expect(stats.coins).toBe(rows[0].coins)
    for (const s of socks) s.close()
  }, 30_000)
})
```

- [ ] **Step 2: Run the test and watch it fail**

Run: `npm test -w server -- socket-auth.test.ts`
Expected: FAIL — the seat uses the payload nickname and nothing is written to the database.

- [ ] **Step 3: Write the implementation**

In `server/src/index.ts`:

1. Extend the imports:

```ts
import { randomUUID } from 'node:crypto'
import { authMode } from './auth'
import { awardCoins } from './coins'
import { buildMatchRecord, isRecordable } from './match'
import { claimDailyBonus, createDevUser, recordMatch, resolveSession, type User } from './store'
import type { MatchEndRecord } from './room'
```

2. Widen the per-socket context: `type Ctx = { playerId?: string; room?: Room; user?: User }`.

3. Add the match writer inside `createApp()`, above `io.on('connection', …)`:

```ts
  const onMatchEnd = (end: MatchEndRecord) => {
    if (!isRecordable(end)) return
    const ids = end.players.map((p) => p.userId!)
    const dailyBonusFor = ids.filter((id) => claimDailyBonus(db, id, end.endedAt))
    const awards = awardCoins({
      winner: end.winner,
      players: end.players.map((p) => ({ userId: p.userId!, role: p.role, survived: p.survived })),
      rounds: end.history.map((r) => ({
        votes: r.votes, eliminatedId: r.eliminatedId, revealedRole: r.revealedRole,
      })),
      dailyBonusFor,
    })
    recordMatch(db, buildMatchRecord(end, awards, randomUUID()))
  }
```

Both `new Room(...)` call sites become `new Room(genCode(), send, onMatchEnd)`.

4. Resolve the account at the top of the connection handler, before the resume block:

```ts
    const auth = socket.handshake.auth as { playerId?: string; roomCode?: string; session?: string }
    if (typeof auth?.session === 'string') ctx.user = resolveSession(db, auth.session) ?? undefined
    if (!ctx.user && authMode() === 'google') socket.emit('auth:required', {})
```

(The existing `const auth = …` line is replaced by this one; the resume block below it stays exactly as it is.)

5. A helper that both entry points share, placed next to `bind`:

```ts
    /**
     * Resolves the seat identity. A signed-in socket always wears its account's
     * name and avatar, so nobody can seat themselves under someone else's name.
     * Only dev mode has a fallback: a socket with no session gets a throwaway
     * account named from the payload, which is what the older tests rely on.
     */
    const seat = (payload: any): { userId: string; nickname: string; avatarIdx: number } | null => {
      if (ctx.user) {
        return { userId: ctx.user.id, nickname: ctx.user.displayName, avatarIdx: ctx.user.avatarIdx }
      }
      if (authMode() === 'google') return null
      ctx.user = createDevUser(db, String(payload?.nickname ?? 'Player'))
      // the payload name still reaches addPlayer, so its NAME_LENGTH / NAME_TAKEN
      // checks keep behaving exactly as the existing tests expect
      return {
        userId: ctx.user.id,
        nickname: String(payload?.nickname ?? ''),
        avatarIdx: Number(payload?.avatarIdx),
      }
    }
```

6. `room:create` and `room:join` use it. `room:create` becomes:

```ts
    socket.on('room:create', (payload: any, ack?: AckFn) => {
      if (typeof ack !== 'function') return
      if (ctx.room) return ack({ ok: false, error: 'ALREADY_IN_ROOM' })
      const who = seat(payload)
      if (!who) return ack({ ok: false, error: 'NOT_AUTHED' })
      const room = new Room(genCode(), send, onMatchEnd)
      const r = room.addPlayer(who.nickname, who.avatarIdx, who.userId)
      if ('error' in r) return ack({ ok: false, error: r.error })
      rooms.set(room.code, room)
      bind(r.id, room)
      room.broadcastState()
      ack({ ok: true, code: room.code, playerId: r.id })
    })
```

`room:join` gets the same `seat()` lines plus the one-seat-per-account guard, right after the room lookup:

```ts
      const who = seat(payload)
      if (!who) return ack({ ok: false, error: 'NOT_AUTHED' })
      for (const p of room.players.values()) {
        if (p.userId === who.userId && p.connected) return ack({ ok: false, error: 'ALREADY_IN_ROOM' })
      }
      const r = room.addPlayer(who.nickname, who.avatarIdx, who.userId)
```

- [ ] **Step 4: Run the tests and watch them pass**

Run: `npm test -w server -- socket-auth.test.ts`
Expected: all pass.

- [ ] **Step 5: Prove the older suites are untouched**

Run: `npm test -w server && npm run typecheck -w server`
Expected: every file green, including the 22 pre-existing ones with no edits.

- [ ] **Step 6: Commit**

```bash
git add server/src/index.ts server/test/socket-auth.test.ts
git commit -m "feat(server): account-backed seats and persisted match results"
```

---

### Task 10: Client auth plumbing and the sign-in gate

**Files:**
- Create: `client/src/api.ts`
- Create: `client/src/auth.tsx`
- Create: `client/src/screens/Login.tsx`
- Modify: `client/src/socket.ts` (send the session in the handshake)
- Modify: `client/src/App.tsx` (wrap in `AuthProvider`, gate on a session)
- Modify: `client/vite.config.ts` (proxy `/api` and `/auth`)
- Modify: `client/src/i18n/vi.ts`, `client/src/i18n/en.ts`
- Create: `client/test/api.test.ts`

**Interfaces:**
- Consumes: the HTTP API from Task 8.
- Produces:
  - `type Me = { id: string; displayName: string; avatarIdx: number; coins: number }`
  - `authToken(): string | null`, `setAuthToken(t: string | null): void`
  - `api<T>(path: string, init?: RequestInit): Promise<T>` — attaches the bearer token, throws `Error(code)` on a non-2xx response.
  - `useAuth(): { me: Me | null; loading: boolean; loginGoogle(idToken: string): Promise<void>; loginDev(name: string): Promise<void>; logout(): void; refresh(): Promise<void> }`

- [ ] **Step 1: Write the failing test**

Create `client/test/api.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { api, authToken, setAuthToken } from '../src/api'

const store: Record<string, string> = {}
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store[k] ?? null,
  setItem: (k: string, v: string) => { store[k] = v },
  removeItem: (k: string) => { delete store[k] },
})

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k]
  vi.restoreAllMocks()
})

describe('authToken', () => {
  it('round-trips through localStorage and clears', () => {
    expect(authToken()).toBeNull()
    setAuthToken('abc')
    expect(authToken()).toBe('abc')
    setAuthToken(null)
    expect(authToken()).toBeNull()
  })
})

describe('api', () => {
  it('attaches the bearer token and parses json', async () => {
    setAuthToken('tok')
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: 1 }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    expect(await api('/api/me')).toEqual({ ok: 1 })
    const headers = new Headers(fetchMock.mock.calls[0][1].headers)
    expect(headers.get('authorization')).toBe('Bearer tok')
  })

  it('throws the server error code', async () => {
    vi.stubGlobal('fetch', async () =>
      new Response(JSON.stringify({ error: 'NAME_LENGTH' }), { status: 400 }))
    await expect(api('/api/me')).rejects.toThrow('NAME_LENGTH')
  })

  it('drops the session when the server says the token is dead', async () => {
    setAuthToken('stale')
    vi.stubGlobal('fetch', async () =>
      new Response(JSON.stringify({ error: 'NOT_AUTHED' }), { status: 401 }))
    await expect(api('/api/me')).rejects.toThrow('NOT_AUTHED')
    expect(authToken()).toBeNull()
  })
})
```

- [ ] **Step 2: Run the test and watch it fail**

Run: `npm test -w client -- api.test.ts`
Expected: FAIL — `Cannot find module '../src/api'`.

- [ ] **Step 3: Write the implementation**

Create `client/src/api.ts`:

```ts
const KEY = 'undercover-auth'

export type Me = { id: string; displayName: string; avatarIdx: number; coins: number }

export const authToken = (): string | null => localStorage.getItem(KEY)

export function setAuthToken(token: string | null): void {
  if (token) localStorage.setItem(KEY, token)
  else localStorage.removeItem(KEY)
}

/** Calls the game API with the stored session; a dead session clears itself. */
export async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const token = authToken()
  const res = await fetch(path, {
    ...init,
    headers: {
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {}),
    },
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    if (res.status === 401) setAuthToken(null)
    throw new Error((body as { error?: string }).error ?? `HTTP_${res.status}`)
  }
  return body as T
}
```

Create `client/src/auth.tsx`:

```tsx
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, authToken, setAuthToken, type Me } from './api'

type Auth = {
  me: Me | null
  loading: boolean
  loginGoogle: (idToken: string) => Promise<void>
  loginDev: (name: string) => Promise<void>
  logout: () => void
  refresh: () => Promise<void>
}

const Ctx = createContext<Auth>(null!)
export const useAuth = () => useContext(Ctx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null)
  const [loading, setLoading] = useState(true)

  const refresh = async () => {
    if (!authToken()) {
      setMe(null)
      setLoading(false)
      return
    }
    try {
      setMe(await api<Me>('/api/me'))
    } catch {
      setMe(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refresh()
  }, [])

  const finish = (r: { token: string; user: Me }) => {
    setAuthToken(r.token)
    setMe(r.user)
    setLoading(false)
  }

  const loginGoogle = async (idToken: string) =>
    finish(await api('/auth/google', { method: 'POST', body: JSON.stringify({ idToken }) }))

  const loginDev = async (displayName: string) =>
    finish(await api('/auth/dev', { method: 'POST', body: JSON.stringify({ displayName }) }))

  const logout = () => {
    void api('/auth/logout', { method: 'POST' }).catch(() => {})
    setAuthToken(null)
    setMe(null)
    location.reload() // drop the socket so it reconnects without a session
  }

  return (
    <Ctx.Provider value={{ me, loading, loginGoogle, loginDev, logout, refresh }}>
      {children}
    </Ctx.Provider>
  )
}
```

Create `client/src/screens/Login.tsx`:

```tsx
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth'
import { useT, type Lang } from '../i18n'

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined

declare global {
  interface Window {
    google?: { accounts: { id: { initialize: (o: unknown) => void; renderButton: (el: HTMLElement, o: unknown) => void } } }
  }
}

export default function Login() {
  const { loginGoogle, loginDev } = useAuth()
  const { t, lang, setLang } = useT()
  const btn = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [devName, setDevName] = useState('')

  useEffect(() => {
    if (!CLIENT_ID || !btn.current) return
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.onload = () => {
      window.google?.accounts.id.initialize({
        client_id: CLIENT_ID,
        callback: (r: { credential: string }) =>
          loginGoogle(r.credential).catch(() => setError(t('login_failed'))),
      })
      window.google?.accounts.id.renderButton(btn.current!, { theme: 'filled_black', size: 'large', shape: 'pill' })
    }
    document.head.appendChild(script)
    return () => script.remove()
  }, [loginGoogle, t])

  return (
    <div className="screen" style={{ justifyContent: 'center' }}>
      <div className="lang-switch">
        {(['vi', 'en'] as Lang[]).map((l) => (
          <button key={l} className={lang === l ? 'on' : ''} onClick={() => setLang(l)}>
            {l.toUpperCase()}
          </button>
        ))}
      </div>
      <h1 style={{ textAlign: 'center' }}>🕵️ {t('app_title')}</h1>
      <p className="muted" style={{ textAlign: 'center', marginTop: -8 }}>{t('login_pitch')}</p>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}>
        {CLIENT_ID ? (
          <div ref={btn} />
        ) : (
          <>
            <p className="muted">{t('login_dev_hint')}</p>
            <input
              placeholder={t('your_name')}
              maxLength={20}
              value={devName}
              onChange={(e) => setDevName(e.target.value)}
            />
            <button
              className="btn btn-primary"
              disabled={devName.trim().length < 2}
              onClick={() => loginDev(devName.trim()).catch(() => setError(t('login_failed')))}
            >
              {t('login_dev')}
            </button>
          </>
        )}
        {error && <p className="muted">{error}</p>}
      </div>
    </div>
  )
}
```

In `client/src/socket.ts`, put the account session into the handshake — replace the body of the `auth` callback's success path so the object it passes gains the token:

```ts
import { authToken } from './api'
// …
          cb({ ...sess, session: authToken() ?? undefined })
```

and the two early-return `cb({})` calls become `cb({ session: authToken() ?? undefined })`.

In `client/src/App.tsx`:

```tsx
import { AuthProvider, useAuth } from './auth'
import Login from './screens/Login'

function Router() {
  const { me, loading } = useAuth()
  const { state } = useGame()
  if (loading) return null
  if (!me) return <Login />
  if (!state) return <Home />
  return <Stage />
}

export default function App() {
  return (
    <LangProvider>
      <AuthProvider>
        <GameProvider>
          <ConnectionBanner />
          <VoiceProvider>
            <Router />
          </VoiceProvider>
        </GameProvider>
      </AuthProvider>
    </LangProvider>
  )
}
```

In `client/vite.config.ts`, extend the proxy block:

```ts
      '/socket.io': { target: `http://127.0.0.1:${process.env.SERVER_PORT ?? 3001}`, ws: true },
      '/api': { target: `http://127.0.0.1:${process.env.SERVER_PORT ?? 3001}` },
      '/auth': { target: `http://127.0.0.1:${process.env.SERVER_PORT ?? 3001}` },
```

Add these keys to **both** `client/src/i18n/vi.ts` and `en.ts` (vi first, en in the same order):

| key | vi | en |
|---|---|---|
| `login_pitch` | `Đăng nhập để giữ hồ sơ, lịch sử trận và xu của bạn` | `Sign in to keep your profile, match history and coins` |
| `login_failed` | `Đăng nhập thất bại, thử lại` | `Sign-in failed, try again` |
| `login_dev` | `Chơi thử` | `Play offline` |
| `login_dev_hint` | `Chưa cấu hình Google — dùng tài khoản tạm` | `Google is not configured — using a temporary account` |
| `logout` | `Đăng xuất` | `Sign out` |

- [ ] **Step 4: Run the test and the client build**

Run: `npm test -w client -- api.test.ts && npm run build -w client`
Expected: tests pass, `tsc` clean, bundle built.

- [ ] **Step 5: Verify by hand**

Run: `AUTH_MODE=dev npm run dev`, open the client, sign in with a name, create a room. Expected: the lobby seat shows that name, and reloading the page keeps you signed in.

- [ ] **Step 6: Commit**

```bash
git add client/src/api.ts client/src/auth.tsx client/src/screens/Login.tsx client/src/socket.ts \
        client/src/App.tsx client/vite.config.ts client/src/i18n client/test/api.test.ts
git commit -m "feat(client): google sign-in gate and session-aware socket handshake"
```

---

### Task 11: Profile, history, replay and leaderboard screens

**Files:**
- Create: `client/src/screens/Profile.tsx`
- Create: `client/src/profile-format.ts`
- Create: `client/test/profile-format.test.ts`
- Modify: `client/src/screens/Home.tsx` (profile chip replaces the name input)
- Modify: `client/src/i18n/vi.ts`, `client/src/i18n/en.ts`
- Modify: `client/src/styles.css`

**Interfaces:**
- Consumes: `api`, `useAuth`, and the endpoints from Task 8.
- Produces:
  - `winRate(played: number, won: number): number` — a whole-number percentage, `0` when nothing was played.
  - `formatMatchDate(ts: number, lang: 'vi' | 'en'): string`
  - `<Profile onClose={() => void} />`

- [ ] **Step 1: Write the failing test**

Create `client/test/profile-format.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { formatMatchDate, winRate } from '../src/profile-format'

describe('winRate', () => {
  it('is zero with nothing played', () => expect(winRate(0, 0)).toBe(0))
  it('rounds to a whole percentage', () => {
    expect(winRate(3, 1)).toBe(33)
    expect(winRate(8, 5)).toBe(63)
    expect(winRate(4, 4)).toBe(100)
  })
})

describe('formatMatchDate', () => {
  it('renders a short local date in both languages', () => {
    const ts = new Date('2026-08-25T20:30:00').getTime()
    expect(formatMatchDate(ts, 'vi')).toMatch(/25/)
    expect(formatMatchDate(ts, 'en')).toMatch(/25|Aug/)
  })
})
```

- [ ] **Step 2: Run the test and watch it fail**

Run: `npm test -w client -- profile-format.test.ts`
Expected: FAIL — `Cannot find module '../src/profile-format'`.

- [ ] **Step 3: Write the implementation**

Create `client/src/profile-format.ts`:

```ts
export const winRate = (played: number, won: number): number =>
  played === 0 ? 0 : Math.round((won / played) * 100)

export const formatMatchDate = (ts: number, lang: 'vi' | 'en'): string =>
  new Date(ts).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-GB', {
    day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
  })
```

Create `client/src/screens/Profile.tsx`. It has three tabs and one replay overlay; all data comes from the API on mount:

```tsx
import { useEffect, useState } from 'react'
import { api } from '../api'
import { useAuth } from '../auth'
import { useT } from '../i18n'
import { Face } from '../stage/Face'
import { formatMatchDate, winRate } from '../profile-format'
import { AVATAR_COUNT, type Role, type Winner } from '../../../shared/types'

type Stats = {
  played: number; won: number; coins: number; streak: number; bestStreak: number
  byRole: { role: Role; played: number; won: number }[]
}
type MatchRow = {
  id: string; roomCode: string; endedAt: number; winner: Winner; rounds: number
  role: Role; word: string | null; survived: boolean; won: boolean; coins: number
}
type Summary = {
  players: { userId: string; nickname: string; avatarIdx: number; role: Role; word?: string; survived: boolean }[]
  rounds: {
    round: number
    clues: { userId: string; text: string }[]
    votes: { voterId: string; target: string }[]
    counts: Record<string, number>
    eliminatedId: string | null
    revealedRole?: Role
  }[]
  mrWhiteGuess?: { userId: string; word: string; correct: boolean }
}
type Leader = { userId: string; displayName: string; avatarIdx: number; coins: number; wins: number; played: number }

export default function Profile({ onClose }: { onClose: () => void }) {
  const { me, logout, refresh } = useAuth()
  const { t, lang } = useT()
  const [tab, setTab] = useState<'stats' | 'history' | 'board'>('stats')
  const [stats, setStats] = useState<Stats | null>(null)
  const [matches, setMatches] = useState<MatchRow[]>([])
  const [board, setBoard] = useState<Leader[]>([])
  const [open, setOpen] = useState<{ row: MatchRow; summary: Summary } | null>(null)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(me?.displayName ?? '')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api<Stats>('/api/me/stats').then(setStats).catch(() => {})
    api<MatchRow[]>('/api/me/matches?limit=20').then(setMatches).catch(() => {})
    api<Leader[]>('/api/leaderboard').then(setBoard).catch(() => {})
  }, [])

  const openMatch = async (row: MatchRow) => {
    const summary = await api<Summary>(`/api/matches/${row.id}`)
    setOpen({ row, summary })
  }

  const save = async (patch: { displayName?: string; avatarIdx?: number }) => {
    try {
      await api('/api/me', { method: 'PATCH', body: JSON.stringify(patch) })
      await refresh()
      setEditing(false)
      setError(null)
    } catch (e) {
      setError(t(`err_${(e as Error).message}`))
    }
  }

  const nameOf = (id: string, s: Summary) =>
    s.players.find((p) => p.userId === id)?.nickname ?? t('vote_skip')

  return (
    <div className="screen profile">
      <header className="profile-head">
        <button className="btn" onClick={onClose}>{t('back')}</button>
        <span className="coins">🪙 {me?.coins ?? 0}</span>
      </header>

      <div className="card profile-card">
        <Face idx={me?.avatarIdx ?? 0} size={64} />
        {editing ? (
          <>
            <input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} />
            <div className="avatar-grid">
              {Array.from({ length: AVATAR_COUNT }, (_, i) => (
                <button key={i} className="avatar" onClick={() => save({ avatarIdx: i })}>
                  <Face idx={i} size={28} />
                </button>
              ))}
            </div>
            <button className="btn btn-primary" onClick={() => save({ displayName: name.trim() })}>
              {t('save')}
            </button>
          </>
        ) : (
          <>
            <h2>{me?.displayName}</h2>
            <button className="btn" onClick={() => setEditing(true)}>{t('edit_profile')}</button>
          </>
        )}
        {error && <p className="muted">{error}</p>}
        <button className="btn" onClick={logout}>{t('logout')}</button>
      </div>

      <nav className="tabs">
        {(['stats', 'history', 'board'] as const).map((k) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {t(`tab_${k}`)}
          </button>
        ))}
      </nav>

      {tab === 'stats' && stats && (
        <div className="card">
          <p>{t('stat_played', { n: stats.played })} · {t('stat_winrate', { n: winRate(stats.played, stats.won) })}</p>
          <p>{t('stat_streak', { n: stats.streak, best: stats.bestStreak })}</p>
          <table className="stat-table">
            <tbody>
              {stats.byRole.map((r) => (
                <tr key={r.role}>
                  <td>{t(`role_${r.role}`)}</td>
                  <td>{r.played}</td>
                  <td>{winRate(r.played, r.won)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'history' && (
        <div className="card list">
          {matches.length === 0 && <p className="muted">{t('history_empty')}</p>}
          {matches.map((m) => (
            <button key={m.id} className="row" onClick={() => void openMatch(m)}>
              <span>{formatMatchDate(m.endedAt, lang)}</span>
              <span>{t(`role_${m.role}`)}</span>
              <span>{m.won ? '🏆' : '—'}</span>
              <span>🪙 {m.coins}</span>
            </button>
          ))}
        </div>
      )}

      {tab === 'board' && (
        <div className="card list">
          {board.map((r, i) => (
            <div key={r.userId} className={`row ${r.userId === me?.id ? 'me' : ''}`}>
              <span>{i + 1}</span>
              <Face idx={r.avatarIdx} size={24} />
              <span>{r.displayName}</span>
              <span>🪙 {r.coins}</span>
              <span>{r.wins}/{r.played}</span>
            </div>
          ))}
        </div>
      )}

      {open && (
        <div className="replay" onClick={() => setOpen(null)}>
          <div className="card" onClick={(e) => e.stopPropagation()}>
            <h3>{t('replay_title', { code: open.row.roomCode })}</h3>
            <p className="muted">{t('replay_word', { word: open.row.word ?? '—' })}</p>
            {open.summary.rounds.map((r) => (
              <section key={r.round}>
                <h4>{t('round_n', { n: r.round })}</h4>
                {r.clues.map((c, i) => (
                  <p key={i}><b>{nameOf(c.userId, open.summary)}:</b> {c.text}</p>
                ))}
                <p className="muted">
                  {r.eliminatedId
                    ? t('replay_out', {
                        name: nameOf(r.eliminatedId, open.summary),
                        role: t(`role_${r.revealedRole ?? 'civilian'}`),
                      })
                    : t('replay_nobody')}
                </p>
              </section>
            ))}
            {open.summary.mrWhiteGuess && (
              <p>{t('replay_guess', {
                name: nameOf(open.summary.mrWhiteGuess.userId, open.summary),
                word: open.summary.mrWhiteGuess.word,
                result: open.summary.mrWhiteGuess.correct ? '✅' : '❌',
              })}</p>
            )}
            <div className="reveal-list">
              {open.summary.players.map((p) => (
                <p key={p.userId}>{p.nickname} — {t(`role_${p.role}`)} {p.word ? `(${p.word})` : ''}</p>
              ))}
            </div>
            <button className="btn" onClick={() => setOpen(null)}>{t('close')}</button>
          </div>
        </div>
      )}
    </div>
  )
}
```

Rework `client/src/screens/Home.tsx`: add `import { useAuth } from '../auth'` and `import Profile from './Profile'`; delete the `nickname` state, the `savedName` helper, the name input and the avatar grid; take the identity from `useAuth()`, and add a profile chip plus a `Profile` route. The create/join calls keep sending `nickname`/`avatarIdx` so `dev` mode still works:

```tsx
  const { me } = useAuth()
  const [showProfile, setShowProfile] = useState(false)
  // …
  if (showProfile) return <Profile onClose={() => setShowProfile(false)} />
  // …
  const go = async (action: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await action()
    } catch {
      /* error already set by send */
    } finally {
      setBusy(false)
    }
  }
  const create = () =>
    go(async () => {
      const r = await send<{ code: string }>('room:create', {
        nickname: me!.displayName, avatarIdx: me!.avatarIdx,
      })
      history.replaceState(null, '', `/r/${r.code}`)
    })
```

with the chip rendered above the buttons:

```tsx
      <button className="profile-chip" onClick={() => setShowProfile(true)}>
        <Face idx={me!.avatarIdx} size={32} />
        <span>{me!.displayName}</span>
        <span className="coins">🪙 {me!.coins}</span>
      </button>
```

Add to `client/src/styles.css`:

```css
.profile-chip { display: flex; align-items: center; gap: 8px; padding: 8px 12px;
  border-radius: 999px; background: var(--card); width: 100%; }
.profile-chip .coins { margin-left: auto; }
.profile-head { display: flex; justify-content: space-between; align-items: center; }
.profile-card { display: flex; flex-direction: column; align-items: center; gap: 10px; }
.tabs { display: flex; gap: 8px; }
.tabs .on { border-bottom: 2px solid var(--accent); }
.list .row { display: flex; gap: 10px; align-items: center; width: 100%;
  padding: 8px 0; border-bottom: 1px solid rgba(255,255,255,.08); text-align: left; }
.list .row.me { font-weight: 700; }
.stat-table td { padding: 4px 10px 4px 0; }
.replay { position: fixed; inset: 0; background: rgba(0,0,0,.6); display: grid;
  place-items: center; padding: 16px; overflow: auto; z-index: 50; }
.avatar-grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; }
```

Add to **both** i18n files (vi shown first, en second):

| key | vi | en |
|---|---|---|
| `edit_profile` | `Sửa hồ sơ` | `Edit profile` |
| `save` | `Lưu` | `Save` |
| `close` | `Đóng` | `Close` |
| `tab_stats` | `Thống kê` | `Stats` |
| `tab_history` | `Lịch sử` | `History` |
| `tab_board` | `Xếp hạng` | `Ranking` |
| `stat_played` | `{n} ván` | `{n} matches` |
| `stat_winrate` | `thắng {n}%` | `{n}% win rate` |
| `stat_streak` | `Chuỗi thắng {n} (kỷ lục {best})` | `Win streak {n} (best {best})` |
| `history_empty` | `Chưa có ván nào được ghi lại` | `No matches recorded yet` |
| `round_n` | `Vòng {n}` | `Round {n}` |
| `replay_title` | `Phòng {code}` | `Room {code}` |
| `replay_word` | `Từ của bạn: {word}` | `Your word: {word}` |
| `replay_out` | `{name} bị loại — {role}` | `{name} was eliminated — {role}` |
| `replay_nobody` | `Không ai bị loại` | `Nobody was eliminated` |
| `replay_guess` | `{name} đoán "{word}" {result}` | `{name} guessed "{word}" {result}` |

- [ ] **Step 4: Run the tests and the build**

Run: `npm test -w client && npm run build -w client`
Expected: green, `tsc` clean.

- [ ] **Step 5: Verify by hand**

Run: `AUTH_MODE=dev npm run dev`. Sign in, play a four-player match to the end (four browser profiles or windows), then open the profile. Expected: the match appears in History with the coins earned, opening it shows the clues and eliminations, Stats shows one match played, and the Ranking tab lists all four accounts.

- [ ] **Step 6: Commit**

```bash
git add client/src/screens/Profile.tsx client/src/profile-format.ts client/src/screens/Home.tsx \
        client/src/styles.css client/src/i18n client/test/profile-format.test.ts
git commit -m "feat(client): profile, match history, replay and leaderboard"
```

---

### Task 12: Documentation and Google setup

**Files:**
- Modify: `README.md`
- Create: `.env.example`

**Interfaces:**
- Consumes: everything.
- Produces: the setup instructions a fresh clone needs.

- [ ] **Step 1: Write `.env.example`**

```bash
# Auth: "google" (default, production) or "dev" (local, no Google account needed)
AUTH_MODE=google
# From https://console.cloud.google.com/apis/credentials — an OAuth 2.0 Web client.
# Authorized JavaScript origin must be the exact origin the game is served from,
# e.g. https://undercover.cnmeo.site
GOOGLE_CLIENT_ID=
# The client bundle needs the same id at build time
VITE_GOOGLE_CLIENT_ID=
# SQLite file. Delete it to wipe every account, match and coin balance.
DB_PATH=./data/undercover.db
```

- [ ] **Step 2: Add the README section**

Append to `README.md`:

```markdown
## Accounts, history and coins (v3a)

Players sign in with Google. Their profile, match history and coin balance
live in a SQLite file (`DB_PATH`, default `data/undercover.db`) written with
Node's built-in `node:sqlite` — there is no database server to run.

```bash
cp .env.example .env    # then fill in GOOGLE_CLIENT_ID / VITE_GOOGLE_CLIENT_ID
npm run dev
```

Set up the Google client once:

1. Google Cloud console → APIs & Services → Credentials → Create OAuth client ID → Web application.
2. Add the exact origin the game is served from to *Authorized JavaScript origins*
   (`http://localhost:5173` for dev, `https://undercover.cnmeo.site` for the tunnel).
3. Put the client id in both `GOOGLE_CLIENT_ID` and `VITE_GOOGLE_CLIENT_ID`.

With `AUTH_MODE=google` the server refuses to boot without a client id — there
is no silent fallback to an open server. For offline work run
`AUTH_MODE=dev npm run dev`, which mints throwaway accounts from a typed name.

Coins are paid at the end of a match: 10 for finishing, 20 more on the winning
side, and role bonuses on top (see `server/src/coins.ts`, which holds every
number in one table). A match is only recorded when it started with at least
four signed-in players and ran to game over.

The database file is not backed up by anything. Deleting `data/` resets every
account, match and balance.

Design spec: `docs/superpowers/specs/2026-08-25-accounts-progression-design.md`
```

- [ ] **Step 3: Full verification**

Run: `npm test && npm run build`
Expected: server and client suites pass, client `tsc` clean, server typecheck clean.

- [ ] **Step 4: Commit**

```bash
git add README.md .env.example
git commit -m "docs: google sign-in setup, coin rules and database notes"
```

---

## Done when

- `npm test` passes, including the 22 pre-existing server test files with no edits to them.
- `npm run build` is clean.
- With `AUTH_MODE=google` and no `GOOGLE_CLIENT_ID`, the server exits with the setup message.
- A four-player match played end to end shows up in every participant's history with coins, stats and a replay.

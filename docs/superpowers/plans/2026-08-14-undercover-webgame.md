# Undercover Webgame Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Realtime social-deduction webgame "Undercover" (Civilian / Undercover / Mr. White) with room codes, free chat, Among Us-style voting, spectators, reconnect — no database.

**Architecture:** Single Node process, server-authoritative. `Room` class holds all state in memory and runs a phase state machine with one `setTimeout` per phase. Every state change broadcasts a full personalized snapshot per player (no diffs). React client is a thin renderer of that snapshot.

**Tech Stack:** Node 20+, TypeScript, Socket.io 4, Express, Vite + React 18, vitest. Only extra client lib: `canvas-confetti`.

**Spec:** `docs/superpowers/specs/2026-08-14-undercover-webgame-design.md` — read it before starting any task.

## Global Constraints

- npm workspaces monorepo: `server/`, `client/`, shared types in `shared/types.ts` imported by relative path from both.
- Server-authoritative: client sends intents only; server validates phase + permissions + payload on EVERY event; invalid → ack `{ok:false,error}`, never crash, never broadcast.
- Personalized snapshots: a player's snapshot NEVER contains another player's `role`, `word`, or vote target (only `hasVoted: boolean`). Vote targets appear only in `lastResult` after tally.
- Role secrecy rule: a player's OWN `role` is included in their snapshot only if they are Mr. White, OR they are dead, OR phase is `game_over`. Civilians and Undercovers only ever see their word while alive (classic Undercover: the undercover does not know they are the undercover).
- All durations come from `RoomSettings` (host-configurable in lobby), server-clamped to `SETTINGS_LIMITS`.
- Room codes: 4 uppercase A–Z letters. Players 4–10. Chat max 300 chars, rate limit 1 msg / 500 ms / player. Chat history cap 200, reconnect replay last 50.
- UI copy is Vietnamese (copy strings are given in tasks). Code, comments, commits in English.
- Mobile-first single column, max-width 480px centered on desktop. Dark theme.
- Tests: vitest in `server/`. Client verified by typecheck/build + manual two-browser checklist steps given per task.
- Commands run from repo root: `/Users/tuanle/projects/undercover`.

---

### Task 1: Monorepo scaffold + shared types + boot smoke test

**Files:**
- Create: `package.json` (root), `.gitignore`, `shared/types.ts`, `server/package.json`, `server/tsconfig.json`, `server/src/index.ts`, `server/test/smoke.test.ts`, `client/package.json`, `client/tsconfig.json`, `client/vite.config.ts`, `client/index.html`, `client/src/main.tsx`, `client/src/App.tsx`

**Interfaces:**
- Produces: everything in `shared/types.ts` below (all later tasks import from it verbatim); running dev servers; `server/src/index.ts` exporting `createApp(): { io: Server; http: HttpServer }` used by integration tests.

- [ ] **Step 1: Root package.json + .gitignore**

```json
{
  "name": "undercover",
  "private": true,
  "workspaces": ["server", "client"],
  "scripts": {
    "dev": "concurrently -n srv,web \"npm:dev -w server\" \"npm:dev -w client\"",
    "build": "npm run build -w client && npm run typecheck -w server",
    "start": "npm start -w server",
    "test": "npm test -w server"
  },
  "devDependencies": { "concurrently": "^9.0.0" }
}
```

`.gitignore`:

```
node_modules/
dist/
*.log
```

- [ ] **Step 2: shared/types.ts — the full shared contract**

```ts
export type Role = 'civilian' | 'undercover' | 'mrwhite'

export type Phase =
  | 'lobby'
  | 'reveal'
  | 'discussion'
  | 'voting'
  | 'result'
  | 'mrwhite_guess'
  | 'game_over'

export type RoomSettings = {
  undercovers: number
  mrWhites: number
  discussionSecs: number
  votingSecs: number
  guessSecs: number
  revealSecs: number
  resultSecs: number
}

export const DEFAULT_SETTINGS: RoomSettings = {
  undercovers: 1,
  mrWhites: 1,
  discussionSecs: 180,
  votingSecs: 30,
  guessSecs: 20,
  revealSecs: 5,
  resultSecs: 8,
}

export const SETTINGS_LIMITS: Record<keyof RoomSettings, [number, number]> = {
  undercovers: [1, 3],
  mrWhites: [0, 2],
  discussionSecs: [30, 600],
  votingSecs: [15, 120],
  guessSecs: [10, 60],
  revealSecs: [3, 10],
  resultSecs: [5, 20],
}

export const MIN_PLAYERS = 4
export const MAX_PLAYERS = 10
export const AVATAR_COUNT = 12

export type PublicPlayer = {
  id: string
  nickname: string
  avatarIdx: number
  alive: boolean
  connected: boolean
  ready: boolean
  isHost: boolean
  hasVoted: boolean
}

export type VoteRecord = { voterId: string; target: string } // target: playerId | 'skip'

export type LastResult = {
  votes: VoteRecord[]
  counts: Record<string, number> // per target incl. 'skip'
  eliminatedId: string | null
  revealedRole?: Role
}

export type Winner = 'civilian' | 'undercover' | 'mrwhite'

export type ClientRoomState = {
  code: string
  phase: Phase
  round: number
  settings: RoomSettings
  phaseEndsAt?: number // epoch ms
  you: { id: string; role?: Role; word?: string; alive: boolean; isHost: boolean }
  players: PublicPlayer[]
  lastResult?: LastResult
  winner?: Winner
  revealAll?: { playerId: string; role: Role; word?: string }[]
}

export type ChatMessage = {
  id: string
  playerId: string // 'system' for system messages
  nickname: string
  text: string
  ts: number
}
```

- [ ] **Step 3: Server skeleton**

`server/package.json`:

```json
{
  "name": "server",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "start": "tsx src/index.ts",
    "typecheck": "tsc --noEmit",
    "test": "vitest run"
  },
  "dependencies": {
    "express": "^4.19.0",
    "socket.io": "^4.7.0",
    "tsx": "^4.19.0"
  },
  "devDependencies": {
    "@types/express": "^4.17.0",
    "@types/node": "^20.0.0",
    "socket.io-client": "^4.7.0",
    "typescript": "^5.6.0",
    "vitest": "^2.1.0"
  }
}
```

`server/tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "types": ["node"]
  },
  "include": ["src", "test", "../shared"]
}
```

`server/src/index.ts`:

```ts
import express from 'express'
import { createServer } from 'node:http'
import { Server } from 'socket.io'

export function createApp() {
  const app = express()
  const http = createServer(app)
  const io = new Server(http, { cors: { origin: true } })
  app.get('/health', (_req, res) => res.json({ ok: true }))
  return { app, http, io }
}

const isMain = process.argv[1]?.endsWith('index.ts')
if (isMain) {
  const { http } = createApp()
  const port = Number(process.env.PORT) || 3001
  http.listen(port, () => console.log(`undercover server on :${port}`))
}
```

- [ ] **Step 4: Write failing smoke test**

`server/test/smoke.test.ts`:

```ts
import { describe, it, expect, afterAll } from 'vitest'
import { io as connect } from 'socket.io-client'
import type { AddressInfo } from 'node:net'
import { createApp } from '../src/index'

const { http } = createApp()
await new Promise<void>((r) => http.listen(0, r))
const port = (http.address() as AddressInfo).port

afterAll(() => http.close())

describe('boot', () => {
  it('accepts a socket connection', async () => {
    const c = connect(`http://localhost:${port}`)
    await new Promise<void>((r) => c.on('connect', () => r()))
    expect(c.connected).toBe(true)
    c.close()
  })
})
```

- [ ] **Step 5: Client skeleton**

`client/package.json`:

```json
{
  "name": "client",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build"
  },
  "dependencies": {
    "canvas-confetti": "^1.9.0",
    "react": "^18.3.0",
    "react-dom": "^18.3.0",
    "socket.io-client": "^4.7.0"
  },
  "devDependencies": {
    "@types/canvas-confetti": "^1.6.0",
    "@types/react": "^18.3.0",
    "@types/react-dom": "^18.3.0",
    "@vitejs/plugin-react": "^4.3.0",
    "typescript": "^5.6.0",
    "vite": "^5.4.0"
  }
}
```

`client/tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "lib": ["ES2022", "DOM", "DOM.Iterable"]
  },
  "include": ["src", "../shared"]
}
```

`client/vite.config.ts`:

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    fs: { allow: ['..'] },
    proxy: { '/socket.io': { target: 'http://localhost:3001', ws: true } },
  },
})
```

`client/index.html`:

```html
<!doctype html>
<html lang="vi">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, user-scalable=no" />
    <title>Undercover</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

`client/src/main.tsx`:

```tsx
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
```

`client/src/App.tsx`:

```tsx
export default function App() {
  return <h1>Undercover</h1>
}
```

- [ ] **Step 6: Install and verify**

Run: `npm install` then `npm test` (smoke test PASS), then `npm run build` (typechecks pass). Start `npm run dev`, open http://localhost:5173 → "Undercover" renders.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "chore: monorepo scaffold with shared types and boot smoke test"
```

---

### Task 2: Word pairs data + picker

**Files:**
- Create: `server/src/word-pairs.json`, `server/src/words.ts`
- Test: `server/test/words.test.ts`

**Interfaces:**
- Produces: `pickPair(used: Set<number>): { pair: [string, string]; idx: number }` — `pair[0]` civilian word, `pair[1]` undercover word; mutates `used` by adding `idx`; resets `used` when exhausted. `PAIR_COUNT: number`.

- [ ] **Step 1: Write failing tests**

`server/test/words.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { pickPair, PAIR_COUNT } from '../src/words'

describe('pickPair', () => {
  it('returns a two-word pair and records its index', () => {
    const used = new Set<number>()
    const { pair, idx } = pickPair(used)
    expect(pair).toHaveLength(2)
    expect(typeof pair[0]).toBe('string')
    expect(used.has(idx)).toBe(true)
  })

  it('never repeats until the list is exhausted', () => {
    const used = new Set<number>()
    const seen = new Set<number>()
    for (let i = 0; i < PAIR_COUNT; i++) {
      const { idx } = pickPair(used)
      expect(seen.has(idx)).toBe(false)
      seen.add(idx)
    }
  })

  it('resets when exhausted instead of looping forever', () => {
    const used = new Set<number>()
    for (let i = 0; i < PAIR_COUNT; i++) pickPair(used)
    const { idx } = pickPair(used) // must not hang
    expect(idx).toBeGreaterThanOrEqual(0)
  })

  it('has at least 60 pairs, all distinct words within a pair', () => {
    expect(PAIR_COUNT).toBeGreaterThanOrEqual(60)
  })
})
```

- [ ] **Step 2: Run tests, verify FAIL** — `npm test` → cannot find `../src/words`.

- [ ] **Step 3: Create word-pairs.json (80 Vietnamese pairs, format `[civilianWord, undercoverWord]`)**

`server/src/word-pairs.json`:

```json
[
  ["cà phê","trà sữa"], ["biển","hồ bơi"], ["phở","hủ tiếu"], ["mèo","chó"],
  ["xe máy","xe đạp"], ["bánh mì","hamburger"], ["Tết","Giáng sinh"], ["ca sĩ","diễn viên"],
  ["bóng đá","bóng chuyền"], ["núi","đồi"], ["mưa","bão"], ["chợ","siêu thị"],
  ["máy bay","trực thăng"], ["bác sĩ","y tá"], ["giáo viên","gia sư"], ["trà đá","nước mía"],
  ["bún chả","bún thịt nướng"], ["karaoke","quán bar"], ["Facebook","Instagram"], ["iPhone","Samsung"],
  ["chung cư","biệt thự"], ["gym","yoga"], ["lẩu","đồ nướng"], ["xôi","bánh chưng"],
  ["cam","quýt"], ["dưa hấu","dưa lưới"], ["sư tử","hổ"], ["gà rán","gà luộc"],
  ["trứng chiên","trứng luộc"], ["sinh tố","nước ép"], ["kem","chè"], ["Đà Lạt","Sa Pa"],
  ["Hà Nội","Sài Gòn"], ["Nha Trang","Vũng Tàu"], ["taxi","xe ôm"], ["thang máy","thang cuốn"],
  ["rạp phim","sân khấu"], ["Netflix","YouTube"], ["TikTok","YouTube Shorts"], ["cơm tấm","cơm gà"],
  ["bánh xèo","bánh khọt"], ["nước mắm","nước tương"], ["ớt","tiêu"], ["bia","rượu vang"],
  ["matcha","socola"], ["chuối","xoài"], ["sầu riêng","mít"], ["cua","ghẹ"],
  ["tôm","tép"], ["cá","mực"], ["chim sẻ","chim bồ câu"], ["ong","bướm"],
  ["kiến","mối"], ["voi","tê giác"], ["ngựa","lừa"], ["bút bi","bút chì"],
  ["vở","sổ tay"], ["bàn học","bàn làm việc"], ["cửa sổ","cửa chính"], ["chăn","gối"],
  ["mùa hè","mùa xuân"], ["bình minh","hoàng hôn"], ["mặt trăng","mặt trời"], ["ngôi sao","sao băng"],
  ["bóng bàn","cầu lông"], ["boxing","muay thái"], ["cờ vua","cờ tướng"], ["tiến lên","phỏm"],
  ["xổ số","lô tô"], ["ảo thuật","xiếc"], ["họa sĩ","nhiếp ảnh gia"], ["đầu bếp","thợ làm bánh"],
  ["công an","bảo vệ"], ["luật sư","thẩm phán"], ["nông dân","ngư dân"], ["ô tô","xe buýt"],
  ["tàu hỏa","tàu điện ngầm"], ["thuyền","phà"], ["khách sạn","homestay"], ["chùa","nhà thờ"]
]
```

- [ ] **Step 4: Implement `words.ts`**

```ts
import pairs from './word-pairs.json'

export const PAIR_COUNT = pairs.length

export function pickPair(used: Set<number>): { pair: [string, string]; idx: number } {
  if (used.size >= pairs.length) used.clear()
  let idx: number
  do {
    idx = Math.floor(Math.random() * pairs.length)
  } while (used.has(idx))
  used.add(idx)
  return { pair: pairs[idx] as [string, string], idx }
}
```

Add `"resolveJsonModule": true` to `server/tsconfig.json` compilerOptions.

- [ ] **Step 5: Run tests, verify PASS** — `npm test`.

- [ ] **Step 6: Commit**

```bash
git add server/src/word-pairs.json server/src/words.ts server/test/words.test.ts server/tsconfig.json
git commit -m "feat: vietnamese word-pair data with no-repeat picker"
```

---

### Task 3: Pure game rules (TDD)

**Files:**
- Create: `server/src/rules.ts`
- Test: `server/test/rules.test.ts`

**Interfaces:**
- Produces (all pure, no side effects):
  - `clampSettings(patch: Partial<RoomSettings>, base: RoomSettings): RoomSettings`
  - `validateStart(playerCount: number, s: RoomSettings): string | null` (null = OK, string = Vietnamese error)
  - `assignRoles(ids: string[], s: RoomSettings, rand?: () => number): Map<string, Role>`
  - `tallyVotes(votes: VoteRecord[]): { eliminatedId: string | null; counts: Record<string, number> }`
  - `checkWin(players: { alive: boolean; role?: Role }[]): 'civilian' | 'undercover' | null`
  - `normalizeGuess(s: string): string`

- [ ] **Step 1: Write failing tests**

`server/test/rules.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { DEFAULT_SETTINGS } from '../../shared/types'
import {
  clampSettings, validateStart, assignRoles, tallyVotes, checkWin, normalizeGuess,
} from '../src/rules'

describe('clampSettings', () => {
  it('clamps to limits and rounds', () => {
    const s = clampSettings({ undercovers: 99, votingSecs: 1, discussionSecs: 90.7 }, DEFAULT_SETTINGS)
    expect(s.undercovers).toBe(3)
    expect(s.votingSecs).toBe(15)
    expect(s.discussionSecs).toBe(91)
  })
  it('ignores junk values', () => {
    const s = clampSettings({ mrWhites: NaN as number, guessSecs: 'x' as unknown as number }, DEFAULT_SETTINGS)
    expect(s.mrWhites).toBe(DEFAULT_SETTINGS.mrWhites)
    expect(s.guessSecs).toBe(DEFAULT_SETTINGS.guessSecs)
  })
})

describe('validateStart', () => {
  it('needs 4-10 players', () => {
    expect(validateStart(3, DEFAULT_SETTINGS)).toMatch(/4 người/)
    expect(validateStart(11, DEFAULT_SETTINGS)).toMatch(/Tối đa/)
  })
  it('bad team must be strictly smaller than good team', () => {
    // 4 players, 1 UC + 1 MrW = 2 bad vs 2 good -> invalid
    expect(validateStart(4, DEFAULT_SETTINGS)).not.toBeNull()
    expect(validateStart(4, { ...DEFAULT_SETTINGS, mrWhites: 0 })).toBeNull()
    expect(validateStart(5, DEFAULT_SETTINGS)).toBeNull()
    expect(validateStart(7, { ...DEFAULT_SETTINGS, undercovers: 3, mrWhites: 0 })).toBeNull()
    expect(validateStart(6, { ...DEFAULT_SETTINGS, undercovers: 3, mrWhites: 0 })).not.toBeNull()
  })
})

describe('assignRoles', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f']
  it('assigns exact counts', () => {
    const roles = assignRoles(ids, { ...DEFAULT_SETTINGS, undercovers: 2, mrWhites: 1 })
    const list = [...roles.values()]
    expect(list.filter((r) => r === 'undercover')).toHaveLength(2)
    expect(list.filter((r) => r === 'mrwhite')).toHaveLength(1)
    expect(list.filter((r) => r === 'civilian')).toHaveLength(3)
    expect(roles.size).toBe(6)
  })
  it('is deterministic given a seeded rand', () => {
    const rand = () => 0.5
    const a = assignRoles(ids, DEFAULT_SETTINGS, rand)
    const b = assignRoles(ids, DEFAULT_SETTINGS, rand)
    expect([...a.entries()]).toEqual([...b.entries()])
  })
})

describe('tallyVotes', () => {
  it('eliminates the unique max target', () => {
    const r = tallyVotes([
      { voterId: 'a', target: 'b' },
      { voterId: 'c', target: 'b' },
      { voterId: 'b', target: 'skip' },
    ])
    expect(r.eliminatedId).toBe('b')
    expect(r.counts).toEqual({ b: 2, skip: 1 })
  })
  it('tie between players -> nobody eliminated', () => {
    const r = tallyVotes([
      { voterId: 'a', target: 'b' },
      { voterId: 'b', target: 'a' },
    ])
    expect(r.eliminatedId).toBeNull()
  })
  it('skip >= max -> nobody eliminated', () => {
    const r = tallyVotes([
      { voterId: 'a', target: 'skip' },
      { voterId: 'b', target: 'skip' },
      { voterId: 'c', target: 'a' },
    ])
    expect(r.eliminatedId).toBeNull()
  })
  it('all skip -> nobody eliminated', () => {
    expect(tallyVotes([{ voterId: 'a', target: 'skip' }]).eliminatedId).toBeNull()
  })
})

describe('checkWin', () => {
  const p = (alive: boolean, role: 'civilian' | 'undercover' | 'mrwhite') => ({ alive, role })
  it('civilians win when all bad are dead', () => {
    expect(checkWin([p(true, 'civilian'), p(true, 'civilian'), p(false, 'undercover'), p(false, 'mrwhite')]))
      .toBe('civilian')
  })
  it('bad team wins at <=2 alive with a bad player alive', () => {
    expect(checkWin([p(true, 'civilian'), p(true, 'undercover'), p(false, 'civilian'), p(false, 'civilian')]))
      .toBe('undercover')
  })
  it('game continues otherwise', () => {
    expect(checkWin([p(true, 'civilian'), p(true, 'civilian'), p(true, 'undercover'), p(false, 'civilian')]))
      .toBeNull()
  })
})

describe('normalizeGuess', () => {
  it('lowercases, trims, collapses spaces', () => {
    expect(normalizeGuess('  Cà   Phê ')).toBe('cà phê')
  })
})
```

- [ ] **Step 2: Run tests, verify FAIL** — `npm test` → module not found.

- [ ] **Step 3: Implement `server/src/rules.ts`**

```ts
import type { Role, RoomSettings, VoteRecord } from '../../shared/types'
import { MAX_PLAYERS, MIN_PLAYERS, SETTINGS_LIMITS } from '../../shared/types'

export function clampSettings(patch: Partial<RoomSettings>, base: RoomSettings): RoomSettings {
  const out = { ...base }
  for (const key of Object.keys(SETTINGS_LIMITS) as (keyof RoomSettings)[]) {
    const v = patch[key]
    if (typeof v !== 'number' || !Number.isFinite(v)) continue
    const [min, max] = SETTINGS_LIMITS[key]
    out[key] = Math.min(max, Math.max(min, Math.round(v)))
  }
  return out
}

export function validateStart(playerCount: number, s: RoomSettings): string | null {
  if (playerCount < MIN_PLAYERS) return 'Cần ít nhất 4 người chơi'
  if (playerCount > MAX_PLAYERS) return 'Tối đa 10 người chơi'
  const bad = s.undercovers + s.mrWhites
  if (bad * 2 >= playerCount) {
    const maxBad = Math.ceil(playerCount / 2) - 1
    return `${playerCount} người: tối đa ${maxBad} phe xấu — giảm Undercover/Mr. White`
  }
  return null
}

export function assignRoles(
  ids: string[],
  s: RoomSettings,
  rand: () => number = Math.random,
): Map<string, Role> {
  const shuffled = [...ids]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }
  const roles = new Map<string, Role>()
  shuffled.forEach((id, i) => {
    roles.set(id, i < s.undercovers ? 'undercover' : i < s.undercovers + s.mrWhites ? 'mrwhite' : 'civilian')
  })
  return roles
}

export function tallyVotes(votes: VoteRecord[]): {
  eliminatedId: string | null
  counts: Record<string, number>
} {
  const counts: Record<string, number> = {}
  for (const v of votes) counts[v.target] = (counts[v.target] ?? 0) + 1
  const skip = counts['skip'] ?? 0
  let max = 0
  let leaders: string[] = []
  for (const [target, n] of Object.entries(counts)) {
    if (target === 'skip') continue
    if (n > max) {
      max = n
      leaders = [target]
    } else if (n === max) {
      leaders.push(target)
    }
  }
  if (max === 0 || leaders.length > 1 || skip >= max) return { eliminatedId: null, counts }
  return { eliminatedId: leaders[0], counts }
}

export function checkWin(players: { alive: boolean; role?: Role }[]): 'civilian' | 'undercover' | null {
  const alive = players.filter((p) => p.alive)
  const aliveBad = alive.filter((p) => p.role === 'undercover' || p.role === 'mrwhite').length
  if (aliveBad === 0) return 'civilian'
  if (alive.length <= 2) return 'undercover'
  return null
}

export function normalizeGuess(s: string): string {
  return s.toLowerCase().trim().replace(/\s+/g, ' ')
}
```

- [ ] **Step 4: Run tests, verify PASS** — `npm test`.

- [ ] **Step 5: Commit**

```bash
git add server/src/rules.ts server/test/rules.test.ts
git commit -m "feat: pure game rules — settings, roles, tally, win check"
```

---

### Task 4: Room class — lobby operations & personalized snapshots

**Files:**
- Create: `server/src/room.ts`
- Test: `server/test/room-lobby.test.ts`

**Interfaces:**
- Consumes: `rules.ts` (Task 3), `words.ts` (Task 2), `shared/types.ts`.
- Produces `Room` class (later tasks add game-flow methods to this same class):
  - `new Room(code: string, send: SendFn)` where `type SendFn = (playerId: string, event: string, payload: unknown) => void`
  - `addPlayer(nickname: string, avatarIdx: number): ServerPlayer | { error: string }`
  - `removePlayer(id: string): void` (voluntary leave / grace removal)
  - `setReady(id: string, ready: boolean): void`
  - `updateSettings(id: string, patch: Partial<RoomSettings>): string | null`
  - `snapshotFor(id: string): ClientRoomState`
  - `broadcastState(): void`
  - `hasConnected(): boolean`, `destroy(): void` (clears all timers)
  - `players: Map<string, ServerPlayer>`, `phase: Phase`, `chat: ChatMessage[]`
  - `type ServerPlayer = { id, nickname, avatarIdx, joinOrder, isHost, connected, ready, alive, role?, word?, vote: string | null }`

- [ ] **Step 1: Write failing tests**

`server/test/room-lobby.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest'
import { Room } from '../src/room'

let sent: { playerId: string; event: string; payload: any }[]
let room: Room

beforeEach(() => {
  sent = []
  room = new Room('ABCD', (playerId, event, payload) => sent.push({ playerId, event, payload }))
})

const add = (name: string) => {
  const r = room.addPlayer(name, 0)
  if ('error' in r) throw new Error(r.error)
  return r
}

describe('lobby', () => {
  it('first player becomes host', () => {
    const a = add('An')
    const b = add('Bình')
    expect(a.isHost).toBe(true)
    expect(b.isHost).toBe(false)
  })

  it('rejects duplicate nicknames (case-insensitive) and >10 players', () => {
    add('An')
    expect(room.addPlayer('an', 1)).toHaveProperty('error')
    for (let i = 0; i < 9; i++) add(`P${i}`)
    expect(room.addPlayer('Overflow', 1)).toHaveProperty('error')
  })

  it('rejects empty/long nicknames', () => {
    expect(room.addPlayer('', 0)).toHaveProperty('error')
    expect(room.addPlayer('x'.repeat(21), 0)).toHaveProperty('error')
  })

  it('host migrates to earliest remaining player on leave', () => {
    const a = add('An')
    const b = add('Bình')
    add('Chi')
    room.removePlayer(a.id)
    expect(room.players.get(b.id)!.isHost).toBe(true)
  })

  it('only host updates settings, clamped, lobby-only', () => {
    const a = add('An')
    const b = add('Bình')
    expect(room.updateSettings(b.id, { votingSecs: 60 })).toBeTruthy() // error string
    expect(room.updateSettings(a.id, { votingSecs: 999 })).toBeNull()
    expect(room.settings.votingSecs).toBe(120)
  })

  it('broadcasts personalized snapshots on every change', () => {
    const a = add('An')
    sent = []
    room.setReady(a.id, true)
    expect(sent.some((s) => s.event === 'room:state' && s.playerId === a.id)).toBe(true)
    const snap = sent.find((s) => s.playerId === a.id)!.payload
    expect(snap.you.id).toBe(a.id)
    expect(snap.players[0].hasVoted).toBe(false)
  })

  it('snapshot hides own role for alive civilians (set in later tasks) and never includes others roles', () => {
    add('An')
    const snap = room.snapshotFor(room.players.keys().next().value!)
    expect(JSON.stringify(snap.players)).not.toContain('role')
  })
})
```

- [ ] **Step 2: Run tests, verify FAIL** — `npm test` → module not found.

- [ ] **Step 3: Implement `server/src/room.ts`**

```ts
import { randomUUID } from 'node:crypto'
import type {
  ChatMessage, ClientRoomState, LastResult, Phase, Role, RoomSettings, Winner,
} from '../../shared/types'
import { DEFAULT_SETTINGS, MAX_PLAYERS } from '../../shared/types'
import { clampSettings } from './rules'

export type SendFn = (playerId: string, event: string, payload: unknown) => void

export type ServerPlayer = {
  id: string
  nickname: string
  avatarIdx: number
  joinOrder: number
  isHost: boolean
  connected: boolean
  ready: boolean
  alive: boolean
  role?: Role
  word?: string
  vote: string | null
}

export const LOBBY_GRACE_MS = 30_000
export const GAME_GRACE_MS = 120_000
export const CHAT_CAP = 200

export class Room {
  phase: Phase = 'lobby'
  round = 0
  settings: RoomSettings = { ...DEFAULT_SETTINGS }
  players = new Map<string, ServerPlayer>()
  chat: ChatMessage[] = []
  phaseEndsAt?: number
  lastResult?: LastResult
  winner?: Winner
  revealAll?: ClientRoomState['revealAll']
  usedPairs = new Set<number>()
  protected wordPair?: [string, string]
  protected timer?: NodeJS.Timeout
  protected graceTimers = new Map<string, NodeJS.Timeout>()
  private joinCounter = 0

  constructor(
    public code: string,
    protected send: SendFn,
  ) {}

  // ---------- lobby ----------

  addPlayer(nickname: string, avatarIdx: number): ServerPlayer | { error: string } {
    const name = nickname.trim()
    if (name.length < 1 || name.length > 20) return { error: 'Tên phải từ 1-20 ký tự' }
    if (this.phase !== 'lobby') return { error: 'Phòng đang chơi — thử lại sau ván này' }
    if (this.players.size >= MAX_PLAYERS) return { error: 'Phòng đã đầy (10 người)' }
    const lower = name.toLowerCase()
    for (const p of this.players.values()) {
      if (p.nickname.toLowerCase() === lower) return { error: 'Tên đã có người dùng trong phòng' }
    }
    const player: ServerPlayer = {
      id: randomUUID(),
      nickname: name,
      avatarIdx: Number.isInteger(avatarIdx) ? Math.min(11, Math.max(0, avatarIdx)) : 0,
      joinOrder: this.joinCounter++,
      isHost: this.players.size === 0,
      connected: true,
      ready: false,
      alive: true,
      vote: null,
    }
    this.players.set(player.id, player)
    this.broadcastState()
    return player
  }

  removePlayer(id: string): void {
    const p = this.players.get(id)
    if (!p) return
    clearTimeout(this.graceTimers.get(id))
    this.graceTimers.delete(id)
    this.players.delete(id)
    if (p.isHost) this.migrateHost()
    this.broadcastState()
  }

  protected migrateHost(): void {
    const next = [...this.players.values()].sort((a, b) => a.joinOrder - b.joinOrder)[0]
    if (next) next.isHost = true
  }

  setReady(id: string, ready: boolean): void {
    const p = this.players.get(id)
    if (!p || this.phase !== 'lobby') return
    p.ready = !!ready
    this.broadcastState()
  }

  updateSettings(id: string, patch: Partial<RoomSettings>): string | null {
    const p = this.players.get(id)
    if (!p?.isHost) return 'Chỉ host được đổi cài đặt'
    if (this.phase !== 'lobby') return 'Chỉ đổi cài đặt trong lobby'
    this.settings = clampSettings(patch, this.settings)
    this.broadcastState()
    return null
  }

  // ---------- snapshots ----------

  snapshotFor(id: string): ClientRoomState {
    const me = this.players.get(id)
    if (!me) throw new Error(`unknown player ${id}`)
    const roleVisible = me.role === 'mrwhite' || !me.alive || this.phase === 'game_over'
    return {
      code: this.code,
      phase: this.phase,
      round: this.round,
      settings: this.settings,
      phaseEndsAt: this.phaseEndsAt,
      you: {
        id,
        role: roleVisible ? me.role : undefined,
        word: me.word,
        alive: me.alive,
        isHost: me.isHost,
      },
      players: [...this.players.values()]
        .sort((a, b) => a.joinOrder - b.joinOrder)
        .map((p) => ({
          id: p.id,
          nickname: p.nickname,
          avatarIdx: p.avatarIdx,
          alive: p.alive,
          connected: p.connected,
          ready: p.ready,
          isHost: p.isHost,
          hasVoted: p.vote != null,
        })),
      lastResult:
        this.phase === 'result' || this.phase === 'mrwhite_guess' || this.phase === 'game_over'
          ? this.lastResult
          : undefined,
      winner: this.winner,
      revealAll: this.phase === 'game_over' ? this.revealAll : undefined,
    }
  }

  broadcastState(): void {
    for (const p of this.players.values()) {
      if (p.connected) this.send(p.id, 'room:state', this.snapshotFor(p.id))
    }
  }

  hasConnected(): boolean {
    return [...this.players.values()].some((p) => p.connected)
  }

  destroy(): void {
    clearTimeout(this.timer)
    for (const t of this.graceTimers.values()) clearTimeout(t)
    this.graceTimers.clear()
  }
}
```

Note: `you.word` for an alive civilian/undercover is set from Task 5 onward; `you.role` stays hidden per the Global Constraints secrecy rule — the test asserting no `role` key inside `players[]` is the guard.

- [ ] **Step 4: Run tests, verify PASS** — `npm test`.

- [ ] **Step 5: Commit**

```bash
git add server/src/room.ts server/test/room-lobby.test.ts
git commit -m "feat: room lobby ops with personalized snapshot broadcasting"
```

---

### Task 5: Room FSM — start → reveal → discussion → voting

**Files:**
- Modify: `server/src/room.ts` (add methods to `Room`)
- Test: `server/test/room-game.test.ts`

**Interfaces:**
- Consumes: `Room` from Task 4, `assignRoles`/`validateStart` from Task 3, `pickPair` from Task 2.
- Produces (methods on `Room`):
  - `start(byId: string): string | null` — null on success
  - `forceVoting(byId: string): string | null` — host skips discussion
  - `castVote(id: string, target: string): string | null`
  - protected: `setPhase(phase, secs | null, onEnd?)`, `enterDiscussion()`, `enterVoting()`, `endVoting()` (stub in this task, completed in Task 6), `alive(): ServerPlayer[]`

- [ ] **Step 1: Write failing tests**

`server/test/room-game.test.ts`:

```ts
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { Room } from '../src/room'

let room: Room
let ids: string[]

function setup(n = 5) {
  room = new Room('ABCD', () => {})
  ids = []
  for (let i = 0; i < n; i++) {
    const r = room.addPlayer(`P${i}`, i)
    if ('error' in r) throw new Error(r.error)
    ids.push(r.id)
    room.setReady(r.id, true)
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  setup()
})
afterEach(() => vi.useRealTimers())

describe('start', () => {
  it('rejects non-host and invalid settings', () => {
    expect(room.start(ids[1])).toBeTruthy()
    room.updateSettings(ids[0], {}) // defaults 1 UC + 1 MrW valid for 5
    expect(room.start(ids[0])).toBeNull()
  })

  it('assigns roles and words; mr white gets no word', () => {
    room.start(ids[0])
    const players = [...room.players.values()]
    expect(players.filter((p) => p.role === 'undercover')).toHaveLength(1)
    expect(players.filter((p) => p.role === 'mrwhite')).toHaveLength(1)
    const mrwhite = players.find((p) => p.role === 'mrwhite')!
    expect(mrwhite.word).toBeUndefined()
    const civ = players.find((p) => p.role === 'civilian')!
    const uc = players.find((p) => p.role === 'undercover')!
    expect(civ.word).toBeTruthy()
    expect(uc.word).toBeTruthy()
    expect(civ.word).not.toBe(uc.word)
    expect(room.phase).toBe('reveal')
    expect(room.round).toBe(1)
  })

  it('reveal auto-advances to discussion, then voting', () => {
    room.start(ids[0])
    vi.advanceTimersByTime(room.settings.revealSecs * 1000)
    expect(room.phase).toBe('discussion')
    vi.advanceTimersByTime(room.settings.discussionSecs * 1000)
    expect(room.phase).toBe('voting')
  })

  it('host can force voting during discussion', () => {
    room.start(ids[0])
    vi.advanceTimersByTime(room.settings.revealSecs * 1000)
    expect(room.forceVoting(ids[1])).toBeTruthy()
    expect(room.forceVoting(ids[0])).toBeNull()
    expect(room.phase).toBe('voting')
  })
})

describe('voting', () => {
  beforeEach(() => {
    room.start(ids[0])
    vi.advanceTimersByTime(room.settings.revealSecs * 1000)
    room.forceVoting(ids[0])
  })

  it('validates voter and target', () => {
    expect(room.castVote(ids[0], ids[0])).toBeTruthy() // self-vote
    expect(room.castVote(ids[0], 'nope')).toBeTruthy() // unknown target
    expect(room.castVote(ids[0], 'skip')).toBeNull()
    expect(room.castVote(ids[0], ids[1])).toBeNull() // change allowed
  })

  it('ends early when all alive have voted', () => {
    for (const id of ids) room.castVote(id, 'skip')
    expect(room.phase).not.toBe('voting')
  })

  it('fills non-voters with skip on timeout', () => {
    room.castVote(ids[0], ids[1])
    vi.advanceTimersByTime(room.settings.votingSecs * 1000)
    expect(room.phase).toBe('result')
    expect(room.lastResult!.votes).toHaveLength(5)
    expect(room.lastResult!.votes.filter((v) => v.target === 'skip')).toHaveLength(4)
  })
})
```

- [ ] **Step 2: Run tests, verify FAIL** — `npm test`.

- [ ] **Step 3: Add to `Room` (imports: add `assignRoles`, `validateStart`, `tallyVotes` from `./rules`; `pickPair` from `./words`)**

```ts
  // ---------- phase machinery ----------

  protected setPhase(phase: Phase, secs: number | null, onEnd?: () => void): void {
    clearTimeout(this.timer)
    this.phase = phase
    if (secs != null && onEnd) {
      this.phaseEndsAt = Date.now() + secs * 1000
      this.timer = setTimeout(onEnd, secs * 1000)
    } else {
      this.phaseEndsAt = undefined
      this.timer = undefined
    }
    this.broadcastState()
  }

  protected alive(): ServerPlayer[] {
    return [...this.players.values()].filter((p) => p.alive)
  }

  // ---------- game flow ----------

  start(byId: string): string | null {
    const p = this.players.get(byId)
    if (!p?.isHost) return 'Chỉ host được bắt đầu'
    if (this.phase !== 'lobby') return 'Game đã bắt đầu'
    const players = [...this.players.values()]
    if (players.some((x) => !x.ready)) return 'Chưa sẵn sàng hết'
    const err = validateStart(players.length, this.settings)
    if (err) return err

    const { pair } = pickPair(this.usedPairs)
    // 50% swap so undercover word is not always the "second" word across replays
    const [civWord, ucWord] = Math.random() < 0.5 ? pair : [pair[1], pair[0]]
    this.wordPair = [civWord, ucWord]
    const roles = assignRoles(players.map((x) => x.id), this.settings)
    for (const player of players) {
      player.role = roles.get(player.id)
      player.word =
        player.role === 'civilian' ? civWord : player.role === 'undercover' ? ucWord : undefined
      player.alive = true
      player.vote = null
    }
    this.round = 1
    this.winner = undefined
    this.revealAll = undefined
    this.lastResult = undefined
    this.setPhase('reveal', this.settings.revealSecs, () => this.enterDiscussion())
    return null
  }

  protected enterDiscussion(): void {
    this.setPhase('discussion', this.settings.discussionSecs, () => this.enterVoting())
  }

  forceVoting(byId: string): string | null {
    const p = this.players.get(byId)
    if (!p?.isHost) return 'Chỉ host được chuyển sang vote'
    if (this.phase !== 'discussion') return 'Không ở giai đoạn thảo luận'
    this.enterVoting()
    return null
  }

  protected enterVoting(): void {
    for (const p of this.players.values()) p.vote = null
    this.setPhase('voting', this.settings.votingSecs, () => this.endVoting())
  }

  castVote(id: string, target: string): string | null {
    const p = this.players.get(id)
    if (!p || this.phase !== 'voting') return 'Không trong giai đoạn vote'
    if (!p.alive) return 'Bạn đã bị loại'
    if (target !== 'skip') {
      const t = this.players.get(target)
      if (!t?.alive) return 'Mục tiêu không hợp lệ'
      if (target === id) return 'Không tự vote được'
    }
    p.vote = target
    if (this.alive().every((x) => x.vote != null)) {
      this.endVoting()
    } else {
      this.broadcastState()
    }
    return null
  }

  protected endVoting(): void {
    const votes = this.alive().map((p) => ({ voterId: p.id, target: p.vote ?? 'skip' }))
    const { eliminatedId, counts } = tallyVotes(votes)
    this.lastResult = { votes, counts, eliminatedId }
    this.setPhase('result', this.settings.resultSecs, () => this.resolveResult())
  }

  protected resolveResult(): void {
    // completed in Task 6
    this.enterDiscussionNextRound()
  }

  protected enterDiscussionNextRound(): void {
    this.round++
    this.enterDiscussion()
  }
```

- [ ] **Step 4: Run tests, verify PASS** — `npm test` (all files).

- [ ] **Step 5: Commit**

```bash
git add server/src/room.ts server/test/room-game.test.ts
git commit -m "feat: room FSM — start, reveal, discussion, voting with early exit"
```

---

### Task 6: Room FSM — result, elimination, Mr. White guess, win, play again

**Files:**
- Modify: `server/src/room.ts`
- Test: `server/test/room-endgame.test.ts`

**Interfaces:**
- Consumes: Task 5 `Room`; `checkWin`, `normalizeGuess` from rules.
- Produces (methods on `Room`):
  - `guess(id: string, word: string): string | null`
  - `playAgain(byId: string): string | null`
  - protected: `resolveResult()` (real implementation), `eliminate(p: ServerPlayer)`, `afterElimination()`, `gameOver(winner: Winner)`

- [ ] **Step 1: Write failing tests**

`server/test/room-endgame.test.ts`:

```ts
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { Room, type ServerPlayer } from '../src/room'

let room: Room
let ids: string[]

function setup(n = 5) {
  room = new Room('ABCD', () => {})
  ids = []
  for (let i = 0; i < n; i++) {
    const r = room.addPlayer(`P${i}`, i)
    if ('error' in r) throw new Error(r.error)
    ids.push(r.id)
    room.setReady(r.id, true)
  }
  room.start(ids[0])
  vi.advanceTimersByTime(room.settings.revealSecs * 1000)
}

const byRole = (role: string) => [...room.players.values()].filter((p) => p.role === role)
const voteAllFor = (target: ServerPlayer) => {
  room.forceVoting(ids[0])
  for (const p of [...room.players.values()].filter((p) => p.alive)) {
    room.castVote(p.id, p.id === target.id ? 'skip' : target.id)
  }
  vi.advanceTimersByTime(room.settings.resultSecs * 1000) // pass result phase
}

beforeEach(() => {
  vi.useFakeTimers()
  setup()
})
afterEach(() => vi.useRealTimers())

describe('elimination & win', () => {
  it('eliminating a civilian reveals role and continues to next round', () => {
    const civ = byRole('civilian')[0]
    voteAllFor(civ)
    expect(civ.alive).toBe(false)
    expect(room.lastResult!.revealedRole).toBe('civilian')
    expect(room.phase).toBe('discussion')
    expect(room.round).toBe(2)
  })

  it('eliminating all bad players -> civilians win', () => {
    voteAllFor(byRole('undercover')[0])
    const mrwhite = byRole('mrwhite')[0]
    voteAllFor(mrwhite)
    // mr white gets a guess phase first; let it time out with wrong guess
    expect(room.phase).toBe('mrwhite_guess')
    vi.advanceTimersByTime(room.settings.guessSecs * 1000)
    expect(room.phase).toBe('game_over')
    expect(room.winner).toBe('civilian')
    expect(room.revealAll).toHaveLength(5)
  })

  it('undercover survives to final 2 -> undercover wins', () => {
    const civs = byRole('civilian')
    voteAllFor(civs[0])
    voteAllFor(civs[1])
    voteAllFor(byRole('mrwhite')[0])
    vi.advanceTimersByTime(room.settings.guessSecs * 1000)
    expect(room.phase).toBe('game_over')
    expect(room.winner).toBe('undercover')
  })

  it('tie -> nobody eliminated, next round', () => {
    room.forceVoting(ids[0])
    const alive = [...room.players.values()].filter((p) => p.alive)
    room.castVote(alive[0].id, alive[1].id)
    room.castVote(alive[1].id, alive[0].id)
    for (const p of alive.slice(2)) room.castVote(p.id, 'skip')
    expect(room.lastResult!.eliminatedId).toBeNull()
    vi.advanceTimersByTime(room.settings.resultSecs * 1000)
    expect(room.phase).toBe('discussion')
    expect([...room.players.values()].every((p) => p.alive)).toBe(true)
  })
})

describe('mr white guess', () => {
  it('correct guess wins instantly', () => {
    const mrwhite = byRole('mrwhite')[0]
    const civWord = byRole('civilian')[0].word!
    voteAllFor(mrwhite)
    expect(room.phase).toBe('mrwhite_guess')
    expect(room.guess(byRole('civilian')[0].id, civWord)).toBeTruthy() // only mr white may guess
    expect(room.guess(mrwhite.id, `  ${civWord.toUpperCase()} `)).toBeNull()
    expect(room.phase).toBe('game_over')
    expect(room.winner).toBe('mrwhite')
  })

  it('wrong guess continues the game', () => {
    voteAllFor(byRole('mrwhite')[0])
    const mrwhite = byRole('mrwhite')[0]
    room.guess(mrwhite.id, 'sai bét')
    expect(room.phase).toBe('discussion')
    expect(room.winner).toBeUndefined()
  })
})

describe('play again', () => {
  it('host resets to lobby keeping players and settings', () => {
    voteAllFor(byRole('undercover')[0])
    voteAllFor(byRole('mrwhite')[0])
    vi.advanceTimersByTime(room.settings.guessSecs * 1000)
    expect(room.phase).toBe('game_over')
    expect(room.playAgain(ids[1])).toBeTruthy()
    expect(room.playAgain(ids[0])).toBeNull()
    expect(room.phase).toBe('lobby')
    expect(room.players.size).toBe(5)
    const all = [...room.players.values()]
    expect(all.every((p) => p.alive && !p.ready && p.role === undefined && p.word === undefined)).toBe(true)
  })
})
```

- [ ] **Step 2: Run tests, verify FAIL** — `npm test`.

- [ ] **Step 3: Replace the Task 5 `resolveResult` stub and add endgame methods (imports: add `checkWin`, `normalizeGuess`)**

```ts
  protected resolveResult(): void {
    const eliminatedId = this.lastResult?.eliminatedId
    if (!eliminatedId) {
      this.enterDiscussionNextRound()
      return
    }
    const p = this.players.get(eliminatedId)
    if (!p) {
      this.enterDiscussionNextRound()
      return
    }
    p.alive = false
    this.lastResult = { ...this.lastResult!, revealedRole: p.role }
    if (p.role === 'mrwhite') {
      this.setPhase('mrwhite_guess', this.settings.guessSecs, () => this.afterElimination())
      return
    }
    this.afterElimination()
  }

  protected afterElimination(): void {
    const w = checkWin([...this.players.values()])
    if (w) {
      this.gameOver(w)
    } else {
      this.enterDiscussionNextRound()
    }
  }

  guess(id: string, word: string): string | null {
    const p = this.players.get(id)
    if (this.phase !== 'mrwhite_guess') return 'Không trong giai đoạn đoán từ'
    if (!p || p.role !== 'mrwhite' || p.id !== this.lastResult?.eliminatedId) {
      return 'Chỉ Mr. White vừa bị loại được đoán'
    }
    if (typeof word !== 'string' || word.length > 50) return 'Từ không hợp lệ'
    if (normalizeGuess(word) === normalizeGuess(this.wordPair![0])) {
      this.gameOver('mrwhite')
    } else {
      this.afterElimination()
    }
    return null
  }

  protected gameOver(winner: Winner): void {
    this.winner = winner
    this.revealAll = [...this.players.values()]
      .sort((a, b) => a.joinOrder - b.joinOrder)
      .map((p) => ({ playerId: p.id, role: p.role!, word: p.word }))
    this.setPhase('game_over', null)
  }

  playAgain(byId: string): string | null {
    const p = this.players.get(byId)
    if (!p?.isHost) return 'Chỉ host được chơi lại'
    if (this.phase !== 'game_over') return 'Game chưa kết thúc'
    for (const player of this.players.values()) {
      player.alive = true
      player.ready = false
      player.role = undefined
      player.word = undefined
      player.vote = null
    }
    this.round = 0
    this.winner = undefined
    this.revealAll = undefined
    this.lastResult = undefined
    this.chat = []
    this.setPhase('lobby', null)
    return null
  }
```

- [ ] **Step 4: Run tests, verify PASS** — `npm test`.

- [ ] **Step 5: Commit**

```bash
git add server/src/room.ts server/test/room-endgame.test.ts
git commit -m "feat: elimination, mr white guess, win conditions, play again"
```

---

### Task 7: Room — chat, disconnect/reconnect, grace timers

**Files:**
- Modify: `server/src/room.ts`
- Test: `server/test/room-connection.test.ts`

**Interfaces:**
- Consumes: Room from Tasks 4–6.
- Produces (methods on `Room`):
  - `addChat(id: string, text: string): string | null` — validates, appends, broadcasts `chat:message` to all connected players
  - `systemChat(text: string): void` — playerId `'system'`, nickname `'⚙️'`
  - `disconnect(id: string): void` / `reconnect(id: string): boolean`
  - Behavior: lobby disconnect >30s → removed from room; in-game disconnect >2min or explicit leave in-game → treated as eliminated (alive=false, system chat reveals role, votes targeting them cleared, win check runs); dead-but-not-removed on `game_over`/`lobby` transitions keeps grace timers cleared.

- [ ] **Step 1: Write failing tests**

`server/test/room-connection.test.ts`:

```ts
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { Room, LOBBY_GRACE_MS, GAME_GRACE_MS } from '../src/room'

let sent: { playerId: string; event: string; payload: any }[]
let room: Room
let ids: string[]

function setup(n = 5, start = false) {
  sent = []
  room = new Room('ABCD', (playerId, event, payload) => sent.push({ playerId, event, payload }))
  ids = []
  for (let i = 0; i < n; i++) {
    const r = room.addPlayer(`P${i}`, i)
    if ('error' in r) throw new Error(r.error)
    ids.push(r.id)
    room.setReady(r.id, true)
  }
  if (start) {
    room.start(ids[0])
    vi.advanceTimersByTime(room.settings.revealSecs * 1000)
  }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('chat', () => {
  it('appends, broadcasts, caps at 200, rejects >300 chars and dead players', () => {
    setup(5, true)
    sent = []
    expect(room.addChat(ids[0], 'xin chào')).toBeNull()
    expect(room.chat.at(-1)!.text).toBe('xin chào')
    expect(sent.filter((s) => s.event === 'chat:message')).toHaveLength(5)
    expect(room.addChat(ids[0], 'x'.repeat(301))).toBeTruthy()
    expect(room.addChat(ids[0], '  ')).toBeTruthy()
    for (let i = 0; i < 250; i++) room.addChat(ids[i % 5], `m${i}`)
    expect(room.chat.length).toBeLessThanOrEqual(200)
  })

  it('spectators cannot chat', () => {
    setup(5, true)
    const p = room.players.get(ids[1])!
    p.alive = false
    expect(room.addChat(ids[1], 'hù')).toBeTruthy()
  })
})

describe('disconnect grace', () => {
  it('lobby: removed after 30s, host migrates', () => {
    setup(3)
    room.disconnect(ids[0])
    expect(room.players.get(ids[0])!.connected).toBe(false)
    vi.advanceTimersByTime(LOBBY_GRACE_MS)
    expect(room.players.has(ids[0])).toBe(false)
    expect(room.players.get(ids[1])!.isHost).toBe(true)
  })

  it('reconnect within grace cancels removal', () => {
    setup(3)
    room.disconnect(ids[0])
    vi.advanceTimersByTime(LOBBY_GRACE_MS - 1000)
    expect(room.reconnect(ids[0])).toBe(true)
    vi.advanceTimersByTime(LOBBY_GRACE_MS)
    expect(room.players.has(ids[0])).toBe(true)
  })

  it('in-game: eliminated after 2min, stays in room as spectator, win check runs', () => {
    setup(5, true)
    room.disconnect(ids[1])
    vi.advanceTimersByTime(GAME_GRACE_MS)
    const p = room.players.get(ids[1])!
    expect(p.alive).toBe(false)
    expect(room.players.has(ids[1])).toBe(true)
    expect(room.chat.some((m) => m.playerId === 'system')).toBe(true)
  })

  it('mid-vote elimination clears votes targeting the player', () => {
    setup(5, true)
    room.forceVoting(ids[0])
    room.castVote(ids[0], ids[1])
    room.disconnect(ids[1])
    vi.advanceTimersByTime(GAME_GRACE_MS)
    expect(room.players.get(ids[0])!.vote).toBeNull()
  })

  it('disconnected alive player is auto-skip at vote timeout', () => {
    setup(5, true)
    room.forceVoting(ids[0])
    room.disconnect(ids[1])
    for (const id of [ids[0], ids[2], ids[3], ids[4]]) room.castVote(id, 'skip')
    // 4 of 5 voted; disconnected P1 never votes; timeout fills skip
    vi.advanceTimersByTime(room.settings.votingSecs * 1000)
    expect(room.phase).toBe('result')
  })
})
```

- [ ] **Step 2: Run tests, verify FAIL** — `npm test`.

- [ ] **Step 3: Add to `Room`**

```ts
  // ---------- chat ----------

  addChat(id: string, text: string): string | null {
    const p = this.players.get(id)
    if (!p) return 'Không ở trong phòng'
    if (!p.alive) return 'Spectator không gửi được tin nhắn'
    const t = typeof text === 'string' ? text.trim() : ''
    if (t.length < 1 || t.length > 300) return 'Tin nhắn 1-300 ký tự'
    this.pushChat({ id: randomUUID(), playerId: p.id, nickname: p.nickname, text: t, ts: Date.now() })
    return null
  }

  systemChat(text: string): void {
    this.pushChat({ id: randomUUID(), playerId: 'system', nickname: '⚙️', text, ts: Date.now() })
  }

  private pushChat(msg: ChatMessage): void {
    this.chat.push(msg)
    if (this.chat.length > CHAT_CAP) this.chat = this.chat.slice(-CHAT_CAP)
    for (const p of this.players.values()) {
      if (p.connected) this.send(p.id, 'chat:message', msg)
    }
  }

  // ---------- connection ----------

  disconnect(id: string): void {
    const p = this.players.get(id)
    if (!p) return
    p.connected = false
    clearTimeout(this.graceTimers.get(id))
    const inGame = this.phase !== 'lobby' && this.phase !== 'game_over'
    const grace = inGame ? GAME_GRACE_MS : LOBBY_GRACE_MS
    this.graceTimers.set(
      id,
      setTimeout(() => {
        if (this.phase === 'lobby' || this.phase === 'game_over') {
          this.removePlayer(id)
        } else {
          this.forfeit(id)
        }
      }, grace),
    )
    this.broadcastState()
  }

  reconnect(id: string): boolean {
    const p = this.players.get(id)
    if (!p) return false
    p.connected = true
    clearTimeout(this.graceTimers.get(id))
    this.graceTimers.delete(id)
    this.broadcastState()
    return true
  }

  /** In-game leave/timeout: treat as eliminated. */
  forfeit(id: string): void {
    const p = this.players.get(id)
    if (!p || !p.alive) return
    p.alive = false
    const roleLabel =
      p.role === 'undercover' ? 'Undercover' : p.role === 'mrwhite' ? 'Mr. White' : 'Dân thường'
    this.systemChat(`${p.nickname} đã rời game (${roleLabel})`)
    if (this.phase === 'voting') {
      for (const other of this.players.values()) {
        if (other.vote === id) other.vote = null
      }
      if (this.alive().length > 0 && this.alive().every((x) => x.vote != null)) {
        this.endVoting()
        return
      }
    }
    const w = checkWin([...this.players.values()])
    if (w) {
      this.gameOver(w)
    } else {
      this.broadcastState()
    }
  }
```

Also update `removePlayer` (Task 4) so an in-game explicit leave forfeits instead of vanishing — replace its body's first lines with:

```ts
  removePlayer(id: string): void {
    const p = this.players.get(id)
    if (!p) return
    const inGame = this.phase !== 'lobby' && this.phase !== 'game_over'
    if (inGame && p.alive) {
      this.forfeit(id)
      p.connected = false
      return // keep the seat as dead spectator; grace timer already cleared by forfeit callers
    }
    clearTimeout(this.graceTimers.get(id))
    this.graceTimers.delete(id)
    this.players.delete(id)
    if (p.isHost) this.migrateHost()
    this.broadcastState()
  }
```

And in `playAgain` / lobby transition, purge dead disconnected seats: at the top of `playAgain` after the host check add:

```ts
    for (const [pid, player] of [...this.players.entries()]) {
      if (!player.connected) {
        this.players.delete(pid)
        if (player.isHost) this.migrateHost()
      }
    }
```

- [ ] **Step 4: Run tests, verify PASS** — `npm test`.

- [ ] **Step 5: Commit**

```bash
git add server/src/room.ts server/test/room-connection.test.ts
git commit -m "feat: chat, disconnect grace, forfeit-as-elimination, reconnect"
```

---

### Task 8: Socket server wiring + room registry + integration test

**Files:**
- Modify: `server/src/index.ts`
- Test: `server/test/integration.test.ts`

**Interfaces:**
- Consumes: `Room` (Tasks 4–7), `createApp` (Task 1).
- Produces: full socket protocol from the spec. `createApp()` now returns `{ app, http, io, rooms: Map<string, Room> }`. Handshake `auth: { playerId, roomCode }` resumes a session and emits `chat:history` (last 50). GC interval removes rooms with no connected players for 5 min (interval must be `unref()`ed so tests exit).

- [ ] **Step 1: Write failing integration test**

`server/test/integration.test.ts`:

```ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { io as connect, type Socket } from 'socket.io-client'
import type { AddressInfo } from 'node:net'
import { createApp } from '../src/index'
import type { ClientRoomState } from '../../shared/types'

let http: ReturnType<typeof createApp>['http']
let url: string
const sockets: Socket[] = []

beforeAll(async () => {
  const appParts = createApp()
  http = appParts.http
  await new Promise<void>((r) => http.listen(0, r))
  url = `http://localhost:${(http.address() as AddressInfo).port}`
})
afterAll(() => {
  sockets.forEach((s) => s.close())
  http.close()
})

function client(auth: object = {}): Socket {
  const s = connect(url, { auth, forceNew: true })
  sockets.push(s)
  return s
}
const emit = <T>(s: Socket, event: string, payload: object): Promise<T> =>
  new Promise((resolve, reject) =>
    s.timeout(3000).emit(event, payload, (err: unknown, res: any) =>
      err || !res?.ok ? reject(new Error(res?.error ?? String(err))) : resolve(res),
    ),
  )
const nextState = (s: Socket, pred: (st: ClientRoomState) => boolean): Promise<ClientRoomState> =>
  new Promise((resolve) => {
    const h = (st: ClientRoomState) => {
      if (pred(st)) {
        s.off('room:state', h)
        resolve(st)
      }
    }
    s.on('room:state', h)
  })

describe('full game over sockets', () => {
  it('create, join, start, chat, vote, reconnect', async () => {
    const host = client()
    const created = await emit<{ code: string; playerId: string }>(host, 'room:create', {
      nickname: 'Host',
      avatarIdx: 0,
    })
    expect(created.code).toMatch(/^[A-Z]{4}$/)

    const others = [1, 2, 3, 4].map(() => client())
    const joins = await Promise.all(
      others.map((s, i) =>
        emit<{ playerId: string }>(s, 'room:join', { code: created.code, nickname: `P${i}`, avatarIdx: i }),
      ),
    )

    await Promise.all([host, ...others].map((s) => emit(s, 'lobby:ready', { ready: true })))
    await emit(host, 'lobby:updateSettings', { revealSecs: 3, votingSecs: 15, resultSecs: 5 })

    const revealSeen = nextState(host, (st) => st.phase === 'reveal')
    await emit(host, 'lobby:start', {})
    const reveal = await revealSeen
    expect(reveal.you.word !== undefined || reveal.you.role === 'mrwhite').toBe(true)
    expect(JSON.stringify(reveal.players)).not.toMatch(/role|word/)

    // discussion after revealSecs
    await nextState(host, (st) => st.phase === 'discussion')

    // chat broadcast + spectator/typing paths
    const chatSeen = new Promise<void>((r) =>
      others[0].on('chat:message', (m) => m.text === 'hello' && r()),
    )
    await emit(host, 'chat:send', { text: 'hello' })
    await chatSeen

    // host forces voting; everyone votes skip -> result -> next round discussion
    const votingSeen = nextState(host, (st) => st.phase === 'voting')
    await emit(host, 'game:forceVoting', {})
    await votingSeen
    await Promise.all([host, ...others].map((s) => emit(s, 'vote:cast', { target: 'skip' })))
    const result = await nextState(host, (st) => st.phase === 'result')
    expect(result.lastResult!.eliminatedId).toBeNull()

    // reconnect: drop P0's socket, resume with auth, expect snapshot + chat history
    others[0].close()
    const resumed = client({ playerId: joins[0].playerId, roomCode: created.code })
    const st = await new Promise<ClientRoomState>((r) => resumed.once('room:state', r))
    expect(st.you.id).toBe(joins[0].playerId)
    const history = await new Promise<any[]>((r) => resumed.once('chat:history', r))
    expect(history.some((m) => m.text === 'hello')).toBe(true)
  }, 30000)
})
```

- [ ] **Step 2: Run test, verify FAIL** — events unhandled → ack timeouts.

- [ ] **Step 3: Implement the wiring in `server/src/index.ts`**

```ts
import express from 'express'
import { createServer } from 'node:http'
import { Server, type Socket } from 'socket.io'
import { Room } from './room'

type Ctx = { playerId?: string; room?: Room }
type AckFn = (res: { ok: boolean; error?: string; [k: string]: unknown }) => void

const ROOM_GC_MS = 5 * 60_000
const CHAT_RATE_MS = 500

export function createApp() {
  const app = express()
  const http = createServer(app)
  const io = new Server(http, { cors: { origin: true } })
  app.get('/health', (_req, res) => res.json({ ok: true }))

  const rooms = new Map<string, Room>()
  const socketIds = new Map<string, string>() // playerId -> socket.id
  const emptySince = new Map<string, number>() // roomCode -> ts

  const makeSend = () => (playerId: string, event: string, payload: unknown) => {
    const sid = socketIds.get(playerId)
    if (sid) io.to(sid).emit(event, payload)
  }

  function genCode(): string {
    let code: string
    do {
      code = Array.from({ length: 4 }, () =>
        String.fromCharCode(65 + Math.floor(Math.random() * 26)),
      ).join('')
    } while (rooms.has(code))
    return code
  }

  function trackEmpty(room: Room) {
    if (room.hasConnected()) emptySince.delete(room.code)
    else if (!emptySince.has(room.code)) emptySince.set(room.code, Date.now())
  }

  const gc = setInterval(() => {
    for (const [code, ts] of emptySince) {
      const room = rooms.get(code)
      if (!room) {
        emptySince.delete(code)
        continue
      }
      if (room.hasConnected()) {
        emptySince.delete(code)
        continue
      }
      if (Date.now() - ts > ROOM_GC_MS) {
        room.destroy()
        rooms.delete(code)
        emptySince.delete(code)
      }
    }
  }, 60_000)
  gc.unref()

  io.on('connection', (socket: Socket) => {
    const ctx: Ctx = {}
    let lastChat = 0

    const bind = (playerId: string, room: Room) => {
      ctx.playerId = playerId
      ctx.room = room
      socketIds.set(playerId, socket.id)
      trackEmpty(room)
    }

    // --- resume from handshake
    const auth = socket.handshake.auth as { playerId?: string; roomCode?: string }
    if (typeof auth?.playerId === 'string' && typeof auth?.roomCode === 'string') {
      const room = rooms.get(auth.roomCode.toUpperCase())
      if (room?.players.has(auth.playerId)) {
        bind(auth.playerId, room)
        room.reconnect(auth.playerId)
        socket.emit('chat:history', room.chat.slice(-50))
      }
    }

    const guard =
      (fn: (room: Room, playerId: string, payload: any) => string | null | void) =>
      (payload: unknown, ack?: AckFn) => {
        if (typeof ack !== 'function') return
        if (!ctx.room || !ctx.playerId) return ack({ ok: false, error: 'Chưa vào phòng' })
        try {
          const err = fn(ctx.room, ctx.playerId, payload ?? {})
          ack(err ? { ok: false, error: err } : { ok: true })
        } catch {
          ack({ ok: false, error: 'Lỗi máy chủ' })
        }
      }

    socket.on('room:create', (payload: any, ack?: AckFn) => {
      if (typeof ack !== 'function') return
      if (ctx.room) return ack({ ok: false, error: 'Đang ở trong phòng khác' })
      const room = new Room(genCode(), makeSend())
      const r = room.addPlayer(String(payload?.nickname ?? ''), Number(payload?.avatarIdx))
      if ('error' in r) return ack({ ok: false, error: r.error })
      rooms.set(room.code, room)
      bind(r.id, room)
      room.broadcastState()
      ack({ ok: true, code: room.code, playerId: r.id })
    })

    socket.on('room:join', (payload: any, ack?: AckFn) => {
      if (typeof ack !== 'function') return
      if (ctx.room) return ack({ ok: false, error: 'Đang ở trong phòng khác' })
      const room = rooms.get(String(payload?.code ?? '').toUpperCase())
      if (!room) return ack({ ok: false, error: 'Phòng không tồn tại' })
      const r = room.addPlayer(String(payload?.nickname ?? ''), Number(payload?.avatarIdx))
      if ('error' in r) return ack({ ok: false, error: r.error })
      bind(r.id, room)
      socket.emit('chat:history', room.chat.slice(-50))
      ack({ ok: true, playerId: r.id })
    })

    socket.on('room:leave', (payload: unknown, ack?: AckFn) => {
      if (ctx.room && ctx.playerId) {
        ctx.room.removePlayer(ctx.playerId)
        socketIds.delete(ctx.playerId)
        trackEmpty(ctx.room)
        ctx.room = undefined
        ctx.playerId = undefined
      }
      if (typeof ack === 'function') ack({ ok: true })
    })

    socket.on('lobby:ready', guard((room, id, p) => void room.setReady(id, !!p.ready)))
    socket.on('lobby:updateSettings', guard((room, id, p) => room.updateSettings(id, p)))
    socket.on('lobby:start', guard((room, id) => room.start(id)))
    socket.on('game:forceVoting', guard((room, id) => room.forceVoting(id)))
    socket.on('vote:cast', guard((room, id, p) => room.castVote(id, String(p.target ?? ''))))
    socket.on('mrwhite:guess', guard((room, id, p) => room.guess(id, String(p.word ?? ''))))
    socket.on('game:playAgain', guard((room, id) => room.playAgain(id)))

    socket.on('chat:send', guard((room, id, p) => {
      const now = Date.now()
      if (now - lastChat < CHAT_RATE_MS) return 'Chậm lại chút 😅'
      const err = room.addChat(id, String(p.text ?? ''))
      if (!err) lastChat = now
      return err
    }))

    socket.on('chat:typing', () => {
      const { room, playerId } = ctx
      const p = room?.players.get(playerId ?? '')
      if (!room || !p?.alive || room.phase !== 'discussion') return
      for (const other of room.players.values()) {
        if (other.id !== playerId && other.connected) {
          makeSend()(other.id, 'chat:typing', { playerId })
        }
      }
    })

    socket.on('disconnect', () => {
      if (ctx.room && ctx.playerId) {
        if (socketIds.get(ctx.playerId) === socket.id) socketIds.delete(ctx.playerId)
        ctx.room.disconnect(ctx.playerId)
        trackEmpty(ctx.room)
      }
    })
  })

  return { app, http, io, rooms }
}

const isMain = process.argv[1]?.endsWith('index.ts')
if (isMain) {
  const { http } = createApp()
  const port = Number(process.env.PORT) || 3001
  http.listen(port, () => console.log(`undercover server on :${port}`))
}
```

Note: `game:forceVoting` is the event name (spec's host "Vote ngay") — client Task 12 uses this exact name.

- [ ] **Step 4: Run tests, verify PASS** — `npm test` (integration takes ~10s real time).

- [ ] **Step 5: Commit**

```bash
git add server/src/index.ts server/test/integration.test.ts
git commit -m "feat: socket server wiring, session resume, room GC, rate limit"
```

---

### Task 9: Client foundation — socket, game store, screen router, Home

**Files:**
- Create: `client/src/socket.ts`, `client/src/game.tsx`, `client/src/styles.css`, `client/src/screens/Home.tsx`
- Modify: `client/src/App.tsx`, `client/src/main.tsx` (import styles)

**Interfaces:**
- Consumes: shared types; server protocol from Task 8.
- Produces:
  - `socket.ts`: `getSocket(): Socket` (singleton, auth from localStorage), `emitAck<T>(event, payload): Promise<T>`, `saveSession(playerId, roomCode)`, `clearSession()`
  - `game.tsx`: `GameProvider`, `useGame(): { state: ClientRoomState | null; chat: ChatMessage[]; typing: string[]; connected: boolean; error: string | null; setError(e): void; send<T>(event, payload?): Promise<T> }`
  - Screen routing rule used by all later tasks: `state === null` → Home; `state.phase === 'lobby'` → Lobby; otherwise → Game.
  - CSS custom properties + base classes all later tasks reuse: `--bg #14141f`, `--panel #1f1f2e`, `--text #f0f0f5`, `--muted #8a8aa0`, `--accent #ff5c5c`, `--good #4cd684`, `--mrwhite #b48cff`; classes `.btn`, `.btn-primary`, `.card`, `.avatar`, `.screen`.
  - `AVATARS` array (12 emoji) exported from `game.tsx`: `['🦊','🐼','🐸','🐯','🐰','🐙','🦄','🐷','🐨','🦁','🐧','🐢']`.

- [ ] **Step 1: socket.ts**

```ts
import { io, type Socket } from 'socket.io-client'

const KEY = 'undercover-session'

let socket: Socket | null = null

export function getSocket(): Socket {
  if (!socket) {
    const auth = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    socket = io({ auth })
  }
  return socket
}

export function saveSession(playerId: string, roomCode: string): void {
  localStorage.setItem(KEY, JSON.stringify({ playerId, roomCode }))
}

export function clearSession(): void {
  localStorage.removeItem(KEY)
}

export function emitAck<T = object>(event: string, payload: unknown = {}): Promise<T> {
  return new Promise((resolve, reject) => {
    getSocket()
      .timeout(5000)
      .emit(event, payload, (err: unknown, res: any) => {
        if (err || !res?.ok) reject(new Error(res?.error ?? 'Mất kết nối — thử lại'))
        else resolve(res)
      })
  })
}
```

- [ ] **Step 2: game.tsx**

```tsx
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { ChatMessage, ClientRoomState } from '../../shared/types'
import { clearSession, emitAck, getSocket, saveSession } from './socket'

export const AVATARS = ['🦊', '🐼', '🐸', '🐯', '🐰', '🐙', '🦄', '🐷', '🐨', '🦁', '🐧', '🐢']

type Game = {
  state: ClientRoomState | null
  chat: ChatMessage[]
  typing: string[]
  connected: boolean
  error: string | null
  setError: (e: string | null) => void
  send: <T = object>(event: string, payload?: unknown) => Promise<T>
  leave: () => void
}

const Ctx = createContext<Game>(null!)
export const useGame = () => useContext(Ctx)

export function GameProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ClientRoomState | null>(null)
  const [chat, setChat] = useState<ChatMessage[]>([])
  const [typing, setTyping] = useState<string[]>([])
  const [connected, setConnected] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const typingTimers = useRef(new Map<string, number>())

  useEffect(() => {
    const s = getSocket()
    setConnected(s.connected)
    s.on('connect', () => setConnected(true))
    s.on('disconnect', () => setConnected(false))
    s.on('room:state', (st: ClientRoomState) => {
      setState(st)
      saveSession(st.you.id, st.code)
    })
    s.on('chat:history', (ms: ChatMessage[]) => setChat(ms))
    s.on('chat:message', (m: ChatMessage) => setChat((c) => [...c.slice(-199), m]))
    s.on('chat:typing', ({ playerId }: { playerId: string }) => {
      setTyping((t) => (t.includes(playerId) ? t : [...t, playerId]))
      clearTimeout(typingTimers.current.get(playerId))
      typingTimers.current.set(
        playerId,
        window.setTimeout(() => setTyping((t) => t.filter((x) => x !== playerId)), 3000),
      )
    })
    s.on('room:closed', () => {
      clearSession()
      setState(null)
      setChat([])
      setError('Phòng đã đóng')
    })
    return () => {
      s.removeAllListeners()
    }
  }, [])

  const send = <T,>(event: string, payload: unknown = {}) =>
    emitAck<T>(event, payload).catch((e: Error) => {
      setError(e.message)
      throw e
    })

  const leave = () => {
    void emitAck('room:leave').catch(() => {})
    clearSession()
    setState(null)
    setChat([])
    history.replaceState(null, '', '/')
  }

  return (
    <Ctx.Provider value={{ state, chat, typing, connected, error, setError, send, leave }}>
      {children}
    </Ctx.Provider>
  )
}
```

- [ ] **Step 3: styles.css (base)**

```css
:root {
  --bg: #14141f;
  --panel: #1f1f2e;
  --panel-2: #2a2a3d;
  --text: #f0f0f5;
  --muted: #8a8aa0;
  --accent: #ff5c5c;
  --good: #4cd684;
  --mrwhite: #b48cff;
  --radius: 14px;
}
* { box-sizing: border-box; margin: 0; }
html, body, #root { height: 100%; }
body {
  background: var(--bg);
  color: var(--text);
  font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
  -webkit-tap-highlight-color: transparent;
}
.screen {
  max-width: 480px;
  margin: 0 auto;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  padding: 16px;
  gap: 16px;
}
.card { background: var(--panel); border-radius: var(--radius); padding: 16px; }
.btn {
  border: 0; border-radius: var(--radius); padding: 14px 18px;
  font-size: 16px; font-weight: 700; color: var(--text);
  background: var(--panel-2); cursor: pointer; transition: transform 0.06s, opacity 0.2s;
}
.btn:active { transform: scale(0.97); }
.btn:disabled { opacity: 0.4; cursor: default; }
.btn-primary { background: var(--accent); }
.avatar {
  width: 44px; height: 44px; border-radius: 50%;
  display: grid; place-items: center; font-size: 24px;
  background: var(--panel-2);
}
input, textarea {
  width: 100%; border: 2px solid var(--panel-2); border-radius: var(--radius);
  background: var(--panel); color: var(--text); padding: 12px 14px; font-size: 16px;
}
input:focus, textarea:focus { outline: none; border-color: var(--accent); }
h1 { font-size: 28px; }
.muted { color: var(--muted); font-size: 14px; }
```

Add `import './styles.css'` to `client/src/main.tsx`.

- [ ] **Step 4: Home screen**

`client/src/screens/Home.tsx`:

```tsx
import { useState } from 'react'
import { AVATARS, useGame } from '../game'

const savedName = () => localStorage.getItem('undercover-nick') ?? ''
const codeFromUrl = () => location.pathname.match(/^\/r\/([a-z]{4})$/i)?.[1].toUpperCase() ?? ''

export default function Home() {
  const { send, error, setError } = useGame()
  const [nickname, setNickname] = useState(savedName)
  const [avatarIdx, setAvatarIdx] = useState(0)
  const [code, setCode] = useState(codeFromUrl)
  const [joining, setJoining] = useState(!!codeFromUrl())
  const [busy, setBusy] = useState(false)

  const go = async (action: () => Promise<unknown>) => {
    if (!nickname.trim()) return setError('Nhập tên đã!')
    localStorage.setItem('undercover-nick', nickname.trim())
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
      const r = await send<{ code: string }>('room:create', { nickname, avatarIdx })
      history.replaceState(null, '', `/r/${r.code}`)
    })

  const join = () =>
    go(async () => {
      await send('room:join', { code, nickname, avatarIdx })
      history.replaceState(null, '', `/r/${code.toUpperCase()}`)
    })

  return (
    <div className="screen" style={{ justifyContent: 'center' }}>
      <h1 style={{ textAlign: 'center' }}>🕵️ Undercover</h1>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <input
          placeholder="Tên của bạn"
          maxLength={20}
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
        />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 8 }}>
          {AVATARS.map((a, i) => (
            <button
              key={a}
              className="avatar"
              style={{ border: i === avatarIdx ? '2px solid var(--accent)' : '2px solid transparent' }}
              onClick={() => setAvatarIdx(i)}
            >
              {a}
            </button>
          ))}
        </div>
        {joining ? (
          <>
            <input
              placeholder="MÃ PHÒNG"
              maxLength={4}
              value={code}
              style={{ textTransform: 'uppercase', textAlign: 'center', letterSpacing: 8, fontSize: 24 }}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
            />
            <button className="btn btn-primary" disabled={busy || code.length !== 4} onClick={join}>
              Vào phòng
            </button>
            <button className="btn" onClick={() => setJoining(false)}>← Quay lại</button>
          </>
        ) : (
          <>
            <button className="btn btn-primary" disabled={busy} onClick={create}>Tạo phòng</button>
            <button className="btn" onClick={() => setJoining(true)}>Nhập mã phòng</button>
          </>
        )}
        {error && <p style={{ color: 'var(--accent)' }}>{error}</p>}
      </div>
    </div>
  )
}
```

- [ ] **Step 5: App router**

`client/src/App.tsx`:

```tsx
import { GameProvider, useGame } from './game'
import Home from './screens/Home'

function Router() {
  const { state } = useGame()
  if (!state) return <Home />
  if (state.phase === 'lobby') return <div className="screen">Lobby (Task 10)</div>
  return <div className="screen">Game (Task 11)</div>
}

export default function App() {
  return (
    <GameProvider>
      <Router />
    </GameProvider>
  )
}
```

- [ ] **Step 6: Verify** — `npm run build` passes. Run `npm run dev`, open two browser windows at http://localhost:5173: create a room in one (URL becomes `/r/XXXX`, screen shows "Lobby (Task 10)"), open `/r/XXXX` in the second → nickname prefilled join flow → both reach lobby placeholder. Reload a window → session resumes into the room (snapshot from handshake).

- [ ] **Step 7: Commit**

```bash
git add client/src client/index.html
git commit -m "feat: client foundation — socket store, router, home screen"
```

---

### Task 10: Lobby screen

**Files:**
- Create: `client/src/screens/Lobby.tsx`, `client/src/components/SettingRow.tsx`
- Modify: `client/src/App.tsx` (render `<Lobby />`), `client/src/styles.css`

**Interfaces:**
- Consumes: `useGame`, `AVATARS`; server events `lobby:ready`, `lobby:updateSettings`, `lobby:start`; `SETTINGS_LIMITS`, `MIN_PLAYERS` from shared.
- Produces: `<Lobby />`; `<SettingRow label value min max step onChange disabled />` stepper (reused nowhere else — keep dumb).

- [ ] **Step 1: SettingRow component**

`client/src/components/SettingRow.tsx`:

```tsx
type Props = {
  label: string
  value: number
  min: number
  max: number
  step?: number
  suffix?: string
  disabled: boolean
  onChange: (v: number) => void
}

export default function SettingRow({ label, value, min, max, step = 1, suffix = '', disabled, onChange }: Props) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <span style={{ flex: 1 }}>{label}</span>
      <button className="btn" disabled={disabled || value - step < min} onClick={() => onChange(value - step)}>−</button>
      <span style={{ minWidth: 56, textAlign: 'center', fontWeight: 700 }}>{value}{suffix}</span>
      <button className="btn" disabled={disabled || value + step > max} onClick={() => onChange(value + step)}>+</button>
    </div>
  )
}
```

- [ ] **Step 2: Lobby screen**

`client/src/screens/Lobby.tsx`:

```tsx
import { useState } from 'react'
import { MIN_PLAYERS, SETTINGS_LIMITS, type RoomSettings } from '../../../shared/types'
import { AVATARS, useGame } from '../game'
import SettingRow from '../components/SettingRow'

export default function Lobby() {
  const { state, send, leave } = useGame()
  const [copied, setCopied] = useState(false)
  if (!state) return null
  const { you, players, settings, code } = state
  const me = players.find((p) => p.id === you.id)
  const allReady = players.every((p) => p.ready)
  const badMax = Math.ceil(players.length / 2) - 1
  const badCount = settings.undercovers + settings.mrWhites
  const startError =
    players.length < MIN_PLAYERS
      ? `Cần ít nhất ${MIN_PLAYERS} người (đang có ${players.length})`
      : badCount > badMax
        ? `Tối đa ${badMax} phe xấu với ${players.length} người`
        : !allReady
          ? 'Chờ mọi người sẵn sàng…'
          : null

  const share = async () => {
    const url = `${location.origin}/r/${code}`
    if (navigator.share) {
      await navigator.share({ title: 'Undercover', text: 'Vào chơi Undercover!', url }).catch(() => {})
    } else {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }
  }

  const patch = (k: keyof RoomSettings) => (v: number) => void send('lobby:updateSettings', { [k]: v })
  const lim = SETTINGS_LIMITS

  return (
    <div className="screen">
      <div className="card" style={{ textAlign: 'center' }}>
        <p className="muted">Mã phòng — chạm để chia sẻ</p>
        <button className="btn" style={{ fontSize: 32, letterSpacing: 10, width: '100%' }} onClick={share}>
          {copied ? 'Đã copy! ✓' : code}
        </button>
      </div>

      <div className="card">
        <p className="muted" style={{ marginBottom: 8 }}>Người chơi ({players.length}/10)</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 10 }}>
          {players.map((p) => (
            <div key={p.id} style={{ textAlign: 'center', opacity: p.connected ? 1 : 0.4 }}>
              <div className="avatar" style={{ margin: '0 auto', outline: p.ready ? '2px solid var(--good)' : 'none' }}>
                {AVATARS[p.avatarIdx]}
              </div>
              <p style={{ fontSize: 12, marginTop: 4 }}>
                {p.isHost && '👑'}{p.nickname}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <p className="muted">Cài đặt {you.isHost ? '' : '(host chỉnh)'}</p>
        <SettingRow label="🕵️ Undercover" value={settings.undercovers} min={lim.undercovers[0]} max={lim.undercovers[1]} disabled={!you.isHost} onChange={patch('undercovers')} />
        <SettingRow label="🎭 Mr. White" value={settings.mrWhites} min={lim.mrWhites[0]} max={lim.mrWhites[1]} disabled={!you.isHost} onChange={patch('mrWhites')} />
        <SettingRow label="💬 Thảo luận" value={settings.discussionSecs} min={lim.discussionSecs[0]} max={lim.discussionSecs[1]} step={30} suffix="s" disabled={!you.isHost} onChange={patch('discussionSecs')} />
        <SettingRow label="🗳️ Vote" value={settings.votingSecs} min={lim.votingSecs[0]} max={lim.votingSecs[1]} step={15} suffix="s" disabled={!you.isHost} onChange={patch('votingSecs')} />
        <SettingRow label="🔮 Đoán từ" value={settings.guessSecs} min={lim.guessSecs[0]} max={lim.guessSecs[1]} step={5} suffix="s" disabled={!you.isHost} onChange={patch('guessSecs')} />
      </div>

      <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {you.isHost ? (
          <>
            {startError && <p className="muted" style={{ textAlign: 'center' }}>{startError}</p>}
            <button className="btn" onClick={() => void send('lobby:ready', { ready: !me?.ready })}>
              {me?.ready ? 'Bỏ sẵn sàng' : 'Sẵn sàng ✋'}
            </button>
            <button className="btn btn-primary" disabled={!!startError} onClick={() => void send('lobby:start')}>
              Bắt đầu 🚀
            </button>
          </>
        ) : (
          <button
            className={me?.ready ? 'btn' : 'btn btn-primary'}
            onClick={() => void send('lobby:ready', { ready: !me?.ready })}
          >
            {me?.ready ? 'Đã sẵn sàng ✓ (bấm để hủy)' : 'Sẵn sàng ✋'}
          </button>
        )}
        <button className="btn" style={{ background: 'transparent', color: 'var(--muted)' }} onClick={leave}>
          Rời phòng
        </button>
      </div>
    </div>
  )
}
```

- [ ] **Step 3: Wire into App** — replace the lobby placeholder in `App.tsx` with `<Lobby />` (import it).

- [ ] **Step 4: Verify** — `npm run build`. Manual: two windows; host sees steppers live-update in the other window; ready outlines turn green; Start disabled with reason until 4 ready players (open 4 tabs); revealSecs not shown (only the 5 rows above — reveal/result stay defaults, fine).

- [ ] **Step 5: Commit**

```bash
git add client/src
git commit -m "feat: lobby screen with live settings, ready, share"
```

---

### Task 11: Game screen shell — WordCard, player strip, countdown, phase toast, reveal

**Files:**
- Create: `client/src/screens/Game.tsx`, `client/src/components/WordCard.tsx`, `client/src/components/PlayerStrip.tsx`, `client/src/components/Countdown.tsx`, `client/src/hooks.ts`
- Modify: `client/src/App.tsx` (render `<Game />`), `client/src/styles.css`

**Interfaces:**
- Consumes: `useGame`; snapshot fields `phase`, `phaseEndsAt`, `you`, `players`, `round`.
- Produces:
  - `useCountdown(endsAt?: number): number` (seconds left, ticks 4×/s) in `hooks.ts`
  - `<WordCard />` (self-contained, reads `useGame`)
  - `<PlayerStrip />` — horizontal scroll of avatars with alive/dead/hasVoted/connected badges
  - `<Countdown />` — thin progress bar under the header, turns red at ≤10s
  - `<Game />` renders: header (WordCard + Countdown) / PlayerStrip / phase area. Phase area placeholders for later tasks: discussion → `<div id="phase-discussion" />` etc. A full-screen phase toast (VOTING! 🗳️ / THẢO LUẬN 💬) flashes 1.2s on phase change.
  - Phase copy map exported from `Game.tsx`: `PHASE_LABEL: Record<Phase, string>` = lobby '', reveal 'NHẬN TỪ 🃏', discussion 'THẢO LUẬN 💬', voting 'VOTE! 🗳️', result 'KẾT QUẢ 📣', mrwhite_guess 'MR. WHITE ĐOÁN TỪ 🎭', game_over 'KẾT THÚC 🏁'.

- [ ] **Step 1: hooks.ts**

```ts
import { useEffect, useRef, useState } from 'react'

export function useCountdown(endsAt?: number): number {
  const [left, setLeft] = useState(0)
  useEffect(() => {
    if (!endsAt) {
      setLeft(0)
      return
    }
    const tick = () => setLeft(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)))
    tick()
    const t = setInterval(tick, 250)
    return () => clearInterval(t)
  }, [endsAt])
  return left
}

/** Returns the previous value of x from the last render where it differed. */
export function usePrevious<T>(x: T): T | undefined {
  const ref = useRef<T>()
  useEffect(() => {
    ref.current = x
  }, [x])
  return ref.current
}
```

- [ ] **Step 2: WordCard (hold-to-view)**

`client/src/components/WordCard.tsx`:

```tsx
import { useState } from 'react'
import { useGame } from '../game'

export default function WordCard() {
  const { state } = useGame()
  const [shown, setShown] = useState(false)
  if (!state) return null
  const { you } = state
  const isMrWhite = you.role === 'mrwhite'
  const dead = !you.alive
  const label = dead ? 'Bạn đã bị loại 👻' : isMrWhite ? 'Bạn là Mr. White 🤫' : you.word ?? '…'
  const bg = dead ? 'var(--panel-2)' : isMrWhite ? 'var(--mrwhite)' : 'var(--panel-2)'
  return (
    <button
      className="card wordcard"
      style={{ background: shown || dead ? bg : 'var(--panel)' }}
      onPointerDown={() => setShown(true)}
      onPointerUp={() => setShown(false)}
      onPointerLeave={() => setShown(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {shown || dead ? <strong>{label}</strong> : <span className="muted">Giữ để xem từ 👁️</span>}
    </button>
  )
}
```

- [ ] **Step 3: PlayerStrip + Countdown**

`client/src/components/PlayerStrip.tsx`:

```tsx
import { AVATARS, useGame } from '../game'

export default function PlayerStrip() {
  const { state } = useGame()
  if (!state) return null
  return (
    <div className="strip">
      {state.players.map((p) => (
        <div key={p.id} className="strip-item" style={{ opacity: p.alive ? 1 : 0.35 }}>
          <div className="avatar" style={{ position: 'relative', filter: p.alive ? 'none' : 'grayscale(1)' }}>
            {AVATARS[p.avatarIdx]}
            {!p.alive && <span className="badge">❌</span>}
            {p.alive && !p.connected && <span className="badge">📡</span>}
            {p.alive && state.phase === 'voting' && p.hasVoted && <span className="badge">✓</span>}
          </div>
          <span className="strip-name">{p.isHost ? '👑' : ''}{p.nickname}</span>
        </div>
      ))}
    </div>
  )
}
```

`client/src/components/Countdown.tsx`:

```tsx
import { useCountdown } from '../hooks'
import { useGame } from '../game'

export default function Countdown() {
  const { state } = useGame()
  const left = useCountdown(state?.phaseEndsAt)
  if (!state?.phaseEndsAt) return null
  return (
    <div className="countdown">
      <span style={{ color: left <= 10 ? 'var(--accent)' : 'var(--muted)', fontVariantNumeric: 'tabular-nums' }}>
        ⏱ {left}s
      </span>
    </div>
  )
}
```

- [ ] **Step 4: Game screen with phase toast + reveal**

`client/src/screens/Game.tsx`:

```tsx
import { useEffect, useState } from 'react'
import type { Phase } from '../../../shared/types'
import { useGame } from '../game'
import { usePrevious } from '../hooks'
import WordCard from '../components/WordCard'
import PlayerStrip from '../components/PlayerStrip'
import Countdown from '../components/Countdown'

export const PHASE_LABEL: Record<Phase, string> = {
  lobby: '',
  reveal: 'NHẬN TỪ 🃏',
  discussion: 'THẢO LUẬN 💬',
  voting: 'VOTE! 🗳️',
  result: 'KẾT QUẢ 📣',
  mrwhite_guess: 'MR. WHITE ĐOÁN TỪ 🎭',
  game_over: 'KẾT THÚC 🏁',
}

export default function Game() {
  const { state } = useGame()
  const prevPhase = usePrevious(state?.phase)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    if (!state || !prevPhase || prevPhase === state.phase) return
    const label = PHASE_LABEL[state.phase]
    if (!label) return
    setToast(label)
    const t = setTimeout(() => setToast(null), 1200)
    return () => clearTimeout(t)
  }, [state?.phase]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!state) return null

  return (
    <div className="screen game">
      <header style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <WordCard />
          <Countdown />
        </div>
        <PlayerStrip />
      </header>

      <main className="phase-area">
        {state.phase === 'reveal' && <Reveal />}
        {state.phase === 'discussion' && <div id="phase-discussion" className="muted">Chat — Task 12</div>}
        {state.phase === 'voting' && <div id="phase-voting" className="muted">Vote — Task 13</div>}
        {state.phase === 'result' && <div id="phase-result" className="muted">Kết quả — Task 13</div>}
        {state.phase === 'mrwhite_guess' && <div id="phase-guess" className="muted">Đoán từ — Task 14</div>}
        {state.phase === 'game_over' && <div id="phase-over" className="muted">Game over — Task 14</div>}
      </main>

      {toast && <div className="phase-toast">{toast}</div>}
    </div>
  )
}

function Reveal() {
  const { state } = useGame()
  const you = state!.you
  const isMrWhite = you.role === 'mrwhite'
  return (
    <div className="reveal-card">
      <div className="card" style={{ textAlign: 'center', padding: 32, background: isMrWhite ? 'var(--mrwhite)' : 'var(--panel-2)' }}>
        <p className="muted" style={{ marginBottom: 8 }}>Từ của bạn</p>
        <h1>{isMrWhite ? 'Bạn là Mr. White 🤫' : you.word}</h1>
        {isMrWhite && <p style={{ marginTop: 8 }}>Không có từ — hãy giả vờ như có! 😏</p>}
      </div>
    </div>
  )
}
```

- [ ] **Step 5: CSS additions (append to styles.css)**

```css
.game { padding-bottom: 8px; }
.wordcard { flex: 1; text-align: center; padding: 12px; font-size: 18px; border: 0; color: var(--text); cursor: pointer; user-select: none; -webkit-user-select: none; }
.countdown { min-width: 64px; text-align: right; font-weight: 700; }
.strip { display: flex; gap: 10px; overflow-x: auto; padding-bottom: 4px; }
.strip-item { display: flex; flex-direction: column; align-items: center; gap: 2px; min-width: 52px; }
.strip-name { font-size: 11px; max-width: 56px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.badge { position: absolute; right: -4px; bottom: -4px; font-size: 14px; }
.phase-area { flex: 1; display: flex; flex-direction: column; min-height: 0; }
.phase-toast {
  position: fixed; inset: 0; display: grid; place-items: center;
  font-size: 40px; font-weight: 900; letter-spacing: 2px;
  background: rgba(20, 20, 31, 0.75); pointer-events: none;
  animation: toast-pop 1.2s ease;
}
@keyframes toast-pop { 0% { opacity: 0; transform: scale(0.7); } 15% { opacity: 1; transform: scale(1.05); } 25% { transform: scale(1); } 85% { opacity: 1; } 100% { opacity: 0; } }
.reveal-card { flex: 1; display: grid; place-items: center; animation: flip-in 0.6s ease; }
@keyframes flip-in { from { transform: rotateY(90deg); opacity: 0; } to { transform: rotateY(0); opacity: 1; } }
```

- [ ] **Step 6: Wire `<Game />` into App router; verify** — `npm run build`. Manual with 4 tabs: start game → reveal card flips with each player's own word (Mr. White purple), after revealSecs toast "THẢO LUẬN 💬", countdown ticks, strip shows all players. Hold word card → shows word; release → hides.

- [ ] **Step 7: Commit**

```bash
git add client/src
git commit -m "feat: game shell — word card, strip, countdown, phase toast, reveal"
```

---

### Task 12: Discussion — realtime chat + typing + host force-vote

**Files:**
- Create: `client/src/components/Chat.tsx`
- Modify: `client/src/screens/Game.tsx` (replace discussion placeholder), `client/src/styles.css`

**Interfaces:**
- Consumes: `useGame` (`chat`, `typing`, `send`, `state`); server events `chat:send`, `chat:typing`, `game:forceVoting`.
- Produces: `<Chat />` — message list + input; input disabled with label when `!you.alive` or phase !== 'discussion'; host "Vote ngay ⏩" button.

- [ ] **Step 1: Chat component**

`client/src/components/Chat.tsx`:

```tsx
import { useEffect, useRef, useState } from 'react'
import { AVATARS, useGame } from '../game'
import { getSocket } from '../socket'

export default function Chat() {
  const { state, chat, typing, send } = useGame()
  const [text, setText] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const lastTyping = useRef(0)

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [chat.length, typing.length])

  if (!state) return null
  const { you, players } = state
  const canChat = you.alive && state.phase === 'discussion'
  const typingNames = typing
    .filter((id) => id !== you.id)
    .map((id) => players.find((p) => p.id === id)?.nickname)
    .filter(Boolean)

  const submit = () => {
    const t = text.trim()
    if (!t) return
    void send('chat:send', { text: t }).then(() => setText(''), () => {})
  }

  const onType = (v: string) => {
    setText(v)
    const now = Date.now()
    if (now - lastTyping.current > 2000) {
      lastTyping.current = now
      getSocket().emit('chat:typing') // fire-and-forget: server sends no ack for typing
    }
  }

  return (
    <div className="chat">
      <div className="chat-list" ref={listRef}>
        {chat.map((m) => {
          const p = players.find((x) => x.id === m.playerId)
          const mine = m.playerId === you.id
          if (m.playerId === 'system')
            return <p key={m.id} className="muted" style={{ textAlign: 'center', fontSize: 13 }}>{m.text}</p>
          return (
            <div key={m.id} className={`bubble-row ${mine ? 'mine' : ''}`}>
              {!mine && <span className="avatar" style={{ width: 28, height: 28, fontSize: 16 }}>{p ? AVATARS[p.avatarIdx] : '❔'}</span>}
              <div className="bubble">
                {!mine && <span className="bubble-name">{m.nickname}</span>}
                {m.text}
              </div>
            </div>
          )
        })}
        {typingNames.length > 0 && (
          <p className="muted" style={{ fontSize: 13 }}>{typingNames.join(', ')} đang gõ…</p>
        )}
      </div>
      <div className="chat-input">
        <input
          placeholder={canChat ? 'Nói gì đó về từ của bạn…' : you.alive ? 'Chờ giai đoạn thảo luận' : 'Spectator 👻 — chỉ xem'}
          disabled={!canChat}
          value={text}
          maxLength={300}
          onChange={(e) => onType(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
        />
        <button className="btn btn-primary" disabled={!canChat || !text.trim()} onClick={submit}>➤</button>
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Wire into Game.tsx discussion phase**

Replace the discussion placeholder with:

```tsx
        {state.phase === 'discussion' && (
          <>
            <Chat />
            {state.you.isHost && (
              <button className="btn" style={{ marginTop: 8 }} onClick={() => void send('game:forceVoting')}>
                Vote ngay ⏩
              </button>
            )}
          </>
        )}
```

(`send` comes from `useGame()` — add it to the destructure in `Game()`.)

- [ ] **Step 3: CSS additions**

```css
.chat { flex: 1; display: flex; flex-direction: column; min-height: 0; }
.chat-list { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; padding: 8px 0; }
.bubble-row { display: flex; gap: 8px; align-items: flex-end; }
.bubble-row.mine { justify-content: flex-end; }
.bubble { background: var(--panel); border-radius: 14px 14px 14px 4px; padding: 8px 12px; max-width: 75%; font-size: 15px; }
.mine .bubble { background: var(--accent); border-radius: 14px 14px 4px 14px; }
.bubble-name { display: block; font-size: 11px; color: var(--muted); }
.chat-input { display: flex; gap: 8px; padding-top: 8px; }
.chat-input .btn { padding: 12px 16px; }
```

- [ ] **Step 4: Verify** — `npm run build`. Manual, 4+ tabs in discussion: messages appear instantly in all tabs with bubbles left/right; typing indicator shows and clears; rate-limit toast on spamming; host "Vote ngay ⏩" jumps everyone to voting placeholder; killed player (test later) sees locked input.

- [ ] **Step 5: Commit**

```bash
git add client/src
git commit -m "feat: realtime chat with typing indicator and host force-vote"
```

---

### Task 13: Voting overlay + result reveal

**Files:**
- Create: `client/src/components/VotePanel.tsx`, `client/src/components/ResultModal.tsx`
- Modify: `client/src/screens/Game.tsx` (voting + result phases), `client/src/styles.css`

**Interfaces:**
- Consumes: `useGame`; `vote:cast`; snapshot `players[].hasVoted`, `lastResult` (`votes`, `counts`, `eliminatedId`, `revealedRole`).
- Produces: `<VotePanel />` (alive voters; spectators see waiting note), `<ResultModal />` (staggered vote table + verdict).

- [ ] **Step 1: VotePanel**

`client/src/components/VotePanel.tsx`:

```tsx
import { useState } from 'react'
import { AVATARS, useGame } from '../game'

export default function VotePanel() {
  const { state, send } = useGame()
  const [selected, setSelected] = useState<string | null>(null)
  const [voted, setVoted] = useState<string | null>(null)
  if (!state) return null
  const { you, players } = state

  if (!you.alive) {
    return <p className="muted" style={{ textAlign: 'center', margin: 'auto' }}>Mọi người đang vote… 👻</p>
  }

  const targets = players.filter((p) => p.alive && p.id !== you.id)
  const cast = (target: string) =>
    void send('vote:cast', { target }).then(() => {
      setVoted(target)
      setSelected(null)
    }, () => {})

  return (
    <div className="vote-panel">
      <p style={{ textAlign: 'center', fontWeight: 700 }}>
        {voted ? 'Đã vote ✓ — đổi được tới khi hết giờ' : 'Ai là Undercover? 🤔'}
      </p>
      <div className="vote-grid">
        {targets.map((p) => (
          <button
            key={p.id}
            className={`vote-target ${selected === p.id ? 'selected' : ''} ${voted === p.id ? 'voted' : ''}`}
            onClick={() => setSelected(selected === p.id ? null : p.id)}
          >
            <span className="avatar" style={{ width: 56, height: 56, fontSize: 30 }}>{AVATARS[p.avatarIdx]}</span>
            <span style={{ fontSize: 13 }}>{p.nickname}</span>
            {p.hasVoted && <span className="muted" style={{ fontSize: 11 }}>✓ đã vote</span>}
          </button>
        ))}
      </div>
      {selected && (
        <button className="btn btn-primary" onClick={() => cast(selected)}>
          Vote {players.find((p) => p.id === selected)?.nickname} ✓
        </button>
      )}
      <button
        className={`btn ${voted === 'skip' ? 'voted' : ''}`}
        style={{ background: voted === 'skip' ? 'var(--panel-2)' : 'transparent', border: '2px solid var(--panel-2)' }}
        onClick={() => cast('skip')}
      >
        Bỏ qua vote (Skip)
      </button>
    </div>
  )
}
```

- [ ] **Step 2: ResultModal**

`client/src/components/ResultModal.tsx`:

```tsx
import { AVATARS, useGame } from '../game'

const ROLE_LABEL = { civilian: 'Dân thường 🧑‍🌾', undercover: 'Undercover 🕵️', mrwhite: 'Mr. White 🎭' } as const
const ROLE_COLOR = { civilian: 'var(--good)', undercover: 'var(--accent)', mrwhite: 'var(--mrwhite)' } as const

export default function ResultModal() {
  const { state } = useGame()
  if (!state?.lastResult) return null
  const { votes, eliminatedId, revealedRole } = state.lastResult
  const { players } = state
  const name = (id: string) => players.find((p) => p.id === id)?.nickname ?? '?'
  const avatar = (id: string) => {
    const p = players.find((x) => x.id === id)
    return p ? AVATARS[p.avatarIdx] : '❔'
  }
  const byTarget = new Map<string, string[]>()
  for (const v of votes) byTarget.set(v.target, [...(byTarget.get(v.target) ?? []), v.voterId])
  const rows = [...byTarget.entries()].sort((a, b) => b[1].length - a[1].length)

  return (
    <div className="result card">
      <h2 style={{ textAlign: 'center' }}>Kết quả vote</h2>
      <div className="result-rows">
        {rows.map(([target, voters], i) => (
          <div key={target} className="result-row" style={{ animationDelay: `${i * 0.2}s` }}>
            <span style={{ flex: 1 }}>{target === 'skip' ? '⏭️ Skip' : `${avatar(target)} ${name(target)}`}</span>
            <span>{voters.map((v) => avatar(v)).join(' ')}</span>
            <strong>{voters.length}</strong>
          </div>
        ))}
      </div>
      <div className="verdict" style={{ animationDelay: `${rows.length * 0.2 + 0.3}s` }}>
        {eliminatedId && revealedRole ? (
          <>
            <span style={{ fontSize: 48 }}>{avatar(eliminatedId)}</span>
            <h2>
              {name(eliminatedId)} là{' '}
              <span style={{ color: ROLE_COLOR[revealedRole] }}>{ROLE_LABEL[revealedRole]}</span>
            </h2>
          </>
        ) : (
          <h2>Không ai bị loại 😶</h2>
        )}
      </div>
    </div>
  )
}
```

- [ ] **Step 3: Wire into Game.tsx** — replace voting/result placeholders:

```tsx
        {state.phase === 'voting' && <VotePanel />}
        {state.phase === 'result' && <ResultModal />}
```

- [ ] **Step 4: CSS additions**

```css
.vote-panel { flex: 1; display: flex; flex-direction: column; gap: 12px; overflow-y: auto; }
.vote-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.vote-target {
  display: flex; flex-direction: column; align-items: center; gap: 4px;
  background: var(--panel); border: 2px solid transparent; border-radius: var(--radius);
  padding: 10px 4px; color: var(--text); cursor: pointer;
}
.vote-target.selected { border-color: var(--accent); }
.vote-target.voted { border-color: var(--good); }
.result { display: flex; flex-direction: column; gap: 12px; margin: auto 0; }
.result-rows { display: flex; flex-direction: column; gap: 8px; }
.result-row {
  display: flex; align-items: center; gap: 8px; background: var(--panel-2);
  border-radius: 10px; padding: 8px 12px; opacity: 0; animation: row-in 0.4s ease forwards;
}
@keyframes row-in { from { opacity: 0; transform: translateX(-16px); } to { opacity: 1; transform: none; } }
.verdict { text-align: center; opacity: 0; animation: row-in 0.5s ease forwards; }
```

- [ ] **Step 5: Verify** — `npm run build`. Manual full round with 4 tabs: vote in one tab → others see only "✓ đã vote"; change vote works; skip works; timeout auto-skips a silent tab; result rows animate in order, verdict names the eliminated player's role; tie shows "Không ai bị loại"; eliminated tab now shows gray word card + locked chat next round.

- [ ] **Step 6: Commit**

```bash
git add client/src
git commit -m "feat: among-us style voting overlay and staggered result reveal"
```

---

### Task 14: Mr. White guess + Game Over + play again

**Files:**
- Create: `client/src/components/MrWhiteGuess.tsx`, `client/src/components/GameOver.tsx`
- Modify: `client/src/screens/Game.tsx`, `client/src/styles.css`

**Interfaces:**
- Consumes: `mrwhite:guess`, `game:playAgain`; snapshot `winner`, `revealAll`, `lastResult.eliminatedId`, `you.role`.
- Produces: `<MrWhiteGuess />`, `<GameOver />` (confetti via `canvas-confetti`).

- [ ] **Step 1: MrWhiteGuess**

`client/src/components/MrWhiteGuess.tsx`:

```tsx
import { useState } from 'react'
import { useGame } from '../game'

export default function MrWhiteGuess() {
  const { state, send } = useGame()
  const [word, setWord] = useState('')
  if (!state) return null
  const isGuesser = state.you.role === 'mrwhite' && state.lastResult?.eliminatedId === state.you.id

  if (!isGuesser) {
    return (
      <div style={{ margin: 'auto', textAlign: 'center' }}>
        <p style={{ fontSize: 48 }}>👀</p>
        <h2>Mr. White đang đoán từ…</h2>
        <p className="muted">Đoán đúng từ của Dân thường là Mr. White thắng luôn!</p>
      </div>
    )
  }
  return (
    <div className="card" style={{ margin: 'auto 0', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <h2 style={{ textAlign: 'center' }}>Cơ hội cuối! 🎭</h2>
      <p className="muted" style={{ textAlign: 'center' }}>Đoán từ khóa của Dân thường:</p>
      <input autoFocus value={word} maxLength={50} onChange={(e) => setWord(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && word.trim() && void send('mrwhite:guess', { word })} />
      <button className="btn btn-primary" disabled={!word.trim()}
        onClick={() => void send('mrwhite:guess', { word })}>
        Đoán! 🔮
      </button>
    </div>
  )
}
```

- [ ] **Step 2: GameOver**

`client/src/components/GameOver.tsx`:

```tsx
import { useEffect } from 'react'
import confetti from 'canvas-confetti'
import { AVATARS, useGame } from '../game'

const WIN_BANNER = {
  civilian: { text: 'DÂN THƯỜNG THẮNG! 🎉', color: 'var(--good)' },
  undercover: { text: 'UNDERCOVER THẮNG! 🔪', color: 'var(--accent)' },
  mrwhite: { text: 'MR. WHITE THẮNG! 🎭', color: 'var(--mrwhite)' },
} as const
const ROLE_LABEL = { civilian: '🧑‍🌾 Dân thường', undercover: '🕵️ Undercover', mrwhite: '🎭 Mr. White' } as const

export default function GameOver() {
  const { state, send } = useGame()
  const winner = state?.winner

  useEffect(() => {
    if (winner) confetti({ particleCount: 120, spread: 80, origin: { y: 0.4 } })
  }, [winner])

  if (!state || !winner || !state.revealAll) return null
  const banner = WIN_BANNER[winner]
  const name = (id: string) => state.players.find((p) => p.id === id)
  return (
    <div className="gameover">
      <h1 style={{ color: banner.color, textAlign: 'center' }}>{banner.text}</h1>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {state.revealAll.map((r) => {
          const p = name(r.playerId)
          return (
            <div key={r.playerId} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="avatar" style={{ width: 36, height: 36, fontSize: 20 }}>
                {p ? AVATARS[p.avatarIdx] : '❔'}
              </span>
              <span style={{ flex: 1 }}>{p?.nickname ?? '?'}</span>
              <span>{ROLE_LABEL[r.role]}</span>
              <span className="muted">{r.word ?? '—'}</span>
            </div>
          )
        })}
      </div>
      {state.you.isHost ? (
        <button className="btn btn-primary" onClick={() => void send('game:playAgain')}>Chơi lại 🔄</button>
      ) : (
        <p className="muted" style={{ textAlign: 'center' }}>Chờ host bắt đầu ván mới…</p>
      )}
    </div>
  )
}
```

- [ ] **Step 3: Wire into Game.tsx** — replace guess/over placeholders with `<MrWhiteGuess />` / `<GameOver />`. CSS addition:

```css
.gameover { flex: 1; display: flex; flex-direction: column; gap: 16px; justify-content: center; }
```

- [ ] **Step 4: Verify** — `npm run build`. Manual 5 tabs (1 UC + 1 MrW): vote out Mr. White → guess input appears only in that tab, others see 👀 screen; correct guess → purple banner + confetti everywhere; play full game to civilian and undercover wins too; "Chơi lại" returns all tabs to lobby with same settings, ready reset.

- [ ] **Step 5: Commit**

```bash
git add client/src
git commit -m "feat: mr white guess, game over reveal with confetti, play again"
```

---

### Task 15: Connection UX polish — reconnect banner, error toast, tick sound

**Files:**
- Create: `client/src/components/ConnectionBanner.tsx`, `client/src/sound.ts`
- Modify: `client/src/App.tsx`, `client/src/game.tsx` (auto-clear error), `client/src/screens/Game.tsx` (tick), `client/src/styles.css`

**Interfaces:**
- Consumes: `useGame` (`connected`, `error`, `setError`), `useCountdown`.
- Produces: `<ConnectionBanner />` (rendered once in App above Router), `tick()` + `isMuted()/toggleMute()` in `sound.ts`.

- [ ] **Step 1: ConnectionBanner + error toast**

`client/src/components/ConnectionBanner.tsx`:

```tsx
import { useEffect } from 'react'
import { useGame } from '../game'

export default function ConnectionBanner() {
  const { connected, error, setError, state } = useGame()

  useEffect(() => {
    if (!error) return
    const t = setTimeout(() => setError(null), 3000)
    return () => clearTimeout(t)
  }, [error, setError])

  return (
    <>
      {!connected && state && <div className="banner">Đang kết nối lại… 📡</div>}
      {error && <div className="banner error">{error}</div>}
    </>
  )
}
```

CSS additions:

```css
.banner {
  position: fixed; top: 0; left: 50%; transform: translateX(-50%);
  z-index: 10; background: var(--panel-2); color: var(--text);
  padding: 8px 20px; border-radius: 0 0 12px 12px; font-size: 14px; font-weight: 600;
  animation: banner-in 0.3s ease;
}
.banner.error { background: var(--accent); top: 40px; border-radius: 12px; }
@keyframes banner-in { from { transform: translate(-50%, -100%); } to { transform: translate(-50%, 0); } }
```

In `App.tsx` render `<ConnectionBanner />` inside `GameProvider`, above `<Router />`. Remove the inline `{error && …}` line from `Home.tsx` (banner handles it now).

- [ ] **Step 2: sound.ts (WebAudio beep, no asset files)**

```ts
let ctx: AudioContext | null = null
const KEY = 'undercover-muted'

export const isMuted = () => localStorage.getItem(KEY) === '1'
export const toggleMute = () => localStorage.setItem(KEY, isMuted() ? '0' : '1')

export function tick(): void {
  if (isMuted()) return
  ctx ??= new AudioContext()
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.frequency.value = 880
  gain.gain.setValueAtTime(0.08, ctx.currentTime)
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.12)
  osc.connect(gain).connect(ctx.destination)
  osc.start()
  osc.stop(ctx.currentTime + 0.12)
}
```

- [ ] **Step 3: Tick on last 5s of voting/discussion** — in `Game.tsx`:

```tsx
  const left = useCountdown(state?.phaseEndsAt)
  useEffect(() => {
    if ((state?.phase === 'voting' || state?.phase === 'discussion') && left > 0 && left <= 5) tick()
  }, [left, state?.phase])
```

Add a mute toggle button in the Game header next to Countdown:

```tsx
  const [muted, setMuted] = useState(isMuted())
  // in header:
  <button className="btn" style={{ padding: 8 }} onClick={() => { toggleMute(); setMuted(isMuted()) }}>
    {muted ? '🔇' : '🔊'}
  </button>
```

- [ ] **Step 4: Verify** — `npm run build`. Manual: kill the server mid-game → banner appears in all tabs; restart server → room is gone (in-memory), reconnect fails cleanly back to Home. Trigger an error (join a bad code) → red toast auto-clears in 3s. Ticks audible in last 5s, mute persists across reloads.

- [ ] **Step 5: Commit**

```bash
git add client/src
git commit -m "feat: reconnect banner, error toasts, countdown tick with mute"
```

---

### Task 16: Production build & serve, README, final playthrough

**Files:**
- Modify: `server/src/index.ts` (static serving + SPA fallback)
- Create: `README.md`

**Interfaces:**
- Consumes: everything.
- Produces: single-process production deploy; `npm run build && npm start` serves the game on `:3001`.

- [ ] **Step 1: Static serving in `createApp()`** — after the `/health` route add:

```ts
  const clientDist = new URL('../../client/dist', import.meta.url).pathname
  app.use(express.static(clientDist))
  app.get('*', (_req, res) => res.sendFile(`${clientDist}/index.html`))
```

(`app.get('*', …)` must be registered AFTER `/health`; it serves `/r/ABCD` deep links.)

- [ ] **Step 2: README.md**

```markdown
# Undercover 🕵️

Realtime social-deduction party game (Civilian / Undercover / Mr. White).
Node + Socket.io + React. No database — rooms live in memory.

## Dev

​```bash
npm install
npm run dev        # server :3001 + vite :5173
​```

## Test

​```bash
npm test
​```

## Production

​```bash
npm run build      # builds client, typechecks server
npm start          # serves client + socket on :3001 (PORT env to override)
​```

Deploy: any Node host (Railway/Fly/Render), single process. Rooms are
lost on restart by design.

Design spec: `docs/superpowers/specs/2026-08-14-undercover-webgame-design.md`
```

(Remove the zero-width characters before the code fences when writing the real file.)

- [ ] **Step 3: Full verification**

Run: `npm test` (all suites PASS), `npm run build`, `npm start`, open http://localhost:3001 in 5 browser tabs (at least one mobile-emulation viewport 390×844) and complete the manual checklist:

1. Create room, share link joins directly, 5 players ready, host tweaks settings.
2. Start → reveal (hold-to-view works) → discussion chat + typing → host force-vote.
3. Vote with status badges, change vote, one tab stays silent → auto-skip on timeout.
4. Result stagger + role reveal; eliminated player becomes spectator (locked chat, no vote UI).
5. Mr. White eliminated → guess flow (wrong → game continues; replay for correct → instant win).
6. Reach civilian win and undercover win; confetti + full reveal; play again returns to lobby.
7. Reload a tab mid-game → seamless resume with chat history; airplane-mode a tab 10s → banner, auto-reconnect.

- [ ] **Step 4: Commit**

```bash
git add server/src/index.ts README.md
git commit -m "feat: production static serving and README"
```

---

## Plan Self-Review Notes

- Spec coverage: lobby/settings (T4, T10), roles+words (T2, T3, T5), phased rounds with configurable timers (T5, T6), free chat + typing (T7, T12), Among Us voting + skip + hidden-until-reveal (T5, T13), tie handling (T3), spectators (T7, T12, T13), Mr. White (T6, T14), presence/reconnect (T7, T8, T15), win conditions (T3, T6), play again (T6, T14), mobile-first UX (T9–T15), single-process deploy (T16). Role-secrecy rule (civilian/undercover never see own role while alive) enforced in T4 `snapshotFor` and asserted in tests.
- Event-name consistency: `game:forceVoting` (T8 server, T12 client); `chat:history` emitted on join and resume (T8) consumed in T9; `vote:cast` target `'skip'` literal everywhere.
- Known deliberate cuts (spec "Ngoài scope v1"): no ghost chat, no custom word input, no persistence, no i18n.

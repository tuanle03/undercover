# Turn-Based Describe & Bad-Team Cap (v2c) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let 6-player games run up to 3 bad players, and insert a turn-based `describing` phase where everyone types one sentence about their word in a server-assigned order before discussion (and the mic) opens.

**Architecture:** Both changes are server-authoritative. The cap is one formula in `validateStart`. The describing phase is a new FSM state between `reveal` and `discussion` with a per-turn timer, a shuffled turn order and a per-round description map, all exposed through the existing snapshot; the client only renders what the snapshot says and submits one new event.

**Tech Stack:** Existing stack (Node + TS + Socket.io, Vite + React, vitest). No new dependencies.

**Spec:** `docs/superpowers/specs/2026-08-14-turn-based-describe-v2c-design.md` — read it first. v1 rules, v2a scene and v2b voice specs remain in force.

## Global Constraints

- Branch: `feature/describe-phase-v2c` off `main`. Repo root `/Users/tuanle/projects/undercover`; all commands run from there.
- No new npm dependencies. Strict TS build (`npm run build`) and both test suites (`npm test` — server + client) must stay green after every task.
- Bad-team cap: `bad = undercovers + mrWhites`; valid when `bad >= 1`, `bad <= floor(playerCount / 2)`, and `playerCount - bad >= 1`. 6 players → max 3 bad. Per-type limits unchanged (undercovers 1–3, mrWhites 0–2).
- Win conditions are UNCHANGED from v1 — no parity rule.
- Phase order: round 1 runs `reveal → describing → discussion`; later rounds run `describing → discussion` (no second reveal).
- `describing`: turn order shuffled every round, alive players only; one timer per turn of `settings.describeSecs` (default 30, limits 10–120); a turn that times out stores `''` (skipped).
- `describe:submit` validation: phase is `describing`, sender is exactly `turnOrder[turnIndex]`, sender alive, trimmed text 1–120 chars, not already submitted this round. Otherwise ack a Vietnamese error and change nothing.
- Mic: entering `describing` forces `micOn = false` for everyone; `voice:mic {on:true}` is rejected while phase is `reveal` or `describing` with "Chờ tới phần thảo luận". Discussion re-opens it (players press the button themselves — never auto-on).
- Text chat stays locked during `describing` (v1 rule already limits chat to `discussion`; do not loosen it).
- Descriptions persist for the whole round — they must still be readable during `discussion` and `voting` — and reset when a new `describing` starts.
- Vietnamese UI copy; code, comments and commits in English.

---

### Task 1: Server — new bad-team cap formula

**Files:**
- Modify: `server/src/rules.ts`
- Test: `server/test/rules.test.ts`

**Interfaces:**
- Consumes: `MIN_PLAYERS`, `MAX_PLAYERS`, `RoomSettings` from `shared/types`.
- Produces: `validateStart(playerCount: number, s: RoomSettings): string | null` with the new cap (same signature, new rule). Later tasks and the Lobby UI rely on the cap being `floor(playerCount / 2)`.

- [ ] **Step 1: Write the failing tests**

Add to `server/test/rules.test.ts` (keep the existing `describe('validateStart')` block; append these cases inside it):

```ts
  it('allows up to floor(n/2) bad players', () => {
    expect(validateStart(6, { ...DEFAULT_SETTINGS, undercovers: 3, mrWhites: 0 })).toBeNull()
    expect(validateStart(6, { ...DEFAULT_SETTINGS, undercovers: 2, mrWhites: 1 })).toBeNull()
    expect(validateStart(4, { ...DEFAULT_SETTINGS, undercovers: 1, mrWhites: 1 })).toBeNull()
    expect(validateStart(10, { ...DEFAULT_SETTINGS, undercovers: 3, mrWhites: 2 })).toBeNull()
  })

  it('rejects more than floor(n/2) bad players', () => {
    expect(validateStart(5, { ...DEFAULT_SETTINGS, undercovers: 3, mrWhites: 0 })).toMatch(/tối đa 2/)
    expect(validateStart(7, { ...DEFAULT_SETTINGS, undercovers: 3, mrWhites: 2 })).toMatch(/tối đa 3/)
  })

  it('rejects a game with no bad player at all', () => {
    expect(validateStart(6, { ...DEFAULT_SETTINGS, undercovers: 0, mrWhites: 0 })).toBeTruthy()
  })
```

The existing case that asserts `validateStart(4, DEFAULT_SETTINGS)` is non-null (4 players, 1 UC + 1 MrW = 2 bad) now becomes VALID under the new cap — delete that single assertion line and leave the rest of that test untouched.

- [ ] **Step 2: Run tests, verify FAIL**

Run: `npm test -w server`
Expected: FAIL — the 6-player/3-bad case still returns the old "tối đa 2 phe xấu" string.

- [ ] **Step 3: Implement** — replace the cap block in `server/src/rules.ts`:

```ts
export function validateStart(playerCount: number, s: RoomSettings): string | null {
  if (playerCount < MIN_PLAYERS) return 'Cần ít nhất 4 người chơi'
  if (playerCount > MAX_PLAYERS) return 'Tối đa 10 người chơi'
  const bad = s.undercovers + s.mrWhites
  if (bad < 1) return 'Cần ít nhất 1 phe xấu'
  const maxBad = Math.floor(playerCount / 2)
  if (bad > maxBad || playerCount - bad < 1) {
    return `${playerCount} người: tối đa ${maxBad} phe xấu — giảm Undercover/Mr. White`
  }
  return null
}
```

- [ ] **Step 4: Run tests, verify PASS**

Run: `npm test`
Expected: all server + client suites pass.

- [ ] **Step 5: Commit**

```bash
git add server/src/rules.ts server/test/rules.test.ts
git commit -m "feat: allow up to half the room to be bad players"
```

---

### Task 2: Server — shuffle helper and describing state

**Files:**
- Modify: `shared/types.ts`, `server/src/rules.ts`, `server/src/room.ts`
- Test: `server/test/describe-turns.test.ts`

**Interfaces:**
- Consumes: `validateStart` (Task 1), existing `Room` (`setPhase`, `alive()`, `broadcastState`, `snapshotFor`).
- Produces:
  - `Phase` gains `'describing'`
  - `RoomSettings.describeSecs: number` (default 30, limits `[10, 120]`)
  - `ClientRoomState.turnOrder?: string[]`, `turnIndex?: number`, `descriptions?: Record<string, string>`
  - `shuffleOrder(ids: string[], rand?: () => number): string[]` in `server/src/rules.ts`
  - `Room.turnOrder: string[]`, `Room.turnIndex: number`, `Room.descriptions: Record<string, string>`
  - `Room.submitDescription(id: string, text: string): string | null`
  - protected `Room.enterDescribing()`, `Room.nextTurn()`

- [ ] **Step 1: Write the failing tests**

`server/test/describe-turns.test.ts`:

```ts
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { Room } from '../src/room'
import { shuffleOrder } from '../src/rules'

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
  room.updateSettings(ids[0], { mrWhites: 0 })
  room.start(ids[0])
  vi.advanceTimersByTime(room.settings.revealSecs * 1000)
}

const current = () => room.turnOrder[room.turnIndex]

beforeEach(() => {
  vi.useFakeTimers()
  setup()
})
afterEach(() => vi.useRealTimers())

describe('shuffleOrder', () => {
  it('keeps every id exactly once', () => {
    const out = shuffleOrder(['a', 'b', 'c', 'd'], () => 0.5)
    expect([...out].sort()).toEqual(['a', 'b', 'c', 'd'])
  })

  it('is deterministic for a fixed rand and does not mutate the input', () => {
    const input = ['a', 'b', 'c', 'd']
    const a = shuffleOrder(input, () => 0.42)
    const b = shuffleOrder(input, () => 0.42)
    expect(a).toEqual(b)
    expect(input).toEqual(['a', 'b', 'c', 'd'])
  })
})

describe('describing phase', () => {
  it('follows reveal and lists every living player once', () => {
    expect(room.phase).toBe('describing')
    expect([...room.turnOrder].sort()).toEqual([...ids].sort())
    expect(room.turnIndex).toBe(0)
    expect(room.descriptions).toEqual({})
  })

  it('forces every mic off on entry and rejects turning one on', () => {
    expect([...room.players.values()].every((p) => p.micOn === false)).toBe(true)
    expect(room.setMic(ids[0], true)).toBeTruthy()
    expect(room.players.get(ids[0])!.micOn).toBe(false)
  })

  it('accepts a submission only from the player whose turn it is', () => {
    const other = ids.find((id) => id !== current())!
    expect(room.submitDescription(other, 'sai lượt')).toBeTruthy()
    expect(room.submitDescription(current(), '  Nó màu xanh  ')).toBeNull()
    expect(room.descriptions[room.turnOrder[0]]).toBe('Nó màu xanh')
    expect(room.turnIndex).toBe(1)
  })

  it('rejects empty and over-long text', () => {
    expect(room.submitDescription(current(), '   ')).toBeTruthy()
    expect(room.submitDescription(current(), 'x'.repeat(121))).toBeTruthy()
    expect(room.turnIndex).toBe(0)
  })

  it('rejects a second submission from the same player in one round', () => {
    const first = current()
    expect(room.submitDescription(first, 'lần một')).toBeNull()
    expect(room.submitDescription(first, 'lần hai')).toBeTruthy()
  })

  it('skips a turn that runs out of time', () => {
    const first = current()
    vi.advanceTimersByTime(room.settings.describeSecs * 1000)
    expect(room.descriptions[first]).toBe('')
    expect(room.turnIndex).toBe(1)
    expect(room.phase).toBe('describing')
  })

  it('enters discussion once the last player has described', () => {
    for (let i = 0; i < ids.length; i++) room.submitDescription(current(), `mô tả ${i}`)
    expect(room.phase).toBe('discussion')
    expect(Object.keys(room.descriptions)).toHaveLength(ids.length)
  })

  it('keeps descriptions readable through discussion and voting', () => {
    for (let i = 0; i < ids.length; i++) room.submitDescription(current(), `mô tả ${i}`)
    room.forceVoting(ids[0])
    expect(room.phase).toBe('voting')
    const snap = room.snapshotFor(ids[1])
    expect(Object.keys(snap.descriptions ?? {})).toHaveLength(ids.length)
  })

  it('allows the mic again in discussion', () => {
    for (let i = 0; i < ids.length; i++) room.submitDescription(current(), `mô tả ${i}`)
    expect(room.setMic(ids[0], true)).toBeNull()
    expect(room.players.get(ids[0])!.micOn).toBe(true)
  })

  it('skips the turn immediately when the current player forfeits', () => {
    const first = current()
    room.forfeit(first)
    expect(room.descriptions[first]).toBe('')
    expect(room.turnOrder[room.turnIndex]).not.toBe(first)
  })

  it('reshuffles and resets descriptions on the next round, excluding the dead', () => {
    for (let i = 0; i < ids.length; i++) room.submitDescription(current(), `mô tả ${i}`)
    room.forceVoting(ids[0])
    const victim = room.turnOrder[0]
    for (const p of [...room.players.values()].filter((p) => p.alive)) {
      room.castVote(p.id, p.id === victim ? 'skip' : victim)
    }
    vi.advanceTimersByTime(room.settings.resultSecs * 1000)
    expect(room.phase).toBe('describing')
    expect(room.round).toBe(2)
    expect(room.descriptions).toEqual({})
    expect(room.turnOrder).not.toContain(victim)
    expect(room.turnOrder).toHaveLength(ids.length - 1)
  })

  it('exposes turn state in snapshots', () => {
    const snap = room.snapshotFor(ids[0])
    expect(snap.turnOrder).toHaveLength(ids.length)
    expect(snap.turnIndex).toBe(0)
    expect(snap.descriptions).toEqual({})
  })
})
```

- [ ] **Step 2: Run tests, verify FAIL**

Run: `npm test -w server`
Expected: FAIL — `shuffleOrder` is not exported, `room.turnOrder` is undefined, phase after reveal is still `discussion`.

- [ ] **Step 3: Implement the shared types**

In `shared/types.ts`:
- add `'describing'` to the `Phase` union, between `'reveal'` and `'discussion'`.
- add `describeSecs: number` to `RoomSettings`.
- add `describeSecs: 30,` to `DEFAULT_SETTINGS`.
- add `describeSecs: [10, 120],` to `SETTINGS_LIMITS`.
- add to `ClientRoomState`, right after `weather`:

```ts
  turnOrder?: string[]
  turnIndex?: number
  descriptions?: Record<string, string>
```

- [ ] **Step 4: Implement `shuffleOrder` in `server/src/rules.ts`**

```ts
/** Fisher-Yates on a copy; `rand` is injectable so tests can be deterministic. */
export function shuffleOrder(ids: string[], rand: () => number = Math.random): string[] {
  const out = [...ids]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}
```

- [ ] **Step 5: Implement the room state and phase**

In `server/src/room.ts`:

Import `shuffleOrder` from `./rules` (add it to the existing import list).

Add the fields next to the other room state (near `lastResult`):

```ts
  turnOrder: string[] = []
  turnIndex = 0
  descriptions: Record<string, string> = {}
```

Replace the `reveal` transition inside `start()` so it leads into describing:

```ts
    this.setPhase('reveal', this.settings.revealSecs, () => this.enterDescribing())
```

Add the phase methods next to `enterDiscussion()`:

```ts
  protected enterDescribing(): void {
    this.turnOrder = shuffleOrder(this.alive().map((p) => p.id))
    this.turnIndex = 0
    this.descriptions = {}
    for (const p of this.players.values()) p.micOn = false
    if (this.turnOrder.length === 0) {
      this.enterDiscussion()
      return
    }
    this.setPhase('describing', this.settings.describeSecs, () => this.skipTurn())
  }

  /** The current player ran out of time: record a skip and move on. */
  protected skipTurn(): void {
    const currentId = this.turnOrder[this.turnIndex]
    if (currentId && this.descriptions[currentId] === undefined) this.descriptions[currentId] = ''
    this.nextTurn()
  }

  protected nextTurn(): void {
    this.turnIndex++
    if (this.turnIndex >= this.turnOrder.length) {
      this.enterDiscussion()
      return
    }
    this.setPhase('describing', this.settings.describeSecs, () => this.skipTurn())
  }

  submitDescription(id: string, text: string): string | null {
    if (this.phase !== 'describing') return 'Không trong giai đoạn mô tả'
    const p = this.players.get(id)
    if (!p?.alive) return 'Bạn đã bị loại'
    if (this.turnOrder[this.turnIndex] !== id) return 'Chưa tới lượt bạn'
    if (this.descriptions[id] !== undefined) return 'Bạn đã mô tả rồi'
    const t = typeof text === 'string' ? text.trim() : ''
    if (t.length < 1 || t.length > 120) return 'Mô tả 1-120 ký tự'
    this.descriptions[id] = t
    this.nextTurn()
    return null
  }
```

Route later rounds through describing — replace the body of `enterDiscussionNextRound()`:

```ts
  protected enterDiscussionNextRound(): void {
    this.round++
    this.enterDescribing()
  }
```

Gate the mic in `setMic` — insert after the dead-player rejection:

```ts
    if (on && (this.phase === 'reveal' || this.phase === 'describing')) return 'Chờ tới phần thảo luận'
```

Handle a forfeit during someone's turn — in `forfeit(id)`, this must come AFTER the existing system-chat, vote-clearing and win check, so a forfeit that ends the game still ends it. Replace the method's final block:

```ts
    const w = checkWin([...this.players.values()])
    if (w) {
      this.gameOver(w)
      return
    }
    if (this.phase === 'describing' && this.turnOrder[this.turnIndex] === id) {
      if (this.descriptions[id] === undefined) this.descriptions[id] = ''
      this.nextTurn()
      return
    }
    this.broadcastState()
```

(The dead player stays in `turnOrder` for the rest of the round with an empty description — only their turn is skipped.)

Expose the state — in `snapshotFor`, right after the `weather` line:

```ts
      turnOrder: this.phase === 'describing' ? this.turnOrder : undefined,
      turnIndex: this.phase === 'describing' ? this.turnIndex : undefined,
      descriptions: this.phase === 'lobby' ? undefined : this.descriptions,
```

Reset in `playAgain` — inside its per-player reset loop's enclosing block, alongside the other resets (`this.round = 0` etc.):

```ts
    this.turnOrder = []
    this.turnIndex = 0
    this.descriptions = {}
```

- [ ] **Step 6: Run tests, verify PASS**

Run: `npm test`
Expected: all suites green. Existing tests that advance from `reveal` straight into `discussion` may now land in `describing` — where a test's intent is "get to discussion", make it walk the turn order (`room.submitDescription(room.turnOrder[room.turnIndex], 'x')` per player) rather than weakening its assertions, and note every test you touched in your report.

- [ ] **Step 7: Commit**

```bash
git add shared/types.ts server/src/rules.ts server/src/room.ts server/test
git commit -m "feat: turn-based describing phase with per-turn timer"
```

---

### Task 3: Server — `describe:submit` socket handler

**Files:**
- Modify: `server/src/index.ts`
- Test: `server/test/describe-socket.test.ts`

**Interfaces:**
- Consumes: `Room.submitDescription(id, text): string | null` (Task 2); existing `guard`/`throttledGuard` helpers in `server/src/index.ts`.
- Produces: client→server `'describe:submit' { text: string }`, acked `{ok}` / `{ok:false,error}`.

- [ ] **Step 1: Write the failing test**

`server/test/describe-socket.test.ts`:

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
  const parts = createApp()
  http = parts.http
  await new Promise<void>((r) => http.listen(0, r))
  url = `http://localhost:${(http.address() as AddressInfo).port}`
})
afterAll(() => {
  sockets.forEach((s) => s.close())
  http.close()
})

const client = (): Socket => {
  const s = connect(url, { forceNew: true })
  sockets.push(s)
  return s
}
const emit = <T>(s: Socket, event: string, payload: object): Promise<T & { ok: boolean; error?: string }> =>
  new Promise((resolve, reject) =>
    s.timeout(3000).emit(event, payload, (err: unknown, res: any) => (err ? reject(err) : resolve(res))),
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

describe('describe:submit over sockets', () => {
  it('accepts the current player and rejects everyone else', async () => {
    const host = client()
    const created = await emit<{ code: string; playerId: string }>(host, 'room:create', {
      nickname: 'Host',
      avatarIdx: 0,
    })
    const others = [1, 2, 3].map(() => client())
    const joins: { playerId: string }[] = []
    for (const [i, s] of others.entries()) {
      joins.push(
        await emit<{ playerId: string }>(s, 'room:join', {
          code: created.code,
          nickname: `P${i}`,
          avatarIdx: i + 1,
        }),
      )
    }
    for (const s of [host, ...others]) await emit(s, 'lobby:ready', { ready: true })
    await emit(host, 'lobby:updateSettings', { mrWhites: 0, revealSecs: 3, describeSecs: 60 })

    const describing = nextState(host, (st) => st.phase === 'describing')
    await emit(host, 'lobby:start', {})
    const st = await describing
    expect(st.turnOrder).toHaveLength(4)
    expect(st.turnIndex).toBe(0)

    const all = [
      { socket: host, id: created.playerId },
      ...others.map((s, i) => ({ socket: s, id: joins[i].playerId })),
    ]
    const currentId = st.turnOrder![0]
    const wrong = all.find((p) => p.id !== currentId)!
    const wrongAck = await emit(wrong.socket, 'describe:submit', { text: 'chen ngang' })
    expect(wrongAck.ok).toBe(false)

    const right = all.find((p) => p.id === currentId)!
    const advanced = nextState(host, (s2) => s2.turnIndex === 1)
    const okAck = await emit(right.socket, 'describe:submit', { text: 'Nó ăn được' })
    expect(okAck.ok).toBe(true)
    const after = await advanced
    expect(after.descriptions?.[currentId]).toBe('Nó ăn được')
  }, 25000)
})
```

- [ ] **Step 2: Run test, verify FAIL**

Run: `npm test -w server`
Expected: FAIL — the `describe:submit` ack times out (event unhandled).

- [ ] **Step 3: Implement** — in `server/src/index.ts`, add after the `game:forceVoting` handler:

```ts
    socket.on(
      'describe:submit',
      throttledGuard('describe:submit', 250, (room, id, p) =>
        room.submitDescription(id, String(p.text ?? '')),
      ),
    )
```

- [ ] **Step 4: Run tests, verify PASS**

Run: `npm test`
Expected: all suites green.

- [ ] **Step 5: Commit**

```bash
git add server/src/index.ts server/test/describe-socket.test.ts
git commit -m "feat: describe:submit socket handler"
```

---

### Task 4: Client — describing UI in the scene

**Files:**
- Modify: `client/src/scene/Character.tsx`, `client/src/scene/OfficeScene.tsx`, `client/src/styles.css`

**Interfaces:**
- Consumes: snapshot fields `turnOrder`, `turnIndex`, `descriptions` (Task 2); existing `useGame()`.
- Produces: `Character` gains props `describing: boolean` (it is this player's turn) and `description?: string` (`''` means the turn was skipped). `OfficeScene` renders a turn-order strip while the phase is `describing`.

- [ ] **Step 1: Character props and markup** — in `client/src/scene/Character.tsx`

Add to `Props`:

```ts
  describing: boolean
  description?: string
```

Destructure them in the component signature, add `${describing ? 'my-turn' : ''}` to the root `className`, and render — right after the existing bubble/typing block:

```tsx
      {describing && <span className="turn-pen">✍️</span>}
      {description !== undefined && (
        <div className={`desc-card ${description === '' ? 'skipped' : ''}`}>
          {description === '' ? '…' : description}
        </div>
      )}
```

- [ ] **Step 2: Pass them from `client/src/scene/OfficeScene.tsx`**

Inside the `state.players.map(...)` call that renders `<Character>`, add:

```tsx
          describing={state.phase === 'describing' && state.turnOrder?.[state.turnIndex ?? 0] === p.id}
          description={state.descriptions?.[p.id]}
```

Then render the turn-order strip as the last child of `.scene`, before the system toast:

```tsx
      {state.phase === 'describing' && state.turnOrder && (
        <div className="turn-strip">
          {state.turnOrder.map((pid, i) => {
            const p = state.players.find((x) => x.id === pid)
            const done = state.descriptions?.[pid] !== undefined
            const isCurrent = i === (state.turnIndex ?? 0)
            return (
              <span key={pid} className={`turn-chip ${isCurrent ? 'current' : ''} ${done ? 'done' : ''}`}>
                {p ? AVATARS[p.avatarIdx] : '❔'}
                {done ? '✓' : ''}
              </span>
            )
          })}
        </div>
      )}
```

`AVATARS` is already imported in this file; if it is not, add it to the existing `import { … } from '../game'` line.

- [ ] **Step 3: CSS** — append to `client/src/styles.css`

```css
.character.my-turn { animation: turn-bounce 0.9s ease-in-out infinite; }
.character.my-turn .char-head { outline: 3px solid #ffcc4d; border-radius: 50%; }
.turn-pen { position: absolute; top: -18px; right: -6px; font-size: 15px; }
@keyframes turn-bounce {
  0%, 100% { margin-top: 0; }
  50% { margin-top: -7px; }
}
.desc-card {
  position: absolute; top: 100%; left: 50%; transform: translateX(-50%);
  margin-top: 4px; width: max-content; max-width: 120px;
  background: #fffbe8; color: #222; font-size: 10px; line-height: 1.25;
  padding: 3px 6px; border-radius: 6px; text-align: center;
}
.desc-card.skipped { opacity: 0.45; }
.turn-strip {
  position: absolute; right: 6%; top: 20%; z-index: 200;
  display: flex; flex-direction: column; gap: 3px;
}
.turn-chip { font-size: 15px; opacity: 0.4; }
.turn-chip.done { opacity: 0.75; }
.turn-chip.current { opacity: 1; outline: 2px solid #ffcc4d; border-radius: 50%; }
@media (prefers-reduced-motion: reduce) {
  .character.my-turn { animation: none; }
}
```

- [ ] **Step 4: Verify**

Run: `npm run build` (strict tsc + vite) — must pass. Browser verification is the controller's job.

- [ ] **Step 5: Commit**

```bash
git add client/src
git commit -m "feat: describing turn indicator and description cards in the scene"
```

---

### Task 5: Client — describe input, mic gating, phase label, lobby setting

**Files:**
- Modify: `client/src/components/DialogueBar.tsx`, `client/src/screens/Game.tsx`, `client/src/screens/Lobby.tsx`

**Interfaces:**
- Consumes: `describe:submit` (Task 3); `PHASE_LABEL` in `client/src/screens/Game.tsx`; `useVoice()` from `client/src/voice-context.tsx`; `SETTINGS_LIMITS` from `shared/types`.
- Produces: no new exports — this task wires existing pieces.

- [ ] **Step 1: Describe input in `client/src/components/DialogueBar.tsx`**

Inside the component, after the existing `canChat` line, add:

```tsx
  const myTurn =
    state.phase === 'describing' && state.turnOrder?.[state.turnIndex ?? 0] === you.id
  const describing = state.phase === 'describing'
  const waitingFor = describing
    ? players.find((p) => p.id === state.turnOrder?.[state.turnIndex ?? 0])?.nickname
    : null

  const submitDescribe = () => {
    const t = text.trim()
    if (!t) return
    void send('describe:submit', { text: t }).then(() => setText(''), () => {})
  }
```

Change the input block so the describing phase takes over the field:

```tsx
        <input
          className={myTurn ? 'my-turn-input' : undefined}
          placeholder={
            myTurn
              ? 'Mô tả từ của bạn (1 câu)…'
              : describing
                ? `Đang chờ ${waitingFor ?? '…'} mô tả…`
                : canChat
                  ? 'Nói gì đó về từ của bạn…'
                  : you.alive
                    ? 'Chờ giai đoạn thảo luận'
                    : 'Spectator 👻 — chỉ xem'
          }
          disabled={describing ? !myTurn : !canChat}
          value={text}
          maxLength={describing ? 120 : 300}
          onChange={(e) => onType(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (describing ? submitDescribe() : submit())}
        />
        <button
          className="btn btn-primary"
          disabled={(describing ? !myTurn : !canChat) || !text.trim()}
          onClick={describing ? submitDescribe : submit}
        >
          ➤
        </button>
```

Guard the typing indicator so it never fires during describing — in `onType`, wrap the emit:

```tsx
    if (!describing && now - lastTyping.current > 2000) {
```

Add the highlight to `client/src/styles.css`:

```css
.my-turn-input { border-color: #ffcc4d; }
```

- [ ] **Step 2: Phase label and mic gating in `client/src/screens/Game.tsx`**

Add to `PHASE_LABEL`, between `reveal` and `discussion`:

```ts
  describing: 'MÔ TẢ TỪ ✍️',
```

Change the mic button's disabled condition and tooltip (it currently only checks `state.you.alive`):

```tsx
              disabled={!state.you.alive || state.phase === 'reveal' || state.phase === 'describing'}
              title={
                !state.you.alive
                  ? 'Bạn đã bị loại — chỉ nghe'
                  : state.phase === 'reveal' || state.phase === 'describing'
                    ? 'Chờ tới phần thảo luận'
                    : 'Bật/tắt mic'
              }
```

- [ ] **Step 3: Lobby setting row in `client/src/screens/Lobby.tsx`**

Add a row after the `guessSecs` row, following the existing `SettingRow` pattern:

```tsx
        <SettingRow label="✍️ Mô tả" value={settings.describeSecs} min={lim.describeSecs[0]} max={lim.describeSecs[1]} step={10} suffix="s" disabled={!you.isHost} onChange={patch('describeSecs')} />
```

Update the start-error cap text to the new formula — replace the `badMax` computation:

```tsx
  const badMax = Math.floor(players.length / 2)
```

(The surrounding `startError` expression stays as it is; only the number changes.)

- [ ] **Step 4: Verify**

Run: `npm run build` and `npm test` — both must pass.

- [ ] **Step 5: Commit**

```bash
git add client/src
git commit -m "feat: describe input, mic gating and describe timer setting"
```

---

### Task 6: README + full verification

**Files:**
- Modify: `README.md`

**Interfaces:** consumes everything; produces no new API.

- [ ] **Step 1: README section** — append to `README.md`:

```markdown
## Turn-based describing (v2c)

Each round starts with a describing phase: players take turns — in a fresh
random order every round — typing one sentence about their word. Chat and
the microphone stay locked until everyone has had a turn; a player who runs
out of time is marked as skipped. The sentences stay pinned next to each
character for the rest of the round, so they can be re-read while voting.

A room can also be up to half bad players now (6 players → up to 3), and the
per-turn time limit is a host setting.

Design spec: `docs/superpowers/specs/2026-08-14-turn-based-describe-v2c-design.md`
```

- [ ] **Step 2: Full verification**

Run `npm test` (report the exact counts for both workspaces) and `npm run build`. Then start a server with `PORT=3014 npm start`, confirm `curl -s localhost:3014/health` returns `{"ok":true}` and `curl -s localhost:3014/` returns the app HTML, then kill ONLY that process.

Other servers (port 3010 with a cloudflared tunnel serving the live site, possibly 3013) run on this machine — do not kill, restart or interfere with them, and never run a bare `pkill node`.

Report anything not verifiable headlessly — the browser playthrough is the controller's job.

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: turn-based describing section"
```

---

## Plan Self-Review Notes

- Spec coverage: new cap formula + error copy (T1); `describing` phase, shuffled order, per-turn timer, skip on timeout, mic force-off and rejection, descriptions persisting through discussion/voting and resetting per round, forfeit-during-turn, snapshot fields, `playAgain` reset (T2); socket event with validation and throttle (T3); scene UI — turn indicator, turn strip, description cards (T4); describe input, mic tooltip/disabled, phase toast label, lobby `describeSecs` row and cap text (T5); README + verification (T6).
- Interface consistency: `shuffleOrder` (T2 rules.ts) used only in `enterDescribing`; `submitDescription` (T2) is what T3's handler calls; snapshot fields named `turnOrder`/`turnIndex`/`descriptions` in T2 are read under those exact names in T4 and T5; `Character` prop names `describing`/`description` introduced and passed within T4.
- Round-1 vs later rounds: `start()` → `reveal` → `enterDescribing()`; `enterDiscussionNextRound()` → `enterDescribing()` — so later rounds never replay `reveal`, matching the spec.
- Known pre-existing tests that will need updating in T2 step 6: any server test that advances past `reveal` expecting `discussion`. The step tells the implementer to walk the turn order rather than weaken assertions, and to list what it touched.

# Shell v8 — Phase 2: result sheet and payout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the end of a match say what happened to *you* — whether you won, why, what each player really was, and exactly which coins you earned — instead of a banner naming the winning side and nothing else.

**Architecture:** The server already computes coin awards as a single number per user inside `onMatchEnd`. Phase 2 splits that into itemised lines, hands them back to `Room` before the game-over snapshot goes out, and exposes only the requesting player's own lines through `ClientRoomState.payout`. On the client, `GameOverCard` becomes a paper result sheet built from the v8 kit, and the auth context refreshes so the coin balance stops showing stale.

**Tech Stack:** Node + `node:sqlite` + socket.io on the server; React 18 + Vite on the client; vitest both sides.

**Spec:** `docs/superpowers/specs/2026-09-08-shell-v8-design.md` — §7 is this phase, §9 lists it as phase 2 of four. Phase 1 (stage layout and HUD) is merged into `main`.

## Global Constraints

- No new runtime dependencies.
- Every user-visible string goes through `t('key')` and must exist in BOTH `client/src/i18n/vi.ts` (the source of the `MsgKey` type) and `client/src/i18n/en.ts` (a `Record<MsgKey, string>`). The typecheck fails if a key is in one and not the other. Vietnamese in `vi.ts`, English in `en.ts`.
- Colour roles from the v8 kit: actions use `--lamp`; `--signal` / `--safe` / `--wild` are reserved for Undercover / Civilian / Mr. White, plus danger and won/lost; `--coin` is for coin amounts only; `--paper` is for content the player reads. No emoji as system icons.
- Everything rendered inside the room lives inside `<div id="stage">`, because `client/src/ui.css`'s `.btn`, `.tabs` and `.banner` rules are scoped `#stage .btn` to avoid colliding with the pre-v8 `client/src/styles.css` still used by the out-of-room screens. The v8 chip class is `.rolechip`, not `.chip`.
- Touch targets at least 48px on phones, icon buttons 44px. Radii 8 / 14 / 22.
- Keep `npm test -w client`, `npm test -w server` and `npm run build` green. Run all three from the repo root.
- Commit messages use a conventional prefix, present tense, and end with:

  ```
  Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01Wbuu2HRgA6F2tyNtwAboWN
  ```

- Work on branch `feat/shell-v8-phase2`, cut from `main` at the phase-1 merge. Do not push; the controller does that after review.

## Out of scope for this phase

The spec's §7 also describes a `GET /api/leaderboard` change adding a `me` row. That belongs to **phase 3**, where the `/rank` screen that consumes it is built. Do not touch the leaderboard here.

---

## File map

| File | Responsibility |
|------|----------------|
| `server/src/coins.ts` | gains `CoinLine` and `awardCoinLines`; `awardCoins` becomes a sum over it |
| `server/test/coins.test.ts` | extended for the itemised lines |
| `server/src/room.ts` | `gameOver()` calls `onMatchEnd` before `setPhase`, stores payouts and a win reason; `snapshotFor` exposes both |
| `shared/types.ts` | `CoinLine`, `WinReason`, `ClientRoomState.payout`, `ClientRoomState.winReason` |
| `server/src/index.ts` | `onMatchEnd` returns the payout map and each player's new balance, read back with the existing `getUser` |
| `server/test/room-match-end.test.ts` | payout reaches the snapshot, and only the owner's |
| `client/src/game.tsx` | refresh the auth context when the phase becomes `game_over` |
| `client/src/ui.css` | the result-sheet classes from the mockup |
| `client/src/stage/result-format.ts` (new) | pure helpers: reason text, coin-line labels, totals |
| `client/test/result-format.test.ts` (new) | tests for those |
| `client/src/stage/ResultSheet.tsx` (new) | the sheet itself, replacing `GameOverCard` |
| `client/src/stage/Stage.tsx` | render `ResultSheet`, delete `GameOverCard` |
| `client/src/stage/stage.css` | delete the old `#gameoverui` / `#gobanner` / `#wordreveal` rules |
| `client/src/i18n/{vi,en}.ts` | new keys |

---

### Task 1: itemised coin lines on the server

**Files:**
- Modify: `server/src/coins.ts`
- Modify: `server/test/coins.test.ts`
- Modify: `shared/types.ts`

**Interfaces:**
- Produces: `type CoinLine = { key: keyof typeof COIN_TABLE; n: number }` (exported from `shared/types.ts`); `awardCoinLines(input: CoinInput): Record<string, CoinLine[]>` in `coins.ts`; `awardCoins` keeps its exact current signature and returns the summed totals.
- Consumes: the existing `COIN_TABLE` and `CoinInput`.

- [ ] **Step 1: Add the shared type**

In `shared/types.ts`, beside the other match types:

```ts
/** One earned line on the result sheet: which entry in the server's COIN_TABLE, and how much. */
export type CoinLine = { key: string; n: number }
```

It is `string` rather than `keyof typeof COIN_TABLE` because `shared/` must not import from `server/`.

- [ ] **Step 2: Write the failing test**

Add to `server/test/coins.test.ts`, following that file's existing style and fixtures:

```ts
describe('awardCoinLines', () => {
  it('itemises what awardCoins totals', () => {
    const input = {
      winner: 'civilian' as const,
      players: [
        { userId: 'u1', role: 'civilian' as const, survived: true },
        { userId: 'u2', role: 'undercover' as const, survived: false },
      ],
      rounds: [
        { votes: [{ voterId: 'u1', target: 'u2' }], eliminatedId: 'u2', revealedRole: 'undercover' as const },
      ],
      dailyBonusFor: ['u1'],
    }
    const lines = awardCoinLines(input)
    const totals = awardCoins(input)
    for (const id of ['u1', 'u2']) {
      expect(lines[id].reduce((s, l) => s + l.n, 0)).toBe(totals[id])
    }
  })

  it('names every line it awards', () => {
    const lines = awardCoinLines({
      winner: 'civilian',
      players: [{ userId: 'u1', role: 'civilian', survived: true }],
      rounds: [{ votes: [{ voterId: 'u1', target: 'x' }], eliminatedId: 'x', revealedRole: 'undercover' }],
      dailyBonusFor: ['u1'],
    })
    expect(lines.u1.map((l) => l.key)).toEqual(['finish', 'win', 'civilianCorrectVote', 'daily'])
    expect(lines.u1.find((l) => l.key === 'finish')!.n).toBe(COIN_TABLE.finish)
  })

  it('omits lines worth nothing', () => {
    const lines = awardCoinLines({
      winner: 'undercover',
      players: [{ userId: 'u1', role: 'civilian', survived: false }],
      rounds: [],
    })
    expect(lines.u1.map((l) => l.key)).toEqual(['finish'])
  })
})
```

- [ ] **Step 3: Run it and watch it fail**

Run: `npx vitest run test/coins.test.ts --root server`
Expected: FAIL — `awardCoinLines is not a function`.

- [ ] **Step 4: Implement**

Rewrite the body of `coins.ts` so the per-player accumulation pushes lines instead of adding to a number, then derive `awardCoins` from it. Keep every existing rule exactly as it is — the civilian correct-vote bonus is still capped at `COIN_TABLE.civilianVoteCap`, so emit it as **one** `civilianCorrectVote` line carrying the capped total rather than one line per correct vote. Push a line only when `n > 0`.

```ts
export function awardCoinLines(input: CoinInput): Record<string, CoinLine[]> {
  const daily = new Set(input.dailyBonusFor ?? [])
  const aliveAtEnd = input.players.filter((p) => p.survived).length
  const out: Record<string, CoinLine[]> = {}

  for (const p of input.players) {
    const lines: CoinLine[] = [{ key: 'finish', n: COIN_TABLE.finish }]
    const won = isWinner(input.winner, p.role)
    if (won) lines.push({ key: 'win', n: COIN_TABLE.win })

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
      const capped = Math.min(COIN_TABLE.civilianVoteCap, bonus)
      if (capped > 0) lines.push({ key: 'civilianCorrectVote', n: capped })
    }

    if (p.role === 'undercover') {
      if (won) lines.push({ key: 'undercoverWin', n: COIN_TABLE.undercoverWin })
      if (p.survived) lines.push({ key: 'undercoverSurvive', n: COIN_TABLE.undercoverSurvive })
    }

    if (p.role === 'mrwhite') {
      if (input.winner === 'mrwhite') lines.push({ key: 'mrWhiteWin', n: COIN_TABLE.mrWhiteWin })
      if (p.survived && aliveAtEnd <= 3) lines.push({ key: 'mrWhiteEndgame', n: COIN_TABLE.mrWhiteEndgame })
    }

    if (daily.has(p.userId)) lines.push({ key: 'daily', n: COIN_TABLE.daily })
    out[p.userId] = lines
  }
  return out
}

export function awardCoins(input: CoinInput): Record<string, number> {
  const lines = awardCoinLines(input)
  const out: Record<string, number> = {}
  for (const id of Object.keys(lines)) out[id] = lines[id].reduce((s, l) => s + l.n, 0)
  return out
}
```

- [ ] **Step 5: Run the whole server suite**

Run: `npm test -w server`
Expected: PASS, including every pre-existing `coins.test.ts` and `match-build.test.ts` case — those exercise `awardCoins`, which is the point of keeping its signature.

- [ ] **Step 6: Commit**

```bash
git add server/src/coins.ts server/test/coins.test.ts shared/types.ts
git commit -m "feat(coins): itemise awards into coin lines"
```

---

### Task 2: carry the payout and the win reason into the game-over snapshot

**Files:**
- Modify: `server/src/room.ts`
- Modify: `server/src/index.ts`
- Modify: `shared/types.ts`
- Modify: `server/test/room-match-end.test.ts`

**Interfaces:**
- Consumes: `awardCoinLines` (Task 1).
- Produces: `ClientRoomState.payout?: { lines: CoinLine[]; balance: number }` and `ClientRoomState.winReason?: WinReason`, both present only at `game_over`, and `payout` only for the player it belongs to. `MatchEndFn` returns `Record<string, { lines: CoinLine[]; balance: number }>` keyed by **playerId** (not userId), or an empty object.

- [ ] **Step 1: Add the shared types**

In `shared/types.ts`:

```ts
/** Why the match ended, decided by the server where the facts are. */
export type WinReason = 'exposed' | 'survived' | 'guessed' | 'outnumbered'
```

and inside `ClientRoomState`, beside `winner`:

```ts
  /** why `winner` won — game over only */
  winReason?: WinReason
  /** the requesting player's own coins for this match — game over only, never anyone else's */
  payout?: { lines: CoinLine[]; balance: number }
```

- [ ] **Step 2: Decide the reason where the facts are**

In `server/src/room.ts`, `gameOver(winner)` already knows everything needed. Add a field `private winReason?: WinReason` and set it at the top of `gameOver`, before the score loop:

```ts
    const aliveCivilians = [...this.players.values()].filter((p) => p.alive && p.role === 'civilian').length
    this.winReason =
      winner === 'civilian' ? 'exposed'
      : this.mrWhiteGuess?.correct ? 'guessed'
      : aliveCivilians === 0 ? 'outnumbered'
      : 'survived'
```

Reset it to `undefined` for a rematch in `playAgain`, on the two lines that already do
`this.winner = undefined` and `this.revealAll = undefined` — I checked, they sit together
about twenty lines into that method.

- [ ] **Step 3: Reorder `gameOver` so the payout exists before the snapshot goes out**

Today `gameOver` calls `this.setPhase('game_over', null)` and *then* `this.onMatchEnd?.(...)`. `setPhase` broadcasts, so the snapshot is built before any payout exists. Swap them: build the end record, call `onMatchEnd`, store its result, then `setPhase`.

Add `private payouts: Record<string, { lines: CoinLine[]; balance: number }> = {}` to the class, assign `this.payouts = this.onMatchEnd?.({ … }) ?? {}` with the same record object that is passed today, and move `this.setPhase('game_over', null)` to after that assignment. Clear `this.payouts = {}` in the same place you reset `winReason`.

Change `MatchEndFn` in `room.ts` from `(end: MatchEndRecord) => void` to `(end: MatchEndRecord) => Record<string, { lines: CoinLine[]; balance: number }>`.

- [ ] **Step 4: Expose them in `snapshotFor`**

In `snapshotFor(id)`, beside the existing `winner` and `revealAll` fields:

```ts
      winReason: this.phase === 'game_over' ? this.winReason : undefined,
      payout: this.phase === 'game_over' ? this.payouts[id] : undefined,
```

`this.payouts` is keyed by playerId, so indexing by the requesting `id` is what keeps one player's coins out of another's snapshot.

- [ ] **Step 5: Return the payouts from `onMatchEnd`**

In `server/src/index.ts`, the `onMatchEnd` handler currently returns nothing and its `try` block returns early when `!isRecordable(end)`. Make every path return a map:

- on the not-recordable path and in the `catch`, return `{}`;
- on the success path, build lines with `awardCoinLines` using the same `input` object it already builds for `awardCoins` (compute the input once, pass it to both, or derive totals by summing the lines), call `recordMatch` as now, then read each player's fresh balance and key the result by **playerId**:

```ts
      const lines = awardCoinLines(input)
      const awards: Record<string, number> = {}
      for (const id of Object.keys(lines)) awards[id] = lines[id].reduce((s, l) => s + l.n, 0)
      recordMatch(db, buildMatchRecord(end, awards, randomUUID()))
      const out: Record<string, { lines: CoinLine[]; balance: number }> = {}
      for (const p of end.players) {
        if (!p.userId) continue
        out[p.playerId] = { lines: lines[p.userId] ?? [], balance: coinBalance(db, p.userId) }
      }
      return out
```

`recordMatch` credits the coins via `addCoins`, so the balance must be read **after** it.
Do not add a new balance helper — `store.ts` already exports `getUser(db, id)`, whose
`User` carries `coins`. Use `getUser(db, p.userId)?.coins ?? 0` and import it alongside
the other store functions `index.ts` already brings in.

- [ ] **Step 6: Write the tests**

Extend `server/test/room-match-end.test.ts` in that file's existing style:

```ts
it('gives each player their own payout at game over, and nobody else’s', async () => {
  // build a room that plays to game over with at least two signed-in seats,
  // the way the other cases in this file already do
  const a = room.snapshotFor(playerA)
  const b = room.snapshotFor(playerB)
  expect(a.payout).toBeDefined()
  expect(b.payout).toBeDefined()
  expect(a.payout).not.toEqual(b.payout)
  expect(a.payout!.lines.reduce((s, l) => s + l.n, 0)).toBeGreaterThan(0)
  expect(a.payout!.balance).toBeGreaterThanOrEqual(a.payout!.lines.reduce((s, l) => s + l.n, 0))
})

it('has no payout before game over', () => {
  expect(room.snapshotFor(playerA).payout).toBeUndefined()
})

it('records a win reason at game over', async () => {
  expect(room.snapshotFor(playerA).winReason).toBe('exposed')
})
```

Adapt the setup to the harness this file already uses — read the neighbouring cases first rather than inventing a new one.

- [ ] **Step 7: Run and commit**

Run: `npm test -w server` then `npm run build`.

```bash
git add server shared
git commit -m "feat(room): carry each player's payout and the win reason into game over"
```

---

### Task 3: stop the coin balance going stale, and the result-sheet styles

**Files:**
- Modify: `client/src/game.tsx`
- Modify: `client/src/ui.css`

**Interfaces:**
- Produces: the `.result`, `.big-res`, `.earn` and `.reveal` classes the sheet uses.

- [ ] **Step 1: Refresh the account when the match ends**

`client/src/game.tsx` already holds `const { refresh } = useAuth()` and calls it from the `auth:required` handler. In the `room:state` handler, when the incoming phase is `game_over` and the previous state's phase was not, call `void refresh()`. Track the previous phase with a ref rather than reading `state` inside the handler — the handler is registered once and would close over a stale value.

This is what fixes the audit's "Home still shows 🪙 0 after a match".

- [ ] **Step 2: Add the styles to `client/src/ui.css`**

The v8 kit in `ui.css` today carries only what phase 1 needed — `.dock`, `.sheet`,
`.rail-*`, `.player-row`, `.composer`, `.wordpill`, `.roomchip`, `.phasepill`, `.dialog`,
`.scrim`, `.toast`, `.menubtn`, `.rolechip`, and the `#stage`-scoped `.btn` / `.tabs` /
`.banner`. **The card and the small text utilities the result sheet is built from do not
exist yet.** Add them here, or Task 5's markup renders unstyled — that exact mistake cost
phase 1 a fix round when the rail's composer shipped as a bare browser input.

I checked the collision set against the other two stylesheets: `.card` and `.row` already
exist in `client/src/styles.css` (the pre-v8 out-of-room screens use them), so those two —
and only those two — get the `#stage` prefix, the same convention phase 1 used for `.btn`.
Everything else below collides with nothing and stays unscoped.

Add after the existing `.sheet` block:

```css
/* ---------- card + text utilities (scoped where they collide with styles.css) ---------- */
#stage .card{background:var(--s1);border:1px solid var(--line);border-radius:var(--r-l);padding:18px}
#stage .card.paper{background:linear-gradient(180deg,var(--paper),var(--paper2));color:var(--paper-ink);
  border-color:transparent;box-shadow:0 10px 24px rgba(0,0,0,.35)}
#stage .card.paper .u-dim,#stage .card.paper .u-label{color:var(--paper-dim)}
#stage .row{display:flex;align-items:center;gap:12px}
#stage .row.between{justify-content:space-between}
.stack{display:flex;flex-direction:column;gap:12px}
.grow{flex:1;min-width:0}
.u-label{font-family:var(--disp);font-weight:700;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--dim)}
.u-dim{color:var(--dim)}
.u-small{font-size:13px}
.coin{display:inline-flex;align-items:center;gap:6px;font-family:var(--disp);font-weight:800;color:var(--coin);white-space:nowrap}
.coin i{width:18px;height:18px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#FFE59A,#E8A21B 60%,#B4720A);
  border:1.5px solid #FFE0A0;display:inline-block;flex:none}
.coin.lg{font-size:22px}
.coin.lg i{width:24px;height:24px}

/* ---------- result sheet ---------- */
.result{position:absolute;inset:0;z-index:58;display:grid;place-items:center;padding:20px}
.result .card{width:min(560px,100%);max-height:100%;overflow-y:auto}
html[data-vw="phone"] .result{align-items:end;padding:0}
html[data-vw="phone"] .result .card{width:100%;border-radius:22px 22px 0 0;max-height:88%}
.big-res{font-family:var(--disp);font-weight:800;font-size:30px;line-height:1}
.big-res.win{color:var(--safe)} .big-res.lose{color:var(--signal)}
.earn{display:flex;flex-direction:column;gap:6px;font-size:14px}
.earn div{display:flex;justify-content:space-between}
.earn .tot{border-top:1px solid var(--paper-dim);padding-top:8px;font-family:var(--disp);font-weight:800;font-size:16px}
.reveal{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.reveal>div{display:flex;flex-direction:column;align-items:center;gap:4px;font-size:12px;text-align:center}
.reveal .rl{font-family:var(--disp);font-weight:800;font-size:11px}
.reveal .civ .rl{color:var(--safe)} .reveal .uc .rl{color:var(--signal)} .reveal .mw .rl{color:var(--wild)}

.reveal .face{width:40px;height:40px;border-radius:50%;overflow:hidden;background:#242C48;position:relative;flex:none}
.reveal .face svg{position:absolute;left:50%;top:50%;width:152%;transform:translate(-50%,-50%) translateY(21.9%)}
```

Do not scope the `.result` / `.big-res` / `.earn` / `.reveal` names — none of them appear in
`styles.css` or `stage.css`. The avatar rule mirrors `.player-row .face`, which `Rail.tsx`
already uses; keep the same `152%` / `21.9%` numbers, they are what centres the generated
character SVG in a circular crop.

- [ ] **Step 3: Verify and commit**

Run `npm run build` and `npm test -w client`. Then play a match with `PORT=3011 node scripts/bots.mjs CODE` and confirm the coin count in the profile chip changes after game over without a reload.

```bash
git add client/src/game.tsx client/src/ui.css
git commit -m "fix(client): refresh the account when a match ends, and add result-sheet styles"
```

---

### Task 4: pure helpers for the result sheet (TDD)

**Files:**
- Create: `client/src/stage/result-format.ts`
- Create: `client/test/result-format.test.ts`
- Modify: `client/src/i18n/vi.ts`, `client/src/i18n/en.ts`

**Interfaces:**
- Produces: `youWon(state): boolean`, `resultHeadline(state, t): { text: string; won: boolean }`, `resultReason(state, t): string`, `coinLineLabel(key, t): string`, `payoutTotal(lines): number`.
- Consumes: `ClientRoomState`, `CoinLine`, `WinReason` from `shared/types.ts`.

- [ ] **Step 1: Add the i18n keys**

To `client/src/i18n/vi.ts`:

```ts
  res_you_won: 'Bạn thắng',
  res_you_lost: 'Bạn thua',
  res_side_won: 'Phe {side} thắng',
  res_exposed: 'gián điệp bị lộ ở vòng {n}',
  res_survived: 'gián điệp sống sót',
  res_guessed: 'Mr. White đoán đúng từ',
  res_outnumbered: 'phe Dân bị áp đảo',
  res_earned: 'Nhận được',
  res_total: 'Tổng · số dư {n}',
  res_sign_in: 'Đăng nhập để nhận xu',
  coin_finish: 'Hoàn thành ván',
  coin_win: 'Thắng',
  coin_civilianCorrectVote: 'Bỏ phiếu đúng',
  coin_undercoverWin: 'Gián điệp thắng',
  coin_undercoverSurvive: 'Sống sót',
  coin_mrWhiteWin: 'Mr. White thắng',
  coin_mrWhiteEndgame: 'Trụ tới cuối',
  coin_daily: 'Ván đầu hôm nay',
  play_again_ready: 'Chơi lại · {a}/{b} sẵn sàng',
```

and the English equivalents to `client/src/i18n/en.ts`:

```ts
  res_you_won: 'You win',
  res_you_lost: 'You lose',
  res_side_won: '{side} win',
  res_exposed: 'the undercover was exposed in round {n}',
  res_survived: 'the undercover survived',
  res_guessed: 'Mr. White guessed the word',
  res_outnumbered: 'the civilians were outnumbered',
  res_earned: 'Earned',
  res_total: 'Total · balance {n}',
  res_sign_in: 'Sign in to earn coins',
  coin_finish: 'Finished the match',
  coin_win: 'Won',
  coin_civilianCorrectVote: 'Correct votes',
  coin_undercoverWin: 'Undercover win',
  coin_undercoverSurvive: 'Survived',
  coin_mrWhiteWin: 'Mr. White win',
  coin_mrWhiteEndgame: 'Last one standing',
  coin_daily: 'First match today',
  play_again_ready: 'Play again · {a}/{b} ready',
```

Check each name against both dictionaries before adding it — several `res_`-ish and `role_` keys already exist. If one collides, rename yours rather than overwriting, and say so in your report.

- [ ] **Step 2: Write the failing tests**

`client/test/result-format.test.ts`, following the style of `client/test/hud-format.test.ts` (same fake `t`, same fixture shape):

```ts
import { describe, it, expect } from 'vitest'
import { youWon, resultHeadline, resultReason, coinLineLabel, payoutTotal } from '../src/stage/result-format'

const t = (k: string, p?: Record<string, string | number>) =>
  p ? `${k}{${Object.entries(p).map(([a, b]) => `${a}=${b}`).join(',')}}` : k

const base = (over = {}) => ({
  code: 'ABCD', phase: 'game_over', round: 3, settings: {} as never,
  you: { id: 'me', alive: false, isHost: false, role: 'civilian' },
  players: [], winner: 'civilian', winReason: 'exposed',
  ...over,
}) as never

describe('youWon', () => {
  it('matches your role against the winning side', () => {
    expect(youWon(base())).toBe(true)
    expect(youWon(base({ you: { id: 'me', alive: false, isHost: false, role: 'undercover' } }))).toBe(false)
    expect(youWon(base({ winner: 'mrwhite', you: { id: 'me', alive: true, isHost: false, role: 'mrwhite' } }))).toBe(true)
  })
  it('is false when your role is unknown', () => {
    expect(youWon(base({ you: { id: 'me', alive: true, isHost: false } }))).toBe(false)
  })
})

describe('resultHeadline', () => {
  it('speaks to the player first', () => {
    expect(resultHeadline(base(), t)).toEqual({ text: 'res_you_won', won: true })
    expect(resultHeadline(base({ winner: 'undercover' }), t)).toEqual({ text: 'res_you_lost', won: false })
  })
})

describe('resultReason', () => {
  it('names the round the undercover was exposed', () => {
    expect(resultReason(base(), t)).toBe('res_side_won{side=role_civilian} — res_exposed{n=3}')
  })
  it('covers every reason', () => {
    expect(resultReason(base({ winner: 'undercover', winReason: 'survived' }), t)).toContain('res_survived')
    expect(resultReason(base({ winner: 'mrwhite', winReason: 'guessed' }), t)).toContain('res_guessed')
    expect(resultReason(base({ winner: 'mrwhite', winReason: 'outnumbered' }), t)).toContain('res_outnumbered')
  })
  it('falls back to the side alone when the server sent no reason', () => {
    expect(resultReason(base({ winReason: undefined }), t)).toBe('res_side_won{side=role_civilian}')
  })
})

describe('coinLineLabel', () => {
  it('prefixes the table key', () => {
    expect(coinLineLabel('daily', t)).toBe('coin_daily')
  })
})

describe('payoutTotal', () => {
  it('sums the lines and handles none', () => {
    expect(payoutTotal([{ key: 'finish', n: 10 }, { key: 'win', n: 20 }])).toBe(30)
    expect(payoutTotal([])).toBe(0)
  })
})
```

- [ ] **Step 3: Run and watch it fail**

Run: `npm test -w client -- result-format`
Expected: FAIL — module not found.

- [ ] **Step 4: Implement `client/src/stage/result-format.ts`**

```ts
import type { ClientRoomState, CoinLine } from '../../../shared/types'

type T = (key: string, params?: Record<string, string | number>) => string

export const youWon = (st: ClientRoomState): boolean =>
  !!st.you.role && !!st.winner &&
  (st.winner === 'mrwhite' ? st.you.role === 'mrwhite' : st.you.role === st.winner)

export function resultHeadline(st: ClientRoomState, t: T): { text: string; won: boolean } {
  const won = youWon(st)
  return { text: t(won ? 'res_you_won' : 'res_you_lost'), won }
}

export function resultReason(st: ClientRoomState, t: T): string {
  const side = t('res_side_won', { side: t(`role_${st.winner}`) })
  if (!st.winReason) return side
  const why =
    st.winReason === 'exposed' ? t('res_exposed', { n: st.round })
    : st.winReason === 'survived' ? t('res_survived')
    : st.winReason === 'guessed' ? t('res_guessed')
    : t('res_outnumbered')
  return `${side} — ${why}`
}

export const coinLineLabel = (key: string, t: T): string => t(`coin_${key}`)

export const payoutTotal = (lines: CoinLine[]): number => lines.reduce((s, l) => s + l.n, 0)
```

- [ ] **Step 5: Run and commit**

Run: `npm test -w client` then `npm run build`.

```bash
git add client/src/stage/result-format.ts client/test/result-format.test.ts client/src/i18n
git commit -m "feat(stage): pure result-sheet helpers with tests"
```

---

### Task 5: the result sheet itself

**Files:**
- Create: `client/src/stage/ResultSheet.tsx`
- Modify: `client/src/stage/Stage.tsx`
- Modify: `client/src/stage/stage.css`

**Interfaces:**
- Consumes: `result-format.ts` (Task 4), `ClientRoomState.payout` and `.winReason` (Task 2), the `.result` / `.earn` / `.reveal` / `.big-res` classes (Task 3), and the existing `.card.paper`, `.btn`, `.rolechip` and `.coin` classes from phase 1.

- [ ] **Step 1: Write the component**

```tsx
import { useGame } from '../game'
import { useAuth } from '../auth'
import { useT } from '../i18n'
import { agentSVG } from './rig'
import { resultHeadline, resultReason, coinLineLabel, payoutTotal } from './result-format'

export function ResultSheet() {
  const { state, send } = useGame()
  const { me } = useAuth()
  const { t } = useT()
  if (!state || state.phase !== 'game_over') return null
  const head = resultHeadline(state, t)
  const pay = state.payout
  const readyN = state.players.filter((p) => p.ready).length
  const roleClass = (r: string) => (r === 'civilian' ? 'civ' : r === 'undercover' ? 'uc' : 'mw')

  return (
    <div className="result">
      <div className="card paper stack">
        <div className="row between">
          <div>
            <div className={`big-res ${head.won ? 'win' : 'lose'}`}>{head.text}</div>
            <div className="u-dim u-small">{resultReason(state, t)}</div>
          </div>
          {pay && (
            <div style={{ textAlign: 'right' }}>
              <div className="u-label">{t('res_earned')}</div>
              <span className="coin lg"><i />+{payoutTotal(pay.lines)}</span>
            </div>
          )}
        </div>

        {pay ? (
          <div className="earn">
            {pay.lines.map((l) => (
              <div key={l.key}><span>{coinLineLabel(l.key, t)}</span><span>+{l.n}</span></div>
            ))}
            <div className="tot">
              <span>{t('res_total', { n: pay.balance })}</span>
              <span className="coin"><i />+{payoutTotal(pay.lines)}</span>
            </div>
          </div>
        ) : (
          !me && <div className="u-dim u-small">{t('res_sign_in')}</div>
        )}

        <div className="reveal">
          {(state.revealAll ?? []).map((r) => {
            const p = state.players.find((x) => x.id === r.playerId)
            return (
              <div key={r.playerId} className={roleClass(r.role)}>
                <span className="face" dangerouslySetInnerHTML={{ __html: agentSVG(p?.avatarIdx ?? 0, { coat: false }) }} />
                <span>{r.playerId === state.you.id ? t('you') : (p?.nickname ?? '?')}</span>
                <span className="rl">{t(`role_${r.role}`)}</span>
                {r.word && <span className="u-dim">{r.word}</span>}
              </div>
            )
          })}
        </div>

        <button className="btn pri lg wide" onClick={() => void send('game:playAgain')}>
          {t('play_again_ready', { a: readyN, b: state.players.length })}
        </button>
      </div>
    </div>
  )
}
```

**Play again is host-only — I checked the server.** `Room.playAgain` returns `'ONLY_HOST'`
when the caller is not the host, so the sketch above is wrong as written: gate the button on
`state.you.isHost` and show `t('wait_host_replay')` to everyone else, exactly as the old
`GameOverCard` did. Both `play_again` and `wait_host_replay` already exist in both
dictionaries, so the new `play_again_ready` key is for the host's button only.

The `.reveal .face` rule is added in Task 3, so the avatar markup above works as written.

The `Rời phòng` button the spec asks for is **not** in this sketch: leaving is already a labelled row in the menu sheet from phase 1. Add it only if it reads as missing once you see the sheet; say what you decided.

- [ ] **Step 2: Swap it in**

In `client/src/stage/Stage.tsx`, replace `<GameOverCard />` with `<ResultSheet />`, import it, and delete the `GameOverCard` function entirely.

- [ ] **Step 3: Delete the old styles**

From `client/src/stage/stage.css`, delete the rules for `#gameoverui`, `#gobanner` (and its `::before` / `::after` / `h2` / `p`), `#wordreveal`, `.wchip`, and `#replaybtn`, plus their `html[data-vw=…]` overrides. Match by selector text, check each one individually, and keep anything that still styles surviving markup — `#verdictwrap`, `#verdictfile` and the polaroid are a different feature and must stay.

- [ ] **Step 4: Verify in a real match**

Run `PORT=3011 node scripts/bots.mjs CODE` against a room you create and play to game over. Confirm: the headline says whether *you* won; the reason line names the round; the coin lines add up to the total shown; the balance matches the profile chip after the refresh from Task 3; every player appears in the reveal grid with their role in the right colour; Play again works. Check it at a phone-sized stage too — force one with `document.documentElement.classList.add('deviceframe')` and `--dev-w:390px` / `--dev-h:844px` on the root, nudging `--dev-w` by a pixel and dispatching a `resize` event, then confirm `document.documentElement.dataset.vw === 'phone'` before trusting what you see.

- [ ] **Step 5: Commit**

```bash
git add client/src/stage/ResultSheet.tsx client/src/stage/Stage.tsx client/src/stage/stage.css
git commit -m "feat(stage): result sheet replaces the game-over banner"
```

---

## Self-review against the spec

| §7 requirement | Task |
|---|---|
| "Bạn thắng" / "Bạn thua" with the side and reason | 4, 5 |
| Coins earned: total, one line per bonus, "Tổng · số dư N" | 1, 2, 5 |
| Anonymous seats see "Đăng nhập để nhận xu" | 5 |
| Reveal grid: every player, role in role colour, word | 5 |
| `Chơi lại · k/n sẵn sàng` | 5 |
| `awardCoinLines`, `awardCoins` as its sum | 1 |
| `onMatchEnd` before `setPhase`, payouts stored | 2 |
| `ClientRoomState.payout`, owner only | 2 |
| `auth.refresh()` on entering game over | 3 |
| Leaderboard `me` row | deliberately deferred to phase 3 |

Names used across tasks: `CoinLine`, `WinReason` (shared/types.ts); `awardCoinLines` (coins.ts); `payouts`, `winReason` (Room); `youWon`, `resultHeadline`, `resultReason`, `coinLineLabel`, `payoutTotal` (result-format.ts); `ResultSheet` (ResultSheet.tsx).

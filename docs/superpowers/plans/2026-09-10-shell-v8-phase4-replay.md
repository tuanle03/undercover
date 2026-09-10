# Shell v8 Phase 4 — Replay Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn `/me/history/:id` from a holding overlay into the replay the spec asks for — a paper header saying whether you won and why, the reveal grid, and the match's clues and verdicts round by round.

**Architecture:** The win reason is currently derived at game over and thrown away, so this phase persists it and widens `/api/matches/:id` from a bare summary into a view carrying everything the header needs. The client reuses phase 2's `result-format.ts` by narrowing its parameter types rather than duplicating the sentence logic, then renders a screen that is a full page on phones and a 480px right drawer over `/me` on desktop.

**Tech Stack:** React 18 + Vite + TypeScript, Express, `node:sqlite`, vitest (no jsdom, no testing-library on the client — pure functions are the testable surface).

**Spec:** `docs/superpowers/specs/2026-09-08-shell-v8-design.md` — §5.5 replay, §9 rollout item 4.

## Global Constraints

- Colour tokens are fixed roles, verbatim from spec §3: `--lamp` #FFB454 is **every** primary action; `--coin` #FFC85C is **coin amounts only**; `--safe` #3DDC97 / `--signal` #FF4D5E / `--wild` #B48CFF are **Civilian / Undercover / Mr. White and nothing else** (`--safe` doubles as "won", `--signal` as "destructive"); `--info` #4DD6FF is informational rows; `--paper` #F2E7C9 / `--paper2` / `--paper-ink` / `--paper-dim` are **content you read** — the secret word, clues, the result sheet, and this screen's header.
- Type scale: 34 / 24 / 18 / 15 / 13 / 12-label. **Labels are the only uppercase text.**
- Radius 8 small chips / 14 buttons and inputs / 22 cards and sheets. Spacing steps 4 / 8 / 12 / 16 / 20 / 28.
- Touch targets ≥ 48px on phones; icon buttons 44px.
- **Never use a bare `.chip` class.** `client/src/stage/stage.css:318` owns a top-level `.chip` and `main.tsx` loads that file after `ui.css`, so a `.chip` here loses the cascade app-wide and silently inherits the setup picker's styling. The v8 chip is `.rolechip` with `civ` / `uc` / `mw` / `win` / `lose` / `live`.
- `client/src/i18n/vi.ts` and `en.ts` stay **key-for-key identical** — 417 keys each at the start of this phase. Vietnamese is the primary dictionary.
- **Never assert something the code cannot know.** This project has shipped twelve such labels across three phases and fixed every one. This phase's version is the win reason: see the ruling below.
- Single-theme by design. No dark/light theming.

## The decision this phase turns on

**`winReason` is never persisted.** Phase 2 added it to `ClientRoomState` and derives it in `Room.gameOver`, but `MatchRecord` has no such field and the `matches` table has no such column — grep for `winReason|win_reason` across `server/src` returns nothing outside `room.ts`. So a finished match in the database does not record *why* it ended.

Spec §5.5 asks the replay header for "Phe X thắng · reason". Three ways to get it:

1. **Persist it.** One nullable column, written at match end, returned by the endpoint. Matches recorded before this phase have NULL and show the side line with no reason — which is true, because for those matches the reason genuinely was not recorded.
2. **Drop the reason from the header.** Loses a spec requirement for no reason.
3. **Re-derive it from the summary.** The summary has rounds, eliminations, revealed roles and the Mr. White guess, so a reason *could* be reconstructed.

**Take (1). Option 3 is forbidden.** The live derivation took four fix rounds in phase 2 to stop lying — it labelled deadlock wins "exposed", read a stale vote from an earlier round, called a living Mr. White "voted out", and announced a Mr. White win as a failed guess. Re-implementing that logic in a second place, against a different data shape, would reproduce those bugs on a surface nobody would think to re-test. The reason belongs to the room that decided it; the room writes it down.

**Old matches show no reason and that is correct.** `resultReason` already returns the bare side line when `winReason` is absent — phase 2 built that fallback and tested it. Do not backfill, do not guess.

## What exists today (verified, not assumed)

- `/api/matches/:id` → `getMatchSummary` (`server/src/store.ts:239`) returns `MatchSummary` only: `players`, `rounds`, `mrWhiteGuess`. It is seat-gated — a non-participant gets 404 — and that gate stays.
- Missing from that payload but present in the database: `winner` and `rounds` count and `room_code` and `ended_at` (on `matches`), and the viewer's own `won`, `coins` and `word` (on `match_players`).
- **There is no migration system.** `server/src/db.ts:62` runs one `SCHEMA` string of `CREATE TABLE IF NOT EXISTS`. Adding a column to the string does **nothing** to an existing database.
- `client/src/stage/result-format.ts` holds `resultHeadline` and `resultReason`, both typed against `ClientRoomState`. They compose exactly the two sentences this screen's header needs.
- The holding overlay lives in `client/src/screens/Profile.tsx:190-220`, rendered from `summary`, and **prefixes each clue with `<b>{name}:</b>`** — which spec §5.5 explicitly forbids ("Clue text is shown as submitted; no name prefix is added").
- `shared/wire.ts` (phase 3) is where wire shapes both sides read now live.

---

### Task 1: persist the win reason

**Files:**
- Modify: `server/src/db.ts` (SCHEMA, and a guarded ALTER)
- Modify: `server/src/store.ts` (`MatchRecord`, `recordMatch`)
- Modify: `server/src/match.ts` (`buildMatchRecord`)
- Modify: `server/src/room.ts` (`MatchEndRecord`, the `onMatchEnd` payload)
- Test: `server/test/store-matches.test.ts`, `server/test/db-migrate.test.ts` (create)

**Interfaces:**
- Produces: `MatchRecord.winReason?: WinReason`, persisted to `matches.win_reason` and readable by Task 2.
- Consumes: `WinReason` from `shared/types.ts:126`, and `Room.winReason`, which `gameOver` already sets.

**The trap in this task.** `db.ts:62` applies one `CREATE TABLE IF NOT EXISTS` string. On a database that already has a `matches` table, that statement is a no-op — so adding `win_reason` to the string gives you a column on a fresh database and **no column on an existing one**. Every test uses `:memory:`, so every test would pass while the developer's own database breaks on the first query naming the column. Add the column to the SCHEMA string **and** an idempotent `ALTER TABLE` guarded by `PRAGMA table_info(matches)`.

- [ ] **Step 1: Write the failing migration test**

Create `server/test/db-migrate.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import sqlite from 'node:sqlite'
import { openDb } from '../src/db'

describe('schema migration', () => {
  it('adds win_reason to a matches table that predates it', () => {
    // A database shaped like one written before this phase: matches exists,
    // without the column. This is what every deployed database looks like.
    const path = ':memory:'
    const old = new sqlite.DatabaseSync(path)
    old.exec(`CREATE TABLE matches (
      id TEXT PRIMARY KEY, room_code TEXT NOT NULL, started_at INTEGER NOT NULL,
      ended_at INTEGER NOT NULL, winner TEXT NOT NULL, rounds INTEGER NOT NULL,
      settings_json TEXT NOT NULL, summary_json TEXT NOT NULL)`)
    const cols = (db: sqlite.DatabaseSync) =>
      (db.prepare('PRAGMA table_info(matches)').all() as { name: string }[]).map((c) => c.name)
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
})
```

An in-memory database cannot be reopened, so the first case documents the shape rather than round-tripping it. **Verify the migration against a real file instead**: the implementer must additionally open a temp-file database with the pre-migration schema above, run `openDb` on that same path, and assert `win_reason` is present afterwards. Write that as the third case, using a path under the OS temp directory and deleting it afterwards.

- [ ] **Step 2: Run it and watch it fail**

Run: `npm test -w server -- db-migrate`
Expected: the temp-file case fails — `win_reason` absent after `openDb`.

- [ ] **Step 3: Add the column and the guarded ALTER**

In `server/src/db.ts`, add `win_reason TEXT` to the `matches` table in `SCHEMA`, and after `db.exec(SCHEMA)`:

```ts
  // CREATE TABLE IF NOT EXISTS does nothing to a table that already exists, so a
  // database written before this column needs the ALTER. Guarded on table_info
  // so it is idempotent — there is no migration framework here.
  const cols = (db.prepare('PRAGMA table_info(matches)').all() as { name: string }[]).map((c) => c.name)
  if (!cols.includes('win_reason')) db.exec('ALTER TABLE matches ADD COLUMN win_reason TEXT')
```

- [ ] **Step 4: Carry the reason from the room to the record**

`Room.winReason` is already set by `gameOver`. Add `winReason?: WinReason` to `MatchEndRecord` in `server/src/room.ts` and populate it where the record is built (`room.ts:843` builds the end record — put it beside `winner`). Add `winReason?: WinReason` to `MatchRecord` in `store.ts`, set it in `buildMatchRecord` (`match.ts`), and write it in `recordMatch`'s INSERT.

- [ ] **Step 5: Write the failing persistence test**

Add to `server/test/store-matches.test.ts`, using the file's existing fixture helpers:

```ts
it('persists the win reason so a replay can say why the match ended', () => {
  // record a match whose end carries winReason: 'exposed'
  const row = db.prepare('SELECT win_reason FROM matches WHERE id = ?').get(id) as { win_reason: string | null }
  expect(row.win_reason).toBe('exposed')
})

it('stores null when the room recorded no reason', () => {
  // a forfeit-ended match: gameOver leaves winReason undefined
  const row = db.prepare('SELECT win_reason FROM matches WHERE id = ?').get(id) as { win_reason: string | null }
  expect(row.win_reason).toBeNull()
})
```

The second case matters as much as the first: phase 2 deliberately leaves `winReason` undefined when no vote concluded, and that must round-trip as NULL rather than as the string `"undefined"`.

- [ ] **Step 6: Run the suite**

Run: `npm test -w server && npm run build`
Expected: server 246 + your new cases, build clean.

- [ ] **Step 7: Prove the tests bite**

Revert the `ALTER` and confirm the temp-file migration case fails. Revert the `winReason` assignment in `buildMatchRecord` and confirm the persistence case fails. Restore both, and report the actual messages.

- [ ] **Step 8: Commit**

```bash
git add server/src server/test
git commit -m "feat(server): persist the win reason with the match"
```

---

### Task 2: widen /api/matches/:id into a replay view

**Files:**
- Modify: `shared/wire.ts` (add `ReplayView`)
- Modify: `server/src/store.ts` (`getMatchSummary` → `getReplay`)
- Modify: `server/src/routes.ts:71`
- Modify: `client/src/screens/Profile.tsx` (the holding overlay's local `Summary` type)
- Modify: `server/test/store-matches.test.ts` (two calls to the renamed function)
- Test: `server/test/api.test.ts`

**Interfaces:**
- Produces: `ReplayView` in `shared/wire.ts`, consumed by Task 4's screen.
- Consumes: `matches.win_reason` from Task 1.

The endpoint returns a bare `MatchSummary` today, so the screen cannot say who won, whether *you* won, what you earned, or which room it was. Widen it to carry the header's facts alongside the summary.

- [ ] **Step 1: Define the wire shape**

In `shared/wire.ts`:

```ts
/** Everything the replay screen renders. `me` is the requesting player's own
    seat — the endpoint is seat-gated, so there is always exactly one. */
export type ReplayView = {
  id: string
  roomCode: string
  endedAt: number
  rounds: number
  winner: Winner
  /** absent for matches recorded before the reason was persisted, and for
      endings the room could not attribute — render the side line alone. */
  winReason?: WinReason
  me: { role: Role; word: string | null; won: boolean; coins: number }
  summary: MatchSummary
}
```

`MatchSummary` moves into `shared/wire.ts` alongside it — the client needs the type and phase 3 established that wire shapes live there. Re-export it from `store.ts` so existing server importers do not change.

- [ ] **Step 2: Write the failing endpoint test**

Add to `server/test/api.test.ts`, using the file's existing helpers:

```ts
it('returns the header facts a replay needs, not just the summary', async () => {
  const view = await (await get(`/api/matches/${matchId}`, token)).json()
  expect(view.roomCode).toBe('ABCD')
  expect(view.winner).toBe('civilian')
  expect(view.me.won).toBe(true)
  expect(typeof view.me.coins).toBe('number')
  expect(view.summary.rounds.length).toBeGreaterThan(0)
})

it('still refuses a match the requester did not play', async () => {
  const other = await signIn('Somebody Else')
  expect((await get(`/api/matches/${matchId}`, other.token)).status).toBe(404)
})

it('gives each player their own seat in me', async () => {
  // two players in one match: each sees their own role, word, won and coins
  const a = await (await get(`/api/matches/${matchId}`, tokenA)).json()
  const b = await (await get(`/api/matches/${matchId}`, tokenB)).json()
  expect(a.me.role).not.toBe(b.me.role)
  expect(a.me.won).not.toBe(b.me.won)
})
```

The third case is the one that matters most: `me` is built from the viewer's row, and a mistake there shows one player another player's role and word — which in this game is the secret the whole match is about.

- [ ] **Step 3: Run it and watch it fail**

Run: `npm test -w server -- api`
Expected: `view.roomCode` undefined.

- [ ] **Step 4: Rename and widen the store function**

`getMatchSummary` becomes `getReplay(db, matchId, viewerId): ReplayView | null`.

**Two existing tests call it** — `server/test/store-matches.test.ts:72` and `:73`. **Rename both call sites; do not delete either.** The second is `getMatchSummary(db, 'm1', outsider.id)` returning null, and it is the only unit-level coverage of the seat gate that stops one player reading another's match. It must survive verbatim apart from the new name, and its assertion must still be that a non-participant gets nothing. **Keep the seat gate exactly as it is** — the existing `SELECT 1 FROM match_players WHERE match_id = ? AND user_id = ?` is what stops one player reading another's match, and it must run before anything else. Then read the match row and the viewer's own `match_players` row, and assemble the view. Update the route at `routes.ts:71`.

- [ ] **Step 5: Keep the holding overlay compiling**

`Profile.tsx` fetches this endpoint into a local `Summary` type. Point it at `ReplayView` and read `.summary` where it read the payload directly. This is a holding change — Task 4 deletes the overlay entirely — so keep it minimal.

- [ ] **Step 6: Run everything**

Run: `npm test -w server && npm test -w client && npm run build`

- [ ] **Step 7: Prove the seat gate still holds**

Delete the `if (!seat) return null` line and confirm the "refuses a match the requester did not play" case fails. Restore it and report the message. That gate is the only thing standing between a player and every other player's secret word.

- [ ] **Step 8: Commit**

```bash
git add shared/wire.ts server/src server/test client/src/screens/Profile.tsx
git commit -m "feat(server): widen the match endpoint into a replay view"
```

---

### Task 3: the pure layer

**Files:**
- Modify: `client/src/stage/result-format.ts`
- Create: `client/src/screens/replay-format.ts`
- Test: `client/test/result-format.test.ts`, `client/test/replay-format.test.ts` (create)

**Interfaces:**
- Produces: `verdictLine(round, summary, t): string`, `guessLine(summary, t): string | null`, and `replayHeadline`/`replayReason` reusing the narrowed helpers.
- Consumes: `ReplayView` from Task 2.

**Reuse the sentence logic; do not copy it.** `resultHeadline` and `resultReason` compose exactly the two sentences this header needs, but they are typed against `ClientRoomState`. Narrow their parameters to only the fields they read, so both the live result sheet and the replay satisfy them:

```ts
type WonInput = { winner?: Winner; you: { role?: Role } }
type ReasonInput = { winner?: Winner; winReason?: WinReason; round: number }
```

TypeScript is structural, so `ClientRoomState` still satisfies both and the result sheet needs no change. Adapt the `ReplayView` at the call site — `{ winner: v.winner, winReason: v.winReason, round: v.rounds }` — rather than reshaping the wire type to please a function.

**The `round` field is a trap worth naming.** `res_exposed` interpolates `{n}` as the round the impostors were voted out, and on the live sheet that is `state.round`, the round the match ended in. On a replay the equivalent is `v.rounds`, the match's round count. They mean the same thing only because a match ends in its last round — write that reasoning as a comment at the call site, because it is not obvious and a future edit could pass the wrong one.

- [ ] **Step 1: Narrow the two signatures and confirm the stage still compiles**

Change the parameter types as above. Run `npm run build` — `Stage.tsx` and `ResultSheet.tsx` must compile untouched. If either needs a change, the narrowing is wrong; report rather than adjusting the callers.

- [ ] **Step 2: Write the failing replay-format tests**

Create `client/test/replay-format.test.ts`, following the house style in `client/test/hud-format.test.ts` (a fake `t` returning the key with its params appended):

```ts
describe('verdictLine', () => {
  it('names who went out and what they turned out to be', () => {
    const r = { round: 2, clues: [], votes: [], counts: {}, eliminatedId: 'u1', revealedRole: 'undercover' as const }
    expect(verdictLine(r, summary, t)).toBe('replay_out{name=Minh,role=role_undercover}')
  })

  it('says nobody went out on a tied vote', () => {
    const r = { round: 3, clues: [], votes: [], counts: {}, eliminatedId: null }
    expect(verdictLine(r, summary, t)).toBe('replay_nobody')
  })

  it('does not claim a role when the round recorded none', () => {
    // revealedRole is optional on the wire; an eliminated player with no
    // recorded role must not be reported as a Civilian
    const r = { round: 1, clues: [], votes: [], counts: {}, eliminatedId: 'u1' }
    expect(verdictLine(r, summary, t)).toBe('replay_out_norole{name=Minh}')
  })
})

describe('guessLine', () => {
  it('returns null when no Mr. White guessed', () => {
    expect(guessLine({ ...summary, mrWhiteGuess: undefined }, t)).toBeNull()
  })

  it('reads differently for a right and a wrong guess', () => {
    const right = guessLine({ ...summary, mrWhiteGuess: { userId: 'u2', word: 'trứng', correct: true } }, t)
    const wrong = guessLine({ ...summary, mrWhiteGuess: { userId: 'u2', word: 'trứng', correct: false } }, t)
    expect(right).not.toBe(wrong)
    expect(right).toContain('replay_guess_right')
    expect(wrong).toContain('replay_guess_wrong')
  })
})
```

The third `verdictLine` case is this phase's instance of the recurring bug. The holding overlay renders `role_${r.revealedRole ?? 'civilian'}` — stating "Civilian" as fact when the round recorded no role at all. It is unreachable today, but it is written as a claim, and a new key (`replay_out_norole`) costs less than an untrue one.

- [ ] **Step 3: Run, watch fail, implement, run**

Run: `npm test -w client -- replay-format`

- [ ] **Step 4: Add the i18n keys to both dictionaries**

| key | vi | en |
|---|---|---|
| `replay_out_norole` | `{name} bị loại` | `{name} was voted out` |
| `replay_guess_right` | `{name} đoán đúng "{word}"` | `{name} guessed "{word}" — right` |
| `replay_guess_wrong` | `{name} đoán "{word}" — sai` | `{name} guessed "{word}" — wrong` |
| `replay_earned` | `Nhận được` | `Earned` |
| `back` | `← Quay lại` | `← Back` |
| `replay_gone` | `Không tìm thấy ván này` | `That match could not be found` |
| `replay_failed` | `Không tải được ván đấu` | `Could not load the match` |

Check each against both files first — `round_n`, `replay_out`, `replay_nobody` and `replay_guess` already exist. Reuse what fits; if `replay_guess` is superseded by the two new keys, say so and leave it for the phase-end sweep rather than deleting it here.

- [ ] **Step 5: Commit**

```bash
git add client/src client/test
git commit -m "feat(client): pure helpers for the replay, sharing the result sentences"
```

---

### Task 4: the replay screen

**Files:**
- Create: `client/src/screens/Replay.tsx`
- Modify: `client/src/App.tsx` (route `replay`)
- Modify: `client/src/screens/Profile.tsx` (delete the overlay, its fetch, its state and `nameOf`)
- Modify: `client/src/ui.css`
- Modify: `client/src/styles.css` (delete `.replay`)

**Interfaces:**
- Consumes: `ReplayView` (Task 2), the helpers (Task 3), `AppShell`, `useRoute`, `Face`, `.card.paper`, `.rolechip`, `.reveal`, `.coin`.

Spec §5.5. **Mobile: full page. Desktop: a 480px right drawer over `/me`.** That is the one structural requirement here, and it means the route renders Profile *and* the drawer at ≥900px, and the drawer alone below it.

**Task 3 did not add `replay_round`** — `round_n` already reads `Vòng {n}` / `Round {n}` and it reused that rather than adding a synonym. Call `t('round_n', { n })`. It also left `replay_guess` in place, superseded by `replay_guess_right` / `replay_guess_wrong`, for the phase-end sweep.

- [ ] **Step 1: Write the screen**

Structure, with the exact classes:

```tsx
<div className="replaydrawer">
  <div className="card paper stack">
    <button className="btn ghost sm" onClick={() => navigate('/me', { replace: true })}>{t('back')}</button>
    <div className={`big-res ${head.won ? 'win' : 'lose'}`}>{head.text}</div>
    <div className="u-dim u-small">{reason}</div>
    <div className="row between">
      <span className="u-label">{t('replay_earned')}</span>
      <span className="coin lg"><i />+{v.me.coins}</span>
    </div>
    <div className="reveal">{/* avatar, name, role in role colour, word */}</div>
  </div>

  {v.summary.rounds.map((r) => (
    <section key={r.round} className="card stack">
      <h3>{t('round_n', { n: r.round })}</h3>
      {r.clues.map((c, i) => (
        <div key={i} className="cluebubble">
          <Face idx={avatarOf(c.userId)} size={28} />
          <div><div className="u-small u-dim">{nameOf(c.userId)}</div><p>{c.text}</p></div>
        </div>
      ))}
      <div className="rolechip">{verdictLine(r, v.summary, t)}</div>
    </section>
  ))}
  {guess && <p className="u-dim">{guess}</p>}
</div>
```

**The clue text carries no name prefix.** The holding overlay renders `<b>{name}:</b> {text}`; spec §5.5 says the clue is "shown as submitted; no name prefix is added". The name goes above the bubble, not inside the sentence. This matters because a clue is a thing a player actually typed, and prefixing it changes what they said.

**Add a `back` key to both dictionaries** (vi `← Quay lại`, en `← Back`). Phase 3 deleted the old one in its orphan sweep, having verified it had no consumers — this screen is its first consumer since, so it comes back as a new key rather than a revival.

- [ ] **Step 2: Handle the states the screen can be in**

Four, and they must be distinguishable: not yet loaded, loaded, **not found or not yours** (the endpoint 404s), and **failed**. The endpoint returns 404 both for a match that does not exist and for one the viewer did not play — the client cannot tell those apart and **must not guess**; one message covers both. A failed request is not a 404 and must not render as one. Phase 3's `/rank` screen has the pattern to follow.

- [ ] **Step 3: Route it, and delete the overlay**

In `App.tsx`, `route.name === 'replay'` renders Profile with the drawer at ≥900px and `<Replay />` alone below. Remember phase 3's lesson: use one media boundary expression, `(min-width:900px)`, matching the stylesheet exactly — do not introduce a `max-width:899px` twin.

From `Profile.tsx`, delete the overlay markup, the `summary` state, the fetch effect, `replayRow`, `nameOf`, and the now-unused imports. From `styles.css`, delete `.replay`. Grep each before deleting.

- [ ] **Step 4: Append the CSS**

```css
.replaydrawer{display:flex;flex-direction:column;gap:12px}
.cluebubble{display:flex;gap:10px;align-items:flex-start}
.cluebubble p{margin:2px 0 0;background:var(--paper2);color:var(--paper-ink);
  padding:8px 12px;border-radius:var(--r-m)}
@media (min-width:900px){
  .replaydrawer{position:fixed;right:0;top:0;bottom:0;width:480px;z-index:60;
    overflow-y:auto;padding:20px;background:var(--ink);border-left:1px solid var(--line)}
}
```

- [ ] **Step 5: Verify in a browser**

The client suite has no jsdom, so this screen is a browser check. Load the app in a same-origin iframe sized to the target dimensions — the technique this project has used throughout; the stage's `deviceframe` trick applies only to the stage.

Play a real match to game over with `PORT=3011 node scripts/bots.mjs CODE`, then open its replay from Profile and check:
- The headline says whether **you** won, in `--safe` or `--signal`.
- The reason line is present for this match — it was recorded after Task 1 — and a match recorded *before* this phase shows the side line with no reason and no dangling separator. Use an older row from the existing database for that second case; if none exists, say so rather than claiming you checked it.
- The coins match what that match paid.
- Every player appears in the reveal grid with their role in the role colour and their word.
- Clues read exactly as submitted, with the name above rather than prefixed.
- At 1440×900 the drawer sits over `/me` at 480px with Profile visible behind; at 390×844 it is the whole page.
- A match id you did not play renders the not-found message, not a blank screen.

- [ ] **Step 6: Run everything and commit**

Run: `npm run build && npm test -w client && npm test -w server`

```bash
git add client/src
git commit -m "feat(client): the replay screen"
```

---

## What this phase deliberately does not do

- **No backfill of `win_reason` for existing matches.** The reason was not recorded; inventing one from the summary is the forbidden option 3 above.
- **The two-Mr.-White guess slot** stays single, so in a room with two Mr. Whites only the last guess is stored and the replay shows only that one. Carried from phase 2; fixing it is a data-model change.
- **No error boundary.** Carried from phase 3 and still true app-wide: any render-time throw blanks the page rather than one panel. It wants its own change.

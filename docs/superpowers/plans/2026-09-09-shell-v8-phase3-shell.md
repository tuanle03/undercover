# Shell v8 Phase 3 — Shell Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the app real URLs and a real navigation shell, and rebuild every screen outside the room — Login, Home, Profile, Leaderboard — on the v8 design system, retiring the `styles.css` primitives that `ui.css` replaces.

**Architecture:** A tiny hand-rolled router (`client/src/router.ts`) replaces the state-based screen switch in `App.tsx`; there is no routing library and none is added. `AppShell` wraps the four out-of-room screens with a top nav (≥900px) or a bottom tab bar (<900px); `/r/:code` renders the stage with no shell. Screens read the existing `/api/*` endpoints; three server changes are needed — guest login in Google mode, `createdAt` on the user payload, and a `me` row on the leaderboard.

**Tech Stack:** React 18 + Vite + TypeScript, `node:sqlite`, Express, vitest (no jsdom, no testing-library on the client — pure functions are the testable surface).

**Spec:** `docs/superpowers/specs/2026-09-08-shell-v8-design.md` — §4 routing, §5 screens, §8 auth, §9 rollout item 3.

## Global Constraints

- Colour tokens are fixed roles, copied verbatim from spec §3: `--lamp` #FFB454 is **every** primary action; `--coin` #FFC85C is **coin amounts only**; `--safe` #3DDC97 / `--signal` #FF4D5E / `--wild` #B48CFF are **Civilian / Undercover / Mr. White and nothing else** (`--safe` doubles as "won", `--signal` as "destructive"); `--info` #4DD6FF is informational rows; `--paper` #F2E7C9 is content you *read*.
- Type scale: 34 / 24 / 18 / 15 / 13 / 12-label. **Labels are the only uppercase text.**
- Radius: 8 small chips / 14 buttons and inputs / 22 cards and sheets. Spacing steps 4 / 8 / 12 / 16 / 20 / 28.
- Touch targets ≥ 48px on phones; icon buttons 44px.
- No emoji as system icons — coin, mic, chat and roles are SVG or CSS. Emoji only for avatars and reactions.
- One motion moment per phase change; honour `prefers-reduced-motion`.
- The product is **single-theme by design**. Do not add dark/light theming.
- Vietnamese is the primary dictionary. `client/src/i18n/vi.ts` and `en.ts` must stay **key-for-key identical** — every task that adds a key adds it to both.
- Never assert something the client cannot know. A label that could be false in a reachable case is a defect, not a nitpick. (Phase 2 shipped five such labels before they were caught.)
- **Never use a bare `.chip` class.** `stage.css:318` owns a top-level `.chip` for the setup picker, and `main.tsx` loads `stage.css` after `ui.css`, so any `.chip` rule added here loses the cascade app-wide and silently inherits the picker's styling. The v8 chip is `.rolechip`, with `civ` / `uc` / `mw` / `win` / `lose` / `live` modifiers. This is the same trap phase 1 hit and documented at `ui.css:34`.
- Out of scope, do not build: seasons or weekly boards, friends, shop or cosmetics, new avatars, game-rule changes, diorama-engine changes. The leaderboard's "Tất cả / Tuần này" toggle is **explicitly dropped** (spec §5.4).

## Where this phase starts

Branch `feat/shell-v8-phase3`, based on `feat/shell-v8-phase2` (PR #5, open). Phase 2 is not merged; phase 3 builds on it because `ui.css` and the `#stage`-scoped collision rules come from phases 1–2.

Baselines before Task 1: **server 237, client 53**, `npm run build` clean.

## What exists today (verified, not assumed)

- **There is no router.** `client/src/App.tsx` renders `!me ? <Login/> : !state ? <Home/> : <Stage/>`. The URL is never read except `Home`'s `codeFromUrl()` regex, and never written except two `history.replaceState` calls at `Home.tsx:36` and `:42`.
- **Profile is not a route.** `Home` toggles it with `useState` (`Home.tsx:14,18`) and passes `onClose`.
- **There is no leaderboard screen.** `Profile.tsx:46` fetches `/api/leaderboard` into a tab.
- `/auth/guest` returns **404 under `AUTH_MODE=google`** (`server/src/routes.ts:35`). Spec §8 requires it to work in both modes.
- `publicUser` (`routes.ts:11`) omits `createdAt`, which Profile's "Tham gia {date}" needs. The column exists on `users`.
- `getLeaderboard` (`store.ts:290`) returns a bare `LeaderRow[]` top-50 with no rank and no `me`.
- `ui.css` already has: `btn`, `card`, `card.paper`, `rolechip` (+ `civ`/`uc`/`mw`), `coin`, `tabs`, `stack`, `grow`, `result`, `earn`, `reveal`. It does **not** have `chip` — see the Global Constraint above.
- `ui.css` is **missing**: `input`, `code-boxes`, `card.flat`, `tier`, `tile`, `bar`, `list`/`it`, `topnav`, `tabbar`, `mtop`.
- `styles.css` owns `.card`, `.btn`, `.tabs`, `.list .row` — which is why phase 1 and 2 scoped their versions under `#stage`. Retiring those rules in Task 3 is what lets the scoping come off — which is why Task 3 comes before any screen is built.

---

### Task 1: tier and router — the two pure modules

**Files:**
- Create: `shared/tier.ts`
- Create: `client/src/router.ts`
- Test: `client/test/tier.test.ts`
- Test: `client/test/router.test.ts`

**Interfaces:**
- Produces: `tierFor(coins: number): Tier` where `type Tier = 'bronze' | 'silver' | 'gold'`; `parsePath(path: string): Route` where `type Route = { name: 'home' | 'rank' | 'me' | 'replay' | 'room' | 'notfound'; params: Record<string, string> }`; `useRoute(): Route`; `navigate(path: string, opts?: { replace?: boolean }): void`.
- Consumes: nothing.

`parsePath` is exported separately from `useRoute` because the client test suite has **no jsdom** — the parser is testable, the hook is not.

- [ ] **Step 1: Write the failing tier test**

Create `client/test/tier.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { tierFor } from '../../shared/tier'

describe('tierFor', () => {
  it('places the thresholds where the spec says', () => {
    expect(tierFor(0)).toBe('bronze')
    expect(tierFor(199)).toBe('bronze')
    expect(tierFor(200)).toBe('silver')   // 200 is silver, not bronze
    expect(tierFor(499)).toBe('silver')
    expect(tierFor(500)).toBe('gold')     // 500 is gold, not silver
    expect(tierFor(10000)).toBe('gold')
  })

  it('does not fall off the bottom on a negative balance', () => {
    expect(tierFor(-1)).toBe('bronze')
  })
})
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npm test -w client -- tier`
Expected: FAIL, cannot resolve `../../shared/tier`.

- [ ] **Step 3: Write `shared/tier.ts`**

```ts
export type Tier = 'bronze' | 'silver' | 'gold'

/** Spec §5.6: bronze < 200 ≤ silver < 500 ≤ gold. Client-only, never persisted. */
export function tierFor(coins: number): Tier {
  if (coins >= 500) return 'gold'
  if (coins >= 200) return 'silver'
  return 'bronze'
}
```

- [ ] **Step 4: Write the failing router test**

Create `client/test/router.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { parsePath } from '../src/router'

describe('parsePath', () => {
  it('parses the five paths from spec §4', () => {
    expect(parsePath('/')).toEqual({ name: 'home', params: {} })
    expect(parsePath('/rank')).toEqual({ name: 'rank', params: {} })
    expect(parsePath('/me')).toEqual({ name: 'me', params: {} })
    expect(parsePath('/me/history/abc-123')).toEqual({ name: 'replay', params: { id: 'abc-123' } })
    expect(parsePath('/r/YHXN')).toEqual({ name: 'room', params: { code: 'YHXN' } })
  })

  it('upper-cases a room code so /r/yhxn and /r/YHXN are the same room', () => {
    expect(parsePath('/r/yhxn')).toEqual({ name: 'room', params: { code: 'YHXN' } })
  })

  it('rejects a room code that is not four letters', () => {
    expect(parsePath('/r/ABC').name).toBe('notfound')
    expect(parsePath('/r/ABCDE').name).toBe('notfound')
    expect(parsePath('/r/12AB').name).toBe('notfound')
  })

  it('ignores a trailing slash and a query string', () => {
    expect(parsePath('/rank/')).toEqual({ name: 'rank', params: {} })
    expect(parsePath('/me?tab=history')).toEqual({ name: 'me', params: {} })
  })

  it('calls anything else notfound rather than guessing', () => {
    expect(parsePath('/nope').name).toBe('notfound')
    expect(parsePath('/me/history').name).toBe('notfound')
    expect(parsePath('/me/history/').name).toBe('notfound')
  })
})
```

- [ ] **Step 5: Run it and watch it fail**

Run: `npm test -w client -- router`
Expected: FAIL, cannot resolve `../src/router`.

- [ ] **Step 6: Write `client/src/router.ts`**

```ts
import { useEffect, useState } from 'react'

export type RouteName = 'home' | 'rank' | 'me' | 'replay' | 'room' | 'notfound'
export type Route = { name: RouteName; params: Record<string, string> }

/** Pure so it can be tested — the client suite has no jsdom. */
export function parsePath(raw: string): Route {
  const path = raw.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/'
  if (path === '/') return { name: 'home', params: {} }
  if (path === '/rank') return { name: 'rank', params: {} }
  if (path === '/me') return { name: 'me', params: {} }
  const replay = path.match(/^\/me\/history\/(.+)$/)
  if (replay) return { name: 'replay', params: { id: replay[1] } }
  const room = path.match(/^\/r\/([A-Za-z]{4})$/)
  if (room) return { name: 'room', params: { code: room[1].toUpperCase() } }
  return { name: 'notfound', params: {} }
}

const subs = new Set<() => void>()

export function navigate(path: string, opts: { replace?: boolean } = {}): void {
  if (opts.replace) history.replaceState(null, '', path)
  else history.pushState(null, '', path)
  for (const fn of subs) fn()
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parsePath(location.pathname + location.search))
  useEffect(() => {
    const sync = () => setRoute(parsePath(location.pathname + location.search))
    subs.add(sync)
    addEventListener('popstate', sync)
    return () => {
      subs.delete(sync)
      removeEventListener('popstate', sync)
    }
  }, [])
  return route
}
```

- [ ] **Step 7: Run both test files and the build**

Run: `npm test -w client && npm run build`
Expected: PASS. Client count rises from 53 to 63.

- [ ] **Step 8: Commit**

```bash
git add shared/tier.ts client/src/router.ts client/test/tier.test.ts client/test/router.test.ts
git commit -m "feat(client): tier thresholds and a pure path router"
```

---

### Task 2: the missing half of the ui.css component kit

**Files:**
- Modify: `client/src/ui.css` (append a new section at the end)

**Interfaces:**
- Produces the CSS classes Tasks 5–9 rely on: `.input`, `.code-boxes` + `.code-boxes input`, `.card.flat`, `.tier` (+ `.bronze` / `.silver` / `.gold`), `.tile`, `.bar` + `.bar > i`, `.list` + `.list .it`, `.topnav`, `.tabbar`, `.mtop`, and `.rolechip.win` / `.lose` / `.live`.
- Consumes: the `:root` tokens already in `ui.css`.

**Why this task exists, and the trap it avoids.** In phase 2 a task's markup was written against nine classes that did not exist, caught only by a scripted inventory before dispatch. I ran that inventory again for this phase: of the component names spec §3 lists, `input`, `code-boxes`, `card.flat`, `tier`, `tile`, `bar`, `list`/`it`, `topnav`, `tabbar` and `mtop` are all absent from `ui.css`. This task adds them **before** any screen is written against them.

**The collision rule, and why it is different this time.** `styles.css` currently defines `.card`, `.btn`, `.tabs` and `.list .row`, which is why phase 1 and 2 scoped their versions under `#stage`. Task 9 deletes those `styles.css` rules. Until then, the new classes here would collide on `.list`. **Name the new list item `.it`, not `.row`** — `.list .row` in `styles.css` is live on `Profile.tsx:131` until Task 7 rewrites it, and `.it` sidesteps the overlap entirely rather than fighting it with specificity. This is the mistake phase 1 made with `.chip` and had to undo.

- [ ] **Step 1: Append the kit to `client/src/ui.css`**

```css

/* ---------- shell kit (phase 3) ---------- */
/* Result chips extend .rolechip rather than introducing .chip: stage.css:318
   owns a top-level .chip for the setup picker, and main.tsx loads stage.css
   AFTER ui.css, so a .chip here would lose the cascade app-wide. */
.rolechip.win{background:rgba(61,220,151,.14);border-color:rgba(61,220,151,.5);color:var(--safe)}
.rolechip.lose{background:rgba(255,77,94,.14);border-color:rgba(255,77,94,.5);color:var(--signal)}
.rolechip.live{background:rgba(255,180,84,.14);border-color:rgba(255,180,84,.5);color:var(--lamp)}

.input{width:100%;background:var(--s1);color:var(--txt);border:1.5px solid var(--line2);border-radius:var(--r-m);
  padding:13px 15px;font:700 15px/1.2 var(--body);min-height:48px}
.input::placeholder{color:var(--mute)}
.input:focus{outline:none;border-color:var(--lamp)}
.input:disabled{opacity:.5}

.code-boxes{display:flex;gap:8px}
.code-boxes input{width:52px;height:56px;text-align:center;text-transform:uppercase;
  background:var(--s1);color:var(--txt);border:1.5px solid var(--line2);border-radius:var(--r-m);
  font:800 24px/1 var(--disp);caret-color:var(--lamp)}
.code-boxes input:focus{outline:none;border-color:var(--lamp)}

.card.flat{background:var(--s2);border-color:var(--line)}

.tier{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:var(--r-s);
  font:800 12px/1 var(--disp);letter-spacing:.06em;text-transform:uppercase;border:1px solid}
.tier.bronze{color:#C88B5A;border-color:#7A5433;background:#2A1D12}
.tier.silver{color:#C9D2E8;border-color:#5A657F;background:#1B2133}
.tier.gold{color:var(--lamp);border-color:#8A6224;background:#2A1F0C}

.tile{background:var(--s2);border:1px solid var(--line);border-radius:var(--r-m);padding:14px}
.tile .n{font:800 24px/1 var(--disp);color:var(--txt)}
.tile .k{margin-top:6px;font:800 12px/1 var(--body);letter-spacing:.06em;text-transform:uppercase;color:var(--mute)}

.bar{height:6px;border-radius:3px;background:var(--s3);overflow:hidden}
.bar>i{display:block;height:100%;border-radius:3px;background:var(--dim)}
.bar.civ>i{background:var(--safe)}
.bar.uc>i{background:var(--signal)}
.bar.mw>i{background:var(--wild)}

.list{display:flex;flex-direction:column}
.list .it{display:flex;align-items:center;gap:12px;width:100%;padding:12px 0;text-align:left;
  background:none;border:0;border-bottom:1px solid var(--line);color:var(--txt);font:700 15px/1.3 var(--body)}
.list .it:last-child{border-bottom:0}
.list .it.me{background:rgba(255,180,84,.07)}
.list .it .grow{min-width:0}

.topnav{display:flex;align-items:center;gap:20px;padding:14px 24px;border-bottom:1px solid var(--line);background:var(--s1)}
.topnav .brand{font:800 20px/1 var(--disp);color:var(--txt);margin-right:8px}
.topnav a{font:800 15px/1 var(--body);color:var(--dim);text-decoration:none;padding:8px 4px;border-bottom:2px solid transparent}
.topnav a.on{color:var(--txt);border-bottom-color:var(--lamp)}
.topnav .me{margin-left:auto;display:flex;align-items:center;gap:10px}

.mtop{display:flex;align-items:center;gap:12px;padding:12px 16px;border-bottom:1px solid var(--line);background:var(--s1)}
.mtop h1{font:800 18px/1 var(--disp);margin:0}

.tabbar{position:fixed;left:0;right:0;bottom:0;z-index:40;display:grid;grid-template-columns:repeat(3,1fr);
  background:var(--s1);border-top:1px solid var(--line);padding-bottom:env(safe-area-inset-bottom)}
.tabbar a{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;
  min-height:56px;text-decoration:none;color:var(--mute);font:800 11px/1 var(--body);letter-spacing:.04em}
.tabbar a.on{color:var(--lamp)}
```

- [ ] **Step 2: Verify every token used above exists**

Run:

```bash
grep -oE 'var\(--[a-z0-9-]+\)' client/src/ui.css | sort -u | sed 's/var(//;s/)//' \
  | while read t; do grep -q -- "$t:" client/src/ui.css || echo "MISSING $t"; done
```

Expected: no output. If a token is missing, use the nearest existing one rather than inventing a value — the palette is fixed by the Global Constraints.

- [ ] **Step 3: Confirm nothing regressed**

Run: `npm run build && npm test -w client`
Expected: build clean, 63/63. The stage and the result sheet must look unchanged — no rule added here targets an existing element, since all ten names were absent.

- [ ] **Step 4: Commit**

```bash
git add client/src/ui.css
git commit -m "feat(client): add the shell half of the ui.css component kit"
```

---

### Task 3: retire the styles.css primitives and lift the #stage scope

**Files:**
- Modify: `client/src/styles.css` (delete the primitive rules listed below)
- Modify: `client/src/ui.css` (remove the `#stage ` prefix from `.btn`, `.card`, `.row`, `.tabs` and their variants)
- Modify: `client/src/screens/Login.tsx`, `client/src/screens/Home.tsx`, `client/src/screens/Profile.tsx` (class-name patches only)

**Interfaces:**
- Produces: unscoped `.btn` (+ `pri` / `ok` / `ghost` / `danger` / `sm` / `lg` / `wide` / `icon`), `.card` (+ `paper` / `flat`), `.row` (+ `between`), `.tabs`, usable by every screen in Tasks 5–9.
- Consumes: the kit added in Task 2.

**This task must come before any screen is written.** `ui.css` currently scopes `.btn` (14 rules), `.card` (4), `.row` (2) and `.tabs` (3) under `#stage`, because `styles.css` defines its own `.card`, `.btn`, `.tabs` and `.list .row` for the out-of-room screens. Until the scope comes off, **no screen outside the room can use a v8 button or card** — the comment at `ui.css:15` says as much: "Phase 3 lifts scope." Everything after this task depends on it.

**What stays scoped, deliberately.** `.banner` keeps its `#stage ` prefix. `ui.css`'s `.banner` is the stage's phase banner; `styles.css`'s `.banner` is the connection toast rendered by `components/ConnectionBanner.tsx`. They are two different components that happen to share a word, so unscoping would break the toast. Leave all 6 `#stage .banner` rules alone and leave the `styles.css` `.banner` rules alone.

**What styles.css keeps.** The global reset and page frame are not primitives and are still load-bearing: `*`, `html, body, #root`, `body`, `::selection`, `h1, h2, h3`, `h1`, `.screen`, `.muted`, `.lang-switch`, `.banner` (+ `.banner.error` and the `banner-in` keyframes), `.profile-chip`, `.profile-head`, `.profile-card`, `.stat-table`, `.replay`, `.avatar-grid`. Tasks 6–9 remove most of the rest as each screen is rewritten; do not remove them here on the assumption they are dead.

- [ ] **Step 1: Delete the four primitive blocks from `client/src/styles.css`**

Delete exactly these rules and nothing else:

- the `/* ---------- primitives (home only) ---------- */` block: `.card`, `.btn`, `.btn:active`, `.btn:disabled`, `.btn:focus-visible`, `.btn-primary`
- `.screen input, .screen textarea`, `.screen input:focus, .screen textarea:focus`, `.screen input::placeholder`
- `.tabs` and `.tabs .on`
- `.list .row` and `.list .row.me`

Leave the section comment in place if other rules still sit under it.

- [ ] **Step 2: Lift the scope in `client/src/ui.css`**

Remove the leading `#stage ` from every `.btn`, `.card`, `.row` and `.tabs` rule. Do this by matching each selector, not with a blanket find-and-replace — `#stage .banner`, `#stage .dock`, `#stage .hud-top` and the rest must keep their prefix.

Then delete the now-stale comment at `ui.css:15` ("Scoped to #stage to avoid collisions with Login/Home/Profile buttons. Phase 3 lifts scope.") and replace it with a line saying the scope was lifted in phase 3 once `styles.css` gave up its primitives.

**Two specificity traps, both of which bit earlier phases.** First, `html[data-vw="phone"] #stage .dock .btn.lg` and `html[data-vw="phone"] #stage .result .card` were written with `#stage` in the middle *specifically* to outrank the id-scoped base rules. Once the base rules lose their id, these overrides outrank them by even more, so they still win — but verify rather than assume. Second, after unscoping, `.card` (0,1,0) and `.list .it` (0,2,0) coexist; nothing in the kit sets the same property on both, but check if you add anything.

- [ ] **Step 3: Patch the three existing screens' class names**

These screens are rewritten in Tasks 6–8, but they must keep working now.

- `Login.tsx`: `className="btn btn-primary"` → `className="btn pri"`; the bare `<input>` gains `className="input"`.
- `Home.tsx`: both `className="btn btn-primary"` → `className="btn pri"`; the plain `className="btn"` stays as it is; the `<input>` gains `className="input"`.
- `Profile.tsx`: every `className="btn btn-primary"` → `className="btn pri"`; `className="row"` → `className="it"` (this is what lets `.list .row` go); any bare `<input>` gains `className="input"`.

Search each file for `btn-primary` and for `className="row"` and fix every hit — do not rely on this list being exhaustive; report any additional occurrence you find.

- [ ] **Step 4: Verify in a browser, at both sizes**

This is the highest-risk task in the phase and the suite cannot see any of it — there is no jsdom. Start the app and check, at 1440×900 and at 390×844:

1. **Login** — the button is a v8 lamp button, the name input has the v8 border and focus ring, nothing is unstyled.
2. **Home** — buttons and the card render; the code input is legible; the profile chip still works.
3. **Profile** — open it, walk both tabs, and confirm the history list rows still have their separators and the avatar grid still lays out.
4. **The stage** — join a room and play to a vote. The dock buttons, the word pill, the phase banner and the connection toast must all look exactly as they did before this task. The banner is the one to look at hardest, since it is the component deliberately left scoped.
5. **The result sheet** — reach a game over and confirm the sheet's card, its buttons and the phone bottom-sheet corners are unchanged.

Report what you actually saw for each of the five, not what you expect.

- [ ] **Step 5: Confirm no rule was orphaned**

Run:

```bash
for c in btn card row tabs banner; do
  echo "== .$c"; grep -n "^\.$c[ ,.{:]" client/src/ui.css | head -3
  grep -n "\.$c[ ,.{:]" client/src/styles.css | head -3
done
```

Expected: `.btn`, `.card`, `.row` and `.tabs` appear unscoped in `ui.css` and are **absent** from `styles.css`; `.banner` appears in `styles.css` and only as `#stage .banner` in `ui.css`.

- [ ] **Step 6: Run everything and commit**

Run: `npm run build && npm test -w client && npm test -w server`
Expected: build clean, client 63, server 237.

```bash
git add client/src/ui.css client/src/styles.css client/src/screens
git commit -m "refactor(client): retire the styles.css primitives and unscope the v8 kit"
```

---

### Task 4: the three server changes the shell needs

**Files:**
- Modify: `server/src/routes.ts:11` (publicUser), `:35` (guestLogin guard), `:77` (leaderboard route)
- Modify: `server/src/store.ts:285-302` (`LeaderRow`, `getLeaderboard`)
- Modify: `client/src/api.ts` (`Me` gains `createdAt`)
- Modify: `client/src/screens/Profile.tsx:46` (consumes the new leaderboard shape)
- Modify: `server/test/api.test.ts:78` (consumes the new leaderboard shape)
- Test: `server/test/api.test.ts`, `server/test/store-matches.test.ts`

**Interfaces:**
- Produces: `GET /api/leaderboard` → `{ rows: LeaderRow[]; me?: LeaderRow & { rank: number } }`; `Me` gains `createdAt: number`; `POST /auth/guest` works under both auth modes.
- Consumes: nothing from earlier tasks.

**This is a breaking response-shape change.** `/api/leaderboard` currently returns a bare array and has exactly two consumers: `client/src/screens/Profile.tsx:46` and `server/test/api.test.ts:78`. Both are listed above and both must be updated in this task, or the build and the suite break.

- [ ] **Step 1: Write the failing tests**

Add to `server/test/api.test.ts`:

```ts
it('lets a guest sign in under google mode too', async () => {
  process.env.AUTH_MODE = 'google'
  const res = await post('/auth/guest', { displayName: 'Khách' })
  expect(res.status).toBe(200)
  const body = await res.json()
  expect(body.user.displayName).toBe('Khách')
  expect(typeof body.token).toBe('string')
})

it('still refuses a google login under guest mode', async () => {
  process.env.AUTH_MODE = 'guest'
  expect((await post('/auth/google', { idToken: 'x' })).status).toBe(404)
})

it('puts createdAt on the user payload so the profile can show a join date', async () => {
  const { token } = await signIn('Ai đó')
  const me = await (await get('/api/me', token)).json()
  expect(typeof me.createdAt).toBe('number')
  expect(me.createdAt).toBeGreaterThan(0)
})

it('returns the leaderboard as rows plus my own row', async () => {
  const { token } = await signIn('Tôi')
  const board = await (await get('/api/leaderboard', token)).json()
  expect(Array.isArray(board.rows)).toBe(true)
  expect(board.me?.rank).toBe(1) // only player, so rank 1
})

it('omits me for an unauthenticated request', async () => {
  const board = await (await get('/api/leaderboard')).json()
  expect(board.me).toBeUndefined()
})
```

Match the existing helpers in that file — read the top of `api.test.ts` and reuse whatever it already has for `get`, `post` and signing in rather than writing new ones. If a helper does not exist under that name, use the file's own idiom; do not add a second helper that does the same job.

Add to `server/test/store-matches.test.ts`, inside the existing `describe('stats and leaderboard')`:

```ts
it('ranks a player below everyone with more coins', () => {
  // three users; give them 300 / 200 / 100 coins through the existing helpers
  // in this file, then:
  const board = getLeaderboard(db, 'coins')
  expect(board.rows.map((r) => r.coins)).toEqual([300, 200, 100])
  expect(rankOf(db, 'coins', thirdUserId)).toBe(3)
})

it('breaks a coin tie by wins, the same way the ordering does', () => {
  // two users on equal coins, one with more wins
  expect(rankOf(db, 'coins', fewerWinsUserId)).toBe(2)
})
```

Use the file's existing fixture helpers to create users and matches; do not hand-roll SQL in the test.

- [ ] **Step 2: Run them and watch them fail**

Run: `npm test -w server`
Expected: the five API cases fail (404 on guest-under-google, `createdAt` undefined, `board.rows` undefined) and the two store cases fail on `rankOf` not existing.

- [ ] **Step 3: Drop the guest guard**

In `server/src/routes.ts`, delete the `authMode() !== 'guest'` line from `guestLogin`:

```ts
const guestLogin = (req: Request, res: Response) => {
  /* spec §8: guest accounts work in BOTH modes — a player without a Google
     account still gets to play. /auth/google keeps its google-only guard. */
  const name = String(req.body?.displayName ?? '').trim() || 'Player'
  const { token, user } = loginGuest(db, name.slice(0, 20))
  res.json({ token, user: publicUser(user) })
}
```

Leave the `/auth/google` guard at `routes.ts:24` exactly as it is.

- [ ] **Step 4: Put `createdAt` on the payload**

`server/src/routes.ts:11`:

```ts
const publicUser = (u: User) => ({
  id: u.id, displayName: u.displayName, avatarIdx: u.avatarIdx, coins: u.coins,
  createdAt: u.createdAt,
})
```

`client/src/api.ts`:

```ts
export type Me = { id: string; displayName: string; avatarIdx: number; coins: number; createdAt: number }
```

If `User` in `server/src/store.ts` spells the field differently from `createdAt`, use the name the type actually has and keep the API field named `createdAt` — the wire shape is what the client depends on.

- [ ] **Step 5: Add rank to the store**

In `server/src/store.ts`, add beside `getLeaderboard`:

```ts
export type LeaderboardResult = { rows: LeaderRow[]; me?: LeaderRow & { rank: number } }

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
  const ahead = rows.filter((r) =>
    sort === 'wins'
      ? r.wins > mine.wins || (r.wins === mine.wins && r.coins > mine.coins)
      : r.coins > mine.coins || (r.coins === mine.coins && r.wins > mine.wins),
  ).length
  return ahead + 1
}
```

Counting in JS rather than SQL keeps the tie-break identical to the `ORDER BY` above it by construction; the row count here is the user table, which this product will not outgrow. If it ever does, this is the one function to move back into SQL.

- [ ] **Step 6: Return the new shape from the route**

`server/src/routes.ts:77`:

```ts
app.get('/api/leaderboard', (req, res) => {
  const sort = req.query.sort === 'wins' ? 'wins' : 'coins'
  const rows = getLeaderboard(db, sort)
  const user = resolveSession(db, bearer(req))
  if (!user) return res.json({ rows })
  const rank = rankOf(db, sort, user.id)
  const mine = rows.find((r) => r.userId === user.id)
    ?? { userId: user.id, displayName: user.displayName, avatarIdx: user.avatarIdx,
         coins: user.coins, wins: 0, played: 0 }
  res.json({ rows, me: rank === null ? undefined : { ...mine, rank } })
})
```

This route stays unauthenticated — `me` is simply absent without a session. Do not add `requireUser`; the leaderboard is public.

- [ ] **Step 7: Update the two consumers**

`client/src/screens/Profile.tsx:46` — change the fetch to read `.rows`:

```ts
api<{ rows: Leader[] }>('/api/leaderboard').then((b) => setBoard(b.rows)).catch(() => {})
```

This is a holding change; Task 7 rewrites the screen. `server/test/api.test.ts:78` — read `board.rows` where it read `board`.

- [ ] **Step 8: Run everything**

Run: `npm test -w server && npm test -w client && npm run build`
Expected: server 244 (237 + 7), client 63, build clean.

- [ ] **Step 9: Prove the new tests bite**

Revert the guest guard deletion and confirm the guest-under-google test fails with a 404; restore it. Then change `rankOf`'s tie-break from `>` to `>=` and confirm the tie test fails; restore it. Report both actual messages.

- [ ] **Step 10: Update the README**

Spec §8's last bullet: the README's auth section must say guest accounts work in **both** modes. Find the section that currently documents `AUTH_MODE` and correct it — it presently implies guest login is guest-mode only, which this task just made untrue. Do not rewrite the surrounding documentation.

- [ ] **Step 11: Commit**

```bash
git add server/src/routes.ts server/src/store.ts client/src/api.ts client/src/screens/Profile.tsx server/test README.md
git commit -m "feat(server): guest login in google mode, createdAt, and a ranked leaderboard"
```

---

### Task 5: AppShell and wiring the router into App

**Files:**
- Create: `client/src/components/AppShell.tsx`
- Modify: `client/src/App.tsx`
- Modify: `client/src/screens/Home.tsx:36,42` (the two `history.replaceState` calls)

**Interfaces:**
- Consumes: `useRoute`, `navigate`, `parsePath` from Task 1; `.topnav`, `.tabbar`, `.mtop`, `.tier`, `.coin` from Task 2; `tierFor` from Task 1.
- Produces: `<AppShell title={string}>{children}</AppShell>`, used by Tasks 6, 7 and 8.

After this task the app has real URLs and the existing Login / Home / Profile still render. The screens are rebuilt in later tasks; this one must not change how they look.

- [ ] **Step 1: Write `client/src/components/AppShell.tsx`**

```tsx
import type { ReactNode } from 'react'
import { useAuth } from '../auth'
import { useT, type Lang } from '../i18n'
import { navigate, useRoute } from '../router'
import { Face } from '../stage/Face'
import { tierFor } from '../../../shared/tier'

const TABS = [
  { name: 'home', path: '/', key: 'nav_play' },
  { name: 'rank', path: '/rank', key: 'nav_rank' },
  { name: 'me', path: '/me', key: 'nav_profile' },
] as const

function LangSwitch() {
  const { lang, setLang } = useT()
  return (
    <div className="tabs sm">
      {(['vi', 'en'] as Lang[]).map((l) => (
        <button key={l} className={lang === l ? 'on' : ''} onClick={() => setLang(l)}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  )
}

export default function AppShell({ title, children }: { title: string; children: ReactNode }) {
  const { me } = useAuth()
  const { t } = useT()
  const route = useRoute()
  const go = (e: React.MouseEvent, path: string) => {
    e.preventDefault()
    navigate(path)
  }

  return (
    <div className="shell">
      <nav className="topnav">
        <span className="brand">{t('app_title')}</span>
        {TABS.map((tab) => (
          <a key={tab.name} href={tab.path} className={route.name === tab.name ? 'on' : ''}
             onClick={(e) => go(e, tab.path)}>{t(tab.key)}</a>
        ))}
        <div className="me">
          <LangSwitch />
          {me && (
            <>
              <Face idx={me.avatarIdx} size={28} />
              <span>{me.displayName}</span>
              <span className={`tier ${tierFor(me.coins)}`}>{t(`tier_${tierFor(me.coins)}`)}</span>
              <span className="coin"><i />{me.coins}</span>
            </>
          )}
        </div>
      </nav>

      <div className="mtop">
        <h1>{title}</h1>
        <div className="grow" />
        <LangSwitch />
      </div>

      <main className="shell-body">{children}</main>

      <nav className="tabbar">
        {TABS.map((tab) => (
          <a key={tab.name} href={tab.path} className={route.name === tab.name ? 'on' : ''}
             onClick={(e) => go(e, tab.path)}>{t(tab.key)}</a>
        ))}
      </nav>
    </div>
  )
}
```

Both navs are always rendered and CSS decides which is visible — that keeps the breakpoint in one place instead of duplicating it in a JS media query that can disagree with the stylesheet.

- [ ] **Step 2: Add the responsive rules to `client/src/ui.css`**

Append:

```css
.shell{min-height:100dvh;display:flex;flex-direction:column}
.shell-body{flex:1;width:100%;max-width:1100px;margin:0 auto;padding:24px}
@media (max-width:899px){
  .topnav{display:none}
  .shell-body{padding:16px;padding-bottom:calc(72px + env(safe-area-inset-bottom))}
}
@media (min-width:900px){
  .mtop{display:none}
  .tabbar{display:none}
}
.tabs.sm button{font-size:12px;padding:4px 10px}
```

- [ ] **Step 3: Add the nav and tier i18n keys**

To **both** `client/src/i18n/vi.ts` and `en.ts`:

| key | vi | en |
|---|---|---|
| `nav_play` | `Chơi` | `Play` |
| `nav_rank` | `Xếp hạng` | `Ranking` |
| `nav_profile` | `Hồ sơ` | `Profile` |
| `tier_bronze` | `Đồng` | `Bronze` |
| `tier_silver` | `Bạc` | `Silver` |
| `tier_gold` | `Vàng` | `Gold` |

Check each name against both files first; if one already exists, reuse it rather than adding a duplicate, and say so in your report.

- [ ] **Step 4: Rewrite `client/src/App.tsx` around the router**

```tsx
function Router() {
  const { me, loading } = useAuth()
  const { state } = useGame()
  const route = useRoute()
  if (loading) return null
  /* Spec §4: there is no /login path. Unauthenticated, Login renders at
     whatever path was asked for and the path is kept, so /r/YHXN goes
     login -> straight into that room without a detour through Home. */
  if (!me) return <><ConnectionBanner /><Login /></>
  if (state) return <Stage />
  if (route.name === 'room') return <><ConnectionBanner /><Home /></>
  return (
    <>
      <ConnectionBanner />
      {route.name === 'me' || route.name === 'replay' ? <Profile onClose={() => navigate('/')} />
        : <Home />}
    </>
  )
}
```

`route.name === 'room'` with no `state` means the URL names a room the player has not joined yet — `Home` already reads the code out of the URL and offers to join, so it stays the screen for that case. `/rank` falls through to `Home` until Task 8 builds the screen; note that in your report so the gap is not mistaken for a bug.

- [ ] **Step 5: Replace the two `history.replaceState` calls**

`client/src/screens/Home.tsx:36` and `:42` become `navigate(\`/r/${r.code}\`, { replace: true })` and `navigate(\`/r/${code.toUpperCase()}\`, { replace: true })`. Import `navigate` from `../router`.

- [ ] **Step 6: Put the language switch in the in-room menu sheet too**

Spec §4's last line moves the language switch out of its floating pill into **two** places: the top nav / `mtop` (done above) and the in-room menu sheet. Phase 1 built that sheet in `client/src/stage/Stage.tsx`. Add the same `LangSwitch` control to it as a labelled row, matching the rows already there. Export `LangSwitch` from `AppShell.tsx` rather than writing a second copy — two copies of a control that writes shared state is how they drift apart.

The old floating `.lang-switch` pill in `styles.css` stays until Tasks 6-8 have removed its last user; check with a grep before deleting it.

- [ ] **Step 7: Verify in a browser**

Start the app, sign in, and check: the URL changes to `/r/CODE` on creating a room; browser Back leaves the room view without a reload; `/me` renders Profile directly; a hard reload of `/me` still renders Profile; `/r/YHXN` while signed out shows Login and, after signing in, lands on that room's join screen rather than Home.

- [ ] **Step 8: Run everything and commit**

Run: `npm run build && npm test -w client && npm test -w server`

```bash
git add client/src/components/AppShell.tsx client/src/App.tsx client/src/ui.css client/src/i18n client/src/screens/Home.tsx client/src/stage/Stage.tsx
git commit -m "feat(client): real URLs and the app shell"
```

---

### Task 6: Login

**Files:**
- Rewrite: `client/src/screens/Login.tsx`
- Modify: `client/src/i18n/vi.ts`, `client/src/i18n/en.ts`
- Modify: `client/src/ui.css` (append the login layout rules)

**Interfaces:**
- Consumes: `useAuth().loginGoogle`, `useAuth().loginGuest`, the unscoped `.btn` / `.card` / `.input` from Tasks 2–3.
- Produces: nothing later tasks import.

Spec §5.1. `Login` renders at whatever path was requested and never navigates — `App` swaps it out once `me` exists, and the path is preserved so `/r/YHXN` lands in that room.

**The behaviour change:** today the guest form only renders when `VITE_GOOGLE_CLIENT_ID` is unset (`Login.tsx:47`). Spec §8 makes the guest form **always** present, with the Google button above it when the client id is set. Task 4 already made the server accept it in both modes.

**Two traps armed by Task 5, found by its review — you must strip, not nest.** `client/src/styles.css:41`'s `.screen` carries `min-height:100dvh`, `max-width:480px`, `margin:0 auto` and its own `padding-bottom: calc(16px + env(safe-area-inset-bottom))`. `AppShell`'s `.shell` is already `min-height:100dvh` and its `.shell-body` is `flex:1` with a 72px bottom reservation, so a `.screen` nested inside counts the viewport height twice — guaranteed scrolling with dead space at the end — and the safe-area inset a third time, while desktop content stays pinned in a 480px column inside the 1100px body. **Remove `.screen` from the markup you write; do not wrap it.** Second, `Home`'s floating `.lang-switch` pill is `position:absolute` against the initial containing block, and `AppShell` already renders a language switch — leaving the pill puts two of them on screen at once. Delete the pill's markup from any screen you rebuild.

- [ ] **Step 1: Add the i18n keys to both dictionaries**

| key | vi | en |
|---|---|---|
| `login_eyebrow` | `Trò chơi suy luận cho 4–10 người` | `A deduction game for 4–10 players` |
| `login_or_guest` | `hoặc chơi với tên tạm` | `or play with a temporary name` |
| `login_storage_note` | `Tài khoản lưu trên trình duyệt này. Xoá dữ liệu trang hoặc đổi máy là mất lịch sử và xu.` | `Your account lives in this browser. Clearing site data or switching devices loses your history and coins.` |
| `login_enter` | `Vào chơi` | `Play` |
| `login_name_short` | `Tên cần ít nhất 2 ký tự` | `Name needs at least 2 characters` |
| `role_civ_blurb` | `Biết từ chung. Tìm kẻ lạ.` | `Knows the shared word. Find the outsider.` |
| `role_uc_blurb` | `Từ hơi khác. Đừng để lộ.` | `A slightly different word. Don't get caught.` |
| `role_mw_blurb` | `Không có từ nào. Đoán bừa cho khéo.` | `No word at all. Bluff well.` |

Check every name against both files before adding; if one exists, reuse it and say so in your report.

- [ ] **Step 2: Write the screen**

```tsx
export default function Login() {
  const { loginGoogle, loginGuest } = useAuth()
  const { t } = useT()
  const btn = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  /* keep the existing Google script-loading effect exactly as it is —
     only the surrounding markup changes */

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (trimmed.length < 2) return setError(t('login_name_short'))
    setBusy(true)
    setError(null)
    loginGuest(trimmed).catch(() => setError(t('login_failed'))).finally(() => setBusy(false))
  }

  return (
    <div className="login">
      <section className="login-pitch">
        <div className="u-label">{t('login_eyebrow')}</div>
        <h1>{t('app_title')}</h1>
        <p className="u-dim">{t('login_pitch')}</p>
        <div className="roles3">
          <div className="card flat"><span className="rolechip civ">{t('role_civilian')}</span><p className="u-small u-dim">{t('role_civ_blurb')}</p></div>
          <div className="card flat"><span className="rolechip uc">{t('role_undercover')}</span><p className="u-small u-dim">{t('role_uc_blurb')}</p></div>
          <div className="card flat"><span className="rolechip mw">{t('role_mrwhite')}</span><p className="u-small u-dim">{t('role_mw_blurb')}</p></div>
        </div>
      </section>

      <div className="card login-card stack">
        <h2>{t('login_enter')}</h2>
        {CLIENT_ID && <><div ref={btn} /><div className="divider">{t('login_or_guest')}</div></>}
        <form className="stack" onSubmit={submit}>
          <input className="input" placeholder={t('your_name')} maxLength={20}
                 value={name} onChange={(e) => { setName(e.target.value); setError(null) }} />
          <button className="btn pri lg wide" type="submit" disabled={busy}>{t('login_enter')}</button>
        </form>
        {error && <p className="u-small login-err">{error}</p>}
        <p className="u-small info-row">{t('login_storage_note')}</p>
      </div>
    </div>
  )
}
```

Three things the spec is explicit about and a reviewer will check: the name input sits inside a real `<form>` so **Enter submits**; errors render **inline under the form in `--signal`**, never as a toast; and the guest form renders whether or not `CLIENT_ID` is set.

- [ ] **Step 3: Append the layout CSS to `client/src/ui.css`**

```css
.login{min-height:100dvh;display:grid;grid-template-columns:1fr 420px;gap:48px;align-items:center;
  max-width:1100px;margin:0 auto;padding:32px}
.login h1{font:800 34px/1.1 var(--disp);margin:8px 0}
.login-card{width:100%}
.roles3{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:20px}
.roles3 p{margin:8px 0 0}
.divider{display:flex;align-items:center;gap:10px;color:var(--mute);font-size:13px}
.divider::before,.divider::after{content:"";flex:1;height:1px;background:var(--line)}
.login-err{color:var(--signal)}
.info-row{color:var(--info)}
@media (max-width:899px){
  .login{grid-template-columns:1fr;gap:24px;padding:20px;align-content:start;padding-top:40px}
  .roles3{grid-template-columns:1fr}
}
```

- [ ] **Step 4: Verify in a browser at both sizes and in both modes**

Unset `VITE_GOOGLE_CLIENT_ID` and confirm the guest form renders alone. Set it and confirm the Google button renders **above** the divider and the guest form is still there. Type one character and press Enter — the inline error appears in red under the form, no toast. Type a valid name and press Enter — you are signed in without touching the button. Check 390×844: the pitch stacks above the card and the three role cards become one column.

- [ ] **Step 5: Run and commit**

Run: `npm run build && npm test -w client`

```bash
git add client/src/screens/Login.tsx client/src/ui.css client/src/i18n
git commit -m "feat(client): rebuild Login on the v8 kit with guest-in-google"
```

---

### Task 7: Home

**Files:**
- Rewrite: `client/src/screens/Home.tsx`
- Modify: `client/src/i18n/vi.ts`, `client/src/i18n/en.ts`
- Modify: `client/src/ui.css` (append the home layout rules)
- Test: `client/test/code-input.test.ts`

**Interfaces:**
- Consumes: `AppShell` (Task 5), `navigate` (Task 1), `tierFor` (Task 1), `.code-boxes` / `.tile` / `.card.flat` (Task 2), `winRate` and `formatMatchDate` from `client/src/profile-format.ts`.
- Produces: `normalizeCode(raw: string): string` exported from `client/src/screens/code-input.ts`, reused by nothing else but tested here.

Spec §5.2. Home is wrapped in `<AppShell title={t('nav_play')}>`.

**Two traps armed by Task 5, found by its review — you must strip, not nest.** `client/src/styles.css:41`'s `.screen` carries `min-height:100dvh`, `max-width:480px`, `margin:0 auto` and its own `padding-bottom: calc(16px + env(safe-area-inset-bottom))`. `AppShell`'s `.shell` is already `min-height:100dvh` and its `.shell-body` is `flex:1` with a 72px bottom reservation, so a `.screen` nested inside counts the viewport height twice — guaranteed scrolling with dead space at the end — and the safe-area inset a third time, while desktop content stays pinned in a 480px column inside the 1100px body. **Remove `.screen` from the markup you write; do not wrap it.** Second, `Home`'s floating `.lang-switch` pill is `position:absolute` against the initial containing block, and `AppShell` already renders a language switch — leaving the pill puts two of them on screen at once. Delete the pill's markup from any screen you rebuild.

- [ ] **Step 1: Write the failing test for the code parser**

The paste rule is the one piece of Home with real logic, and it is the piece a browser check is worst at covering. Create `client/test/code-input.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { normalizeCode } from '../src/screens/code-input'

describe('normalizeCode', () => {
  it('upper-cases and keeps only letters', () => {
    expect(normalizeCode('yhxn')).toBe('YHXN')
    expect(normalizeCode('y-h x n')).toBe('YHXN')
    expect(normalizeCode('y1h2x3n4')).toBe('YHXN')
  })

  it('pulls the code out of a pasted room URL', () => {
    expect(normalizeCode('http://localhost:5173/r/YHXN')).toBe('YHXN')
    expect(normalizeCode('/r/yhxn')).toBe('YHXN')
  })

  it('never returns more than four characters', () => {
    expect(normalizeCode('ABCDEFGH')).toBe('ABCD')
  })

  it('returns empty for input with no letters', () => {
    expect(normalizeCode('1234')).toBe('')
  })
})
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npm test -w client -- code-input`
Expected: FAIL, cannot resolve `../src/screens/code-input`.

- [ ] **Step 3: Write `client/src/screens/code-input.ts`**

```ts
/** Accepts a raw paste — a bare code, or a /r/CODE URL — and returns at most
    four upper-case letters. Anything else is dropped rather than guessed at. */
export function normalizeCode(raw: string): string {
  const fromUrl = raw.match(/\/r\/([A-Za-z]{4})/)
  const source = fromUrl ? fromUrl[1] : raw
  return source.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4)
}
```

- [ ] **Step 4: Run it and watch it pass**

Run: `npm test -w client -- code-input`
Expected: PASS. Client count rises to 67.

- [ ] **Step 5: Add the i18n keys to both dictionaries**

| key | vi | en |
|---|---|---|
| `home_rules_line` | `Cần 4 người để bắt đầu, tối đa 10` | `4 players to start, 10 at most` |
| `home_create` | `Tạo phòng mới` | `New room` |
| `home_go` | `Vào` | `Go` |
| `home_last_match` | `Ván gần nhất` | `Last match` |
| `home_howto` | `Cách chơi 60 giây` | `How to play in 60 seconds` |
| `home_daily` | `Thưởng hằng ngày` | `Daily bonus` |
| `home_daily_claimed` | `Đã nhận hôm nay` | `Claimed today` |
| `stat_played` | `Ván` | `Matches` |
| `stat_winrate` | `Thắng %` | `Win %` |
| `stat_streak` | `Chuỗi` | `Streak` |
| `stat_coins` | `Xu` | `Coins` |

- [ ] **Step 6: Write the screen**

Structure, with the exact classes:

```tsx
<AppShell title={t('nav_play')}>
  <div className="home">
    <section className="stack">
      <div className="card hero stack">
        <h1>{t('app_title')}</h1>
        <p className="u-dim">{t('home_rules_line')}</p>
        <button className="btn pri lg" disabled={busy} onClick={create}>{t('home_create')}</button>
        <div className="row">
          <div className="code-boxes">
            {[0, 1, 2, 3].map((i) => (
              <input key={i} ref={(el) => (boxes.current[i] = el)} maxLength={1} inputMode="text"
                     value={code[i] ?? ''} onChange={(e) => onBox(i, e.target.value)}
                     onPaste={(e) => { e.preventDefault(); setCode(normalizeCode(e.clipboardData.getData('text'))) }}
                     onKeyDown={(e) => { if (e.key === 'Backspace' && !code[i]) boxes.current[i - 1]?.focus() }} />
            ))}
          </div>
          <button className="btn" disabled={busy || code.length !== 4} onClick={join}>{t('home_go')}</button>
        </div>
      </div>

      {last && (
        <button className="card flat last-match row" onClick={() => navigate(`/me/history/${last.id}`)}>
          <span className={`rolechip ${last.won ? 'win' : 'lose'}`}>{t(last.won ? 'res_you_won' : 'res_you_lost')}</span>
          <span className={`rolechip ${roleClass(last.role)}`}>{t(`role_${last.role}`)}</span>
          <span className="u-dim">{last.word ?? '—'}</span>
          <span className="grow" />
          <span className="u-small u-dim">{last.roomCode} · {last.rounds}</span>
          <span className="coin"><i />+{last.coins}</span>
        </button>
      )}
    </section>

    <aside className="stack">
      <div className="card stack you-card"> {/* avatar, name, tier, #rank, four .tile */} </div>
      <div className="card paper howto"> {/* opens the existing How-to-Play carousel */} </div>
      <div className="card flat daily"> {/* +25 until claimed today */} </div>
    </aside>
  </div>
</AppShell>
```

Rules a reviewer will check: `Vào` is **disabled until four letters**; typing auto-upper-cases and auto-advances to the next box; a paste of a full code or a `/r/CODE` URL fills all four via `normalizeCode`; the "Ván gần nhất" card is **hidden entirely when there is no history**, not rendered empty.

Data comes from `/api/me/stats` and `/api/me/matches?limit=1`, plus `/api/leaderboard` for the rank position (Task 4 put `me.rank` there). Fetch them in one `useEffect` and tolerate any of them failing — a failed stats call must not blank the whole screen.

**The daily-bonus card must not lie.** The server grants the bonus through `claimDailyBonus` at match end; there is no endpoint that reports whether today's bonus is still available. So either derive it from data you actually have, or show the card in its neutral "+25 for your first match today" form without claiming a state you cannot verify. Do not invent a claimed/unclaimed flag. If you conclude the honest version needs a server field, stop and report rather than guessing — this is the exact failure phase 2 spent five fix rounds on.

- [ ] **Step 7: Append the layout CSS**

```css
.home{display:grid;grid-template-columns:1fr 340px;gap:20px;align-items:start}
.home .hero h1{font:800 34px/1.1 var(--disp)}
.last-match{cursor:pointer}
.you-card .tiles{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}
@media (max-width:899px){ .home{grid-template-columns:1fr} }
```

- [ ] **Step 8: Verify in a browser at both sizes**

**This is the first task that renders `AppShell`, so the nav is verifiable here for the first time — Task 5 created it but wrapped nothing in it.** Check both navs at the 900px boundary: at 1440px only the top nav shows, at 390px only the `mtop` and the bottom tab bar show, and at exactly 900px and 899px precisely one of the two is visible. The active tab must match the current route.

Then: create a room and confirm the URL becomes `/r/CODE` and the stage opens. Come back, paste a full `/r/CODE` URL into the first box, and confirm all four fill. Confirm `Vào` is disabled at three letters and enabled at four. Confirm backspace moves focus back. With a fresh account confirm the "Ván gần nhất" card is absent, then play one match and confirm it appears with the right result chip and coin total.

- [ ] **Step 9: Run and commit**

Run: `npm run build && npm test -w client && npm test -w server`

```bash
git add client/src/screens client/src/ui.css client/src/i18n client/test/code-input.test.ts
git commit -m "feat(client): rebuild Home on the v8 kit"
```

---

### Task 8: Profile and the edit sheet

**Files:**
- Rewrite: `client/src/screens/Profile.tsx`
- Create: `client/src/screens/EditProfile.tsx`
- Modify: `client/src/i18n/vi.ts`, `client/src/i18n/en.ts`
- Modify: `client/src/ui.css`
- Modify: `client/src/styles.css` (delete the now-dead `.profile-*`, `.stat-table`, `.avatar-grid` rules)
- Test: `client/test/profile-format.test.ts` (extend if it exists, create if not)

**Interfaces:**
- Consumes: `AppShell`, `navigate`, `tierFor`, `.tile` / `.bar` / `.list .it` / `.tier`, `winRate` and `formatMatchDate`.
- Produces: `relativeDay(ts: number, now: number, lang: 'vi' | 'en'): string` exported from `client/src/profile-format.ts`.

Spec §5.3. Wrapped in `<AppShell title={t('nav_profile')}>`.

**Two traps armed by Task 5, found by its review — you must strip, not nest.** `client/src/styles.css:41`'s `.screen` carries `min-height:100dvh`, `max-width:480px`, `margin:0 auto` and its own `padding-bottom: calc(16px + env(safe-area-inset-bottom))`. `AppShell`'s `.shell` is already `min-height:100dvh` and its `.shell-body` is `flex:1` with a 72px bottom reservation, so a `.screen` nested inside counts the viewport height twice — guaranteed scrolling with dead space at the end — and the safe-area inset a third time, while desktop content stays pinned in a 480px column inside the 1100px body. **Remove `.screen` from the markup you write; do not wrap it.** Second, `Home`'s floating `.lang-switch` pill is `position:absolute` against the initial containing block, and `AppShell` already renders a language switch — leaving the pill puts two of them on screen at once. Delete the pill's markup from any screen you rebuild.

- [ ] **Step 1: Write the failing test for the relative date**

Spec §5.3 asks history rows for "Hôm nay / Hôm qua / d MMM". That is a pure function and the only testable piece of this screen.

```ts
import { describe, expect, it } from 'vitest'
import { relativeDay } from '../src/profile-format'

const at = (iso: string) => new Date(iso).getTime()

describe('relativeDay', () => {
  const now = at('2026-09-09T10:00:00')
  it('names today and yesterday', () => {
    expect(relativeDay(at('2026-09-09T01:00:00'), now, 'vi')).toBe('Hôm nay')
    expect(relativeDay(at('2026-09-08T23:59:00'), now, 'vi')).toBe('Hôm qua')
    expect(relativeDay(at('2026-09-09T01:00:00'), now, 'en')).toBe('Today')
  })
  it('falls back to a day and month further back', () => {
    expect(relativeDay(at('2026-09-01T12:00:00'), now, 'en')).toMatch(/1 Sep/)
  })
  it('compares calendar days, not elapsed hours', () => {
    // 23:30 yesterday to 00:30 today is one hour apart but two calendar days
    expect(relativeDay(at('2026-09-08T23:30:00'), at('2026-09-09T00:30:00'), 'vi')).toBe('Hôm qua')
  })
})
```

The third case is the one that matters — an elapsed-hours implementation passes the first two and fails this one.

- [ ] **Step 2: Run it, watch it fail, then implement `relativeDay` in `client/src/profile-format.ts`**

Compare calendar dates, not timestamps. Take `now` as an argument rather than calling `Date.now()` inside, so the test can pin it.

- [ ] **Step 3: Add the i18n keys to both dictionaries**

| key | vi | en |
|---|---|---|
| `prof_edit` | `Sửa hồ sơ` | `Edit profile` |
| `prof_joined` | `Tham gia {date}` | `Joined {date}` |
| `prof_by_role` | `Hiệu suất theo vai` | `Performance by role` |
| `prof_best_streak` | `kỷ lục {n}` | `best {n}` |
| `prof_tab_stats` | `Thống kê` | `Stats` |
| `prof_tab_history` | `Lịch sử` | `History` |
| `prof_logout` | `Đăng xuất` | `Sign out` |
| `prof_guest_caveat` | `Tài khoản khách chỉ ở trình duyệt này` | `A guest account lives only in this browser` |
| `prof_save` | `Lưu` | `Save` |
| `prof_cancel` | `Huỷ` | `Cancel` |
| `today` | `Hôm nay` | `Today` |
| `yesterday` | `Hôm qua` | `Yesterday` |
| `mw_guessed` | `đoán đúng "{word}"` | `guessed "{word}"` |

- [ ] **Step 4: Write the screen**

Header: `Face` at large size, name, `.tier` badge, `t('prof_joined', { date })` from the `createdAt` Task 4 added, `· #{rank}` from `me.rank`, and a `Sửa hồ sơ` button opening the edit sheet.

Four `.tile`s: Ván đã chơi / Tỉ lệ thắng / Chuỗi thắng (with `t('prof_best_streak', { n: bestStreak })` beneath) / Xu.

"Hiệu suất theo vai": three rows, each a `.rolechip` in the role colour, `"{played} ván · {rate}%"`, and a `.bar` with the matching `civ` / `uc` / `mw` modifier whose `<i>` width is the win rate.

History, 20 most recent from `/api/me/matches?limit=20`, as `.list` with `.it` rows: result chip (`rolechip win` / `rolechip lose`), role chip (`rolechip civ|uc|mw`), then the word — **or `t('mw_guessed', { word })` when the row is a Mr. White who guessed right, and `—` when there is no word**. Then room code, rounds, coins, and `relativeDay`. Each row navigates to `/me/history/${id}`.

**A Mr. White row has no word.** `MatchListRow.word` is `string | null`. Render `—` rather than an empty cell or the string "null", and only use the `mw_guessed` form when you actually have a guess to show — the list endpoint may not carry one, in which case `—` is the honest answer and you should say so in your report rather than inventing a lookup.

Mobile: the four tiles and the history collapse behind `.tabs` — `Thống kê | Lịch sử` — with only the active panel rendered.

Footer: `Đăng xuất` as `className="btn ghost"` with `t('prof_guest_caveat')` beside it.

- [ ] **Step 5: Write the edit sheet**

`EditProfile.tsx`: a modal over the profile with a name `input` and an avatar grid, and `Lưu` / `Huỷ`.

**Both fields save together on `Lưu`.** Today the avatar saves the moment it is clicked and only the name waits for Save (spec §5.3 calls this out and asks to unify). Hold both in local state, `PATCH /api/me` once with `{ displayName, avatarIdx }`, then call `useAuth().refresh()`. `Huỷ` discards both.

Reuse the existing `Modal` component at `client/src/stage/Modal.tsx` if it is not stage-coupled — it already owns the Escape-key stack that phase 1 built, and a second Escape owner is exactly the bug phase 1 had to fix. If it turns out to be coupled to the stage, say so in your report rather than copying it.

- [ ] **Step 6: Delete the dead styles**

Once the screen no longer uses them, remove `.profile-chip`, `.profile-head`, `.profile-card`, `.stat-table`, `.avatar-grid` from `styles.css`. Grep for each name across `client/src` first and only delete the ones with no remaining reference. `.replay` stays — phase 4 uses it.

- [ ] **Step 7: Verify in a browser at both sizes**

Check the join date renders, the rank shows, the four tiles carry real numbers, the three role bars are in role colours and their widths match the percentages. Open the edit sheet, change **both** name and avatar, press `Huỷ`, and confirm **neither** changed. Do it again with `Lưu` and confirm both changed and the header updated without a reload. At 390×844 confirm the tabs appear and switch.

- [ ] **Step 8: Run and commit**

Run: `npm run build && npm test -w client && npm test -w server`

```bash
git add client/src/screens client/src/ui.css client/src/styles.css client/src/i18n client/test
git commit -m "feat(client): rebuild Profile with a unified edit sheet"
```

---

### Task 9: Leaderboard

**Files:**
- Create: `client/src/screens/Rank.tsx`
- Modify: `client/src/App.tsx` (route `rank` to it)
- Modify: `client/src/i18n/vi.ts`, `client/src/i18n/en.ts`
- Modify: `client/src/ui.css`

**Interfaces:**
- Consumes: `AppShell`, `tierFor`, `.list .it`, `.tier`, `.coin`, and `GET /api/leaderboard` → `{ rows, me? }` from Task 4.

Hold the whole response in one state variable — `const [board, setBoard] = useState<{ rows: LeaderRow[]; me?: LeaderRow & { rank: number } }>({ rows: [] })` — and read `board.rows` / `board.me`. Do **not** name a local `me`: `useAuth().me` is a different shape (`Me`, with `id`, not `userId`) and confusing the two silently highlights the wrong row.
- Produces: nothing.

Spec §5.4. Wrapped in `<AppShell title={t('nav_rank')}>`.

- [ ] **Step 1: Add the i18n keys to both dictionaries**

| key | vi | en |
|---|---|---|
| `rank_title` | `Xếp hạng` | `Ranking` |
| `rank_sub` | `Theo xu tích luỹ · {n} người chơi` | `By coins earned · {n} players` |
| `rank_player` | `Người chơi` | `Player` |
| `rank_wins` | `Thắng` | `Wins` |
| `rank_played` | `ván` | `played` |

- [ ] **Step 2: Write the screen**

```tsx
<AppShell title={t('nav_rank')}>
  <div className="card stack">
    <div>
      <h1>{t('rank_title')}</h1>
      <p className="u-dim u-small">{t('rank_sub', { n: rows.length })}</p>
    </div>
    <div className="list rank">
      <div className="it head u-label">
        <span className="n">#</span><span className="grow">{t('rank_player')}</span>
        <span>{t('rank_wins')}</span><span>{t('rank_played')}</span><span>{t('stat_coins')}</span>
      </div>
      {rows.map((r, i) => (
        <div key={r.userId} className={`it${r.userId === board.me?.userId ? ' me' : ''}`}>
          <span className={`n${i < 3 ? ' top' : ''}`}>{i + 1}</span>
          <Face idx={r.avatarIdx} size={28} />
          <span className="grow">{r.displayName}</span>
          <span className={`tier ${tierFor(r.coins)}`}>{t(`tier_${tierFor(r.coins)}`)}</span>
          <span>{r.wins}</span><span>{r.played}</span>
          <span className="coin"><i />{r.coins}</span>
        </div>
      ))}
    </div>
    {board.me && !rows.some((r) => r.userId === board.me!.userId) && (
      <div className="list rank pinned">
        <div className="it me">{/* the row shape above, with board.me.rank as the number */}</div>
      </div>
    )}
  </div>
</AppShell>
```

Three rules from the spec: the **top 3 rank numbers are `--lamp`**; **my row is highlighted in place** when I am in the returned rows; and the **pinned row appears only when I am not**, showing my real `me.rank` from the server rather than a guessed position. Do not render both. The "Tất cả / Tuần này" toggle is **not built** — the mockup greys it out and spec §5.4 says drop it.

Spec §5.4 puts the tier badge "next to top names". Applying it to every row is fine and simpler; if you scope it to the top 3, say which you chose.

- [ ] **Step 3: Append the CSS**

```css
.list.rank .it{gap:10px}
.list.rank .n{width:28px;font:800 15px/1 var(--disp);color:var(--dim);text-align:right}
.list.rank .n.top{color:var(--lamp)}
.list.rank .head{color:var(--mute);border-bottom-color:var(--line2)}
.list.rank.pinned{border-top:1px solid var(--line2);margin-top:4px}
```

- [ ] **Step 4: Route it**

In `App.tsx`, `route.name === 'rank'` renders `<Rank />`. Remove the note added in Task 5 about `/rank` falling through to Home.

- [ ] **Step 5: Verify in a browser**

With one account, confirm you are rank 1 and highlighted in place with no pinned row. Then seed enough accounts that you fall outside the returned rows (the bot script can create them) and confirm the pinned row appears at the bottom with your real rank. Confirm the top three numbers are amber and the rest are not. Check 390×844 for horizontal overflow — this row has the most columns in the app, and a long display name is the thing to test with.

- [ ] **Step 6: Run and commit**

Run: `npm run build && npm test -w client && npm test -w server`

```bash
git add client/src/screens/Rank.tsx client/src/App.tsx client/src/ui.css client/src/i18n
git commit -m "feat(client): leaderboard screen with a pinned me row"
```

---

## What this phase deliberately does not do

- **Replay (`/me/history/:id`)** is phase 4. The router parses the path and history rows link to it; until phase 4 the route renders Profile. Say so in the PR rather than letting it read as a dead link.
- **The daily-bonus claimed state** has no server field behind it. Task 7 shows the neutral form rather than inventing one.
- Three items inherited from phase 2 and still open: the two-Mr.-White guess slot, the nickname overflow on the seat badge and Players sidebar, and the rematch ready-count that spec §7 asks for but no server state supports.

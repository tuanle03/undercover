# Shell v8 — Phase 1: stage layout + HUD Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the in-room HUD with three fixed zones (top bar / banner / dock) styled from one token file, fix the stage's internal scroll bug, and stop rendering text at the table centre — without touching the diorama engine's scene drawing.

**Architecture:** A new `client/src/ui.css` holds the v8 tokens and component classes (shared later by the out-of-room screens). `Stage.tsx` loses its inline HUD/dock/lobby markup to three focused files: `Hud.tsx` (top bar, menu sheet, banner, word pill), `Dock.tsx` (phase-dependent bottom row, composer, mic), `Rail.tsx` (tabbed conversation rail / bottom sheet). Pure text/format decisions live in `hud-format.ts` so they are unit-tested; React components stay thin. The engine keeps drawing the scene; its "table note" announcements are rerouted to the banner through a new `onNote` option.

**Tech Stack:** React 18 + TypeScript, Vite, vitest (client tests are plain node, no jsdom), socket.io, existing `StageEngine` in `client/src/stage/engine.ts`.

**Spec:** `docs/superpowers/specs/2026-09-08-shell-v8-design.md` (§3 design system, §6 HUD, §9 phase 1). Visual reference: `docs/design/proto-v8-shell.html` §7–§8.

## Global Constraints

- No new runtime dependencies.
- Every user-visible string goes through `t('key')`; add keys to **both** `client/src/i18n/vi.ts` (source of `MsgKey`) and `client/src/i18n/en.ts` (typed `Record<MsgKey,string>` — the build fails if a key is missing).
- Colour roles from the spec: actions are `--lamp`; `--signal` / `--safe` / `--wild` only for roles, danger, and won/lost. No emoji as system icons (avatars and reactions excepted).
- Touch targets ≥ 48px on phones, icon buttons 44px. Radii 8 / 14 / 22.
- Nothing is rendered at the table centre (`--centre-x/--centre-y`) after this phase except the existing verdict polaroid, Mr. White card, dossier and game-over card.
- Keep `npm test` (client + server) and `npm run build` green after every task. Run from the repo root: `npm test -w client`, `npm run build`.
- Commits: conventional prefix, present tense, and end with

  ```
  Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01Wbuu2HRgA6F2tyNtwAboWN
  ```

- The working tree is clean at `607be96`. Do not modify `server/` in this phase.

---

## File map

| File | Responsibility |
|------|----------------|
| `client/src/ui.css` (new) | v8 tokens + component classes (`.btn`, `.rolechip`, `.hud-top`, `.banner`, `.wordpill`, `.dock`, `.sheet`, `.tabs`, `.toast`, `.rail-*`) |
| `client/src/stage/hud-format.ts` (new) | pure functions: `fmtClock`, `phaseSub`, `bannerFor`, `wordPillText`, `settingsSummary` |
| `client/test/hud-format.test.ts` (new) | tests for the above |
| `client/src/stage/Modal.tsx` (new) | `Modal` portal moved out of `Stage.tsx` |
| `client/src/stage/Hud.tsx` (new) | `HudTop`, `MenuSheet`, `LeaveDialog`, `Banner`, `WordPill` |
| `client/src/stage/Dock.tsx` (new) | `Dock`, `Composer`, `MicButton` (moved), `useTier` (moved) |
| `client/src/stage/Rail.tsx` (new) | `ConvoRail` with tabs (moved + extended) |
| `client/src/stage/Stage.tsx` | wiring only; loses `#hud`, `#tablenote`, `CallVote`, `LobbyUi`, `ActionBar`, `ConvoRail`, `Modal`, `MicButton`, `Composer`, `useTier` |
| `client/src/stage/engine.ts` | `onNote` option; `tableNote` routes there; Escape closes scoreboard |
| `client/src/stage/stage.css` | delete replaced HUD rules; scoreboard stacking fix; `overflow:clip` |
| `client/src/i18n/vi.ts`, `en.ts` | new keys, drop dead ones |
| `scripts/bots.mjs` (new) | dev tool: three guest bots that join, ready, describe, vote |

---

### Task 1: stop the fixed stage from scrolling itself

**Files:**
- Modify: `client/src/stage/stage.css:52`

**Why:** `#stage{position:fixed;inset:0;overflow:hidden}` still accepts programmatic scrolling (`scrollIntoView` on the focused clue input scrolled it 259–366px during the audit, pushing the HUD off-screen). `overflow:clip` forbids scrolling entirely.

- [ ] **Step 1: Change the rule**

Replace line 52:

```css
#stage{position:fixed;inset:0;overflow:clip;background:var(--ink)}
```

- [ ] **Step 2: Verify in the browser**

Run `npm run dev`, open `http://localhost:5173`, sign in, create a room, open DevTools console and run:

```js
document.getElementById('stage').scrollTop = 300; document.getElementById('stage').scrollTop
```

Expected: `0` (clip refuses the scroll). Under the old rule it returned `300`.

- [ ] **Step 3: Commit**

```bash
git add client/src/stage/stage.css
git commit -m "fix(stage): clip the fixed stage so input focus can't scroll it"
```

---

### Task 2: v8 tokens and component kit (`ui.css`)

**Files:**
- Create: `client/src/ui.css`
- Modify: `client/src/main.tsx` (import order: `ui.css` first, then `styles.css`, then `stage.css`)

**Interfaces:**
- Produces: CSS classes used by Tasks 4–9. Class names are exactly those in `docs/design/proto-v8-shell.html`; the rules below are the subset this phase needs.

- [ ] **Step 1: Create `client/src/ui.css`**

```css
/* Undercover v8 — one token set for app chrome and stage HUD.
   Colour roles: actions are lamp; safe/signal/wild are Civilian/Undercover/Mr. White only. */
:root{
  --ink:#0B0E1A; --s1:#141A2E; --s2:#1D2440; --s3:#273052; --line:#2A3354; --line2:#38426B;
  --txt:#EDEFF7; --dim:#9AA3C0; --mute:#6B7396;
  --paper:#F2E7C9; --paper2:#E4D5AE; --paper-ink:#2B2117; --paper-dim:#6E5F48;
  --lamp:#FFB454; --lamp2:#F79A2B; --lamp-ink:#2A1A05;
  --signal:#FF4D5E; --safe:#3DDC97; --wild:#B48CFF; --info:#4DD6FF; --coin:#FFC85C;
  --disp:'Baloo 2',system-ui,sans-serif; --body:'Nunito',system-ui,sans-serif;
  --r-s:8px; --r-m:14px; --r-l:22px;
  --sa-t:env(safe-area-inset-top,0px); --sa-b:env(safe-area-inset-bottom,0px);
}

/* ---------- buttons ---------- */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:0 20px;border-radius:var(--r-m);
  font-family:var(--disp);font-weight:800;font-size:16px;color:var(--txt);background:var(--s2);border:1.5px solid var(--line2);cursor:pointer;white-space:nowrap;
  transition:transform 80ms ease-out,opacity 180ms}
.btn:active{transform:scale(.97)}
.btn:focus-visible{outline:2px solid var(--info);outline-offset:2px}
.btn:disabled,.btn[aria-disabled="true"]{opacity:.45;cursor:default}
.btn.pri{background:linear-gradient(180deg,var(--lamp),var(--lamp2));color:var(--lamp-ink);border-color:transparent;
  box-shadow:0 8px 20px rgba(255,180,84,.28),inset 0 1px 0 rgba(255,255,255,.35)}
.btn.ok{background:linear-gradient(180deg,#3DDC97,#2BAB74);color:#04321E;border-color:transparent}
.btn.ghost{background:transparent;border-color:transparent;color:var(--dim)}
.btn.danger{background:transparent;border-color:rgba(255,77,94,.5);color:var(--signal)}
.btn.sm{min-height:36px;padding:0 14px;font-size:14px;border-radius:10px}
.btn.lg{min-height:56px;font-size:18px;padding:0 28px}
.btn.wide{width:100%}
.btn.icon{width:44px;min-height:44px;padding:0;border-radius:12px}
.btn.icon svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}

/* ---------- role chips ---------- */
/* Named .rolechip, not .chip: stage.css:447 already owns .chip for the setup
   card's picker rows, inside #stage, so the two cannot be told apart by scope. */
.rolechip{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px;border-radius:999px;font-family:var(--disp);font-weight:700;font-size:13px;
  background:var(--s2);border:1px solid var(--line2);color:var(--txt);white-space:nowrap}
.rolechip.civ{background:rgba(61,220,151,.14);border-color:rgba(61,220,151,.5);color:var(--safe)}
.rolechip.uc{background:rgba(255,77,94,.14);border-color:rgba(255,77,94,.5);color:var(--signal)}
.rolechip.mw{background:rgba(180,140,255,.14);border-color:rgba(180,140,255,.5);color:var(--wild)}

/* ---------- tabs ---------- */
.tabs{display:flex;gap:4px;background:var(--s1);border:1px solid var(--line);border-radius:12px;padding:4px}
.tabs button{flex:1;text-align:center;padding:8px 12px;border-radius:9px;font-family:var(--disp);font-weight:700;font-size:14px;color:var(--dim);background:none;border:0;cursor:pointer}
.tabs button[aria-selected="true"]{background:var(--s3);color:var(--txt)}

/* ---------- stage HUD: top bar ---------- */
.hud-top{position:absolute;left:0;right:var(--rail,0px);top:0;z-index:50;display:flex;align-items:center;gap:10px;
  height:calc(60px + var(--sa-t));padding:var(--sa-t) 14px 0;
  background:linear-gradient(180deg,rgba(11,14,26,.85),rgba(11,14,26,0));pointer-events:none}
.hud-top>*{pointer-events:auto}
.roomchip{display:inline-flex;align-items:center;gap:8px;height:38px;padding:0 12px;border-radius:12px;background:rgba(11,14,26,.8);
  border:1px solid var(--line2);font-family:var(--disp);font-weight:800;font-size:14px;letter-spacing:.06em;color:var(--txt);cursor:pointer;flex:none}
.roomchip .dot{width:8px;height:8px;border-radius:50%;background:var(--safe);box-shadow:0 0 8px var(--safe)}
.roomchip .dot.off{background:var(--signal);box-shadow:0 0 8px var(--signal)}
.roomchip svg{width:14px;height:14px;fill:none;stroke:var(--dim);stroke-width:2;stroke-linecap:round}
.phasepill{flex:1;min-width:0;display:flex;align-items:center;justify-content:center;gap:8px}
.phasepill>span{display:inline-flex;align-items:center;gap:10px;height:40px;max-width:100%;padding:0 6px 0 16px;border-radius:999px;
  background:rgba(11,14,26,.85);border:1px solid var(--line2);font-family:var(--disp);font-weight:800;font-size:15px;color:var(--txt)}
.phasepill .label{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.phasepill .sub{color:var(--dim);font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.phasepill .timer{height:30px;min-width:56px;padding:0 10px;border-radius:999px;background:var(--lamp);color:var(--lamp-ink);
  display:grid;place-items:center;font-variant-numeric:tabular-nums;font-size:15px;flex:none}
.phasepill .timer.hot{background:var(--signal);color:#fff}
.phasepill>span:not(:has(.timer)){padding-right:16px}
.menubtn{position:relative;width:40px;height:40px;border-radius:12px;background:rgba(11,14,26,.8);border:1px solid var(--line2);display:grid;place-items:center;
  color:var(--txt);font-family:var(--disp);font-weight:800;font-size:18px;letter-spacing:.05em;cursor:pointer;flex:none}
/* 40px reads right beside the 38px room chip, but the touch target must be 44px */
.menubtn::before{content:"";position:absolute;left:50%;top:50%;width:44px;height:44px;transform:translate(-50%,-50%)}
html[data-vw="phone"] .hud-top{height:calc(52px + var(--sa-t));padding-left:10px;padding-right:10px}
html[data-vw="phone"] .phasepill>span{font-size:14px;padding-left:12px}
html[data-vw="phone"] .phasepill .sub{display:none}

/* ---------- stage HUD: banner + word pill ---------- */
.banner{position:absolute;left:50%;top:calc(70px + var(--sa-t));transform:translateX(-50%);z-index:49;
  display:inline-flex;align-items:center;gap:10px;max-width:min(92%,560px);padding:8px 14px;border-radius:999px;
  background:rgba(11,14,26,.86);border:1px solid var(--line2);font-family:var(--disp);font-weight:700;font-size:14px;color:var(--txt);
  text-align:center;pointer-events:none;transition:opacity .25s}
.banner:empty{opacity:0}
.banner b{color:var(--lamp)}
.banner.alert{border-color:rgba(255,77,94,.6);color:#FFD8DC}
html[data-vw="wide"][data-convo="dock"] .banner{left:calc((100% - var(--rail))/2)}
html[data-vw="phone"] .banner{top:calc(104px + var(--sa-t));font-size:13px}
.wordpill{position:absolute;left:14px;top:calc(70px + var(--sa-t));z-index:49;display:inline-flex;align-items:center;gap:8px;height:36px;padding:0 12px;
  border-radius:999px;background:var(--paper);color:var(--paper-ink);font-family:var(--disp);font-weight:800;font-size:14px;
  box-shadow:0 6px 14px rgba(0,0,0,.3);border:0;cursor:pointer;user-select:none;-webkit-user-select:none;touch-action:none;max-width:min(60vw,300px)}
.wordpill .k{font-size:11px;color:var(--paper-dim);font-weight:700;white-space:nowrap}
.wordpill .w{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wordpill .w.mask{letter-spacing:.2em}
.wordpill svg{width:16px;height:16px;fill:none;stroke:var(--paper-dim);stroke-width:2;flex:none}
html[data-vw="phone"] .wordpill{top:calc(104px + var(--sa-t));left:10px;height:32px;font-size:13px}
html[data-vw="phone"] .wordpill+.banner{top:calc(144px + var(--sa-t))}

/* ---------- stage HUD: dock ---------- */
.dock{position:absolute;left:0;right:var(--rail,0px);bottom:0;z-index:52;display:flex;gap:10px;align-items:center;
  padding:12px 14px calc(14px + var(--sa-b));background:linear-gradient(0deg,rgba(11,14,26,.92),rgba(11,14,26,0));pointer-events:none}
.dock>*{pointer-events:auto}
.dock .status{flex:1;min-width:0;font-family:var(--disp);font-weight:700;color:var(--dim);font-size:14px;padding-left:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dock .status b{color:var(--txt)}
.dock .summary{flex:1;min-width:0;text-align:center;font-family:var(--disp);font-weight:700;font-size:13px;color:var(--dim);background:none;border:0;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dock .summary b{color:var(--txt)}
.composer{flex:1;min-width:0;display:flex;align-items:center;gap:8px;min-height:52px;padding:0 6px 0 14px;border-radius:16px;
  background:var(--paper);border:2px solid var(--lamp);box-shadow:0 8px 20px rgba(0,0,0,.35)}
.composer input{flex:1;min-width:0;background:none;border:0;outline:0;font-family:var(--body);font-weight:700;font-size:15px;color:var(--paper-ink)}
.composer input::placeholder{color:var(--paper-dim)}
.composer .send{width:40px;height:40px;border-radius:11px;background:var(--lamp);color:var(--lamp-ink);display:grid;place-items:center;border:0;cursor:pointer;flex:none}
.composer .send:disabled{opacity:.4}
.composer .send svg{width:18px;height:18px;fill:currentColor}
.dock .mic{width:52px;height:52px;border-radius:16px;background:var(--s2);border:1.5px solid var(--line2);display:grid;place-items:center;color:var(--dim);cursor:pointer;flex:none;position:relative;touch-action:none;user-select:none;-webkit-user-select:none}
.dock .mic svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}
.dock .mic.off{color:var(--signal);border-color:rgba(255,77,94,.42)}
.dock .mic.ptt::after{content:"";position:absolute;right:6px;bottom:6px;width:6px;height:6px;border-radius:50%;background:var(--lamp)}
.dock .mic.open{color:var(--safe);border-color:rgba(61,220,151,.5);background:rgba(61,220,151,.12)}
.dock .mic.live{color:var(--safe);border-color:var(--safe);box-shadow:0 0 0 3px rgba(61,220,151,.16),0 0 14px rgba(61,220,151,.35)}
.dock .mic:disabled{opacity:.4}
.dock .chatbtn{position:relative}
.dock .chatbtn .n{position:absolute;top:-6px;right:-6px;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:var(--lamp);color:var(--lamp-ink);
  font-size:11px;font-family:var(--disp);font-weight:800;display:none;place-items:center}
.dock .chatbtn .n.on{display:grid}
html[data-vw="phone"] .dock{gap:8px;padding-left:10px;padding-right:10px}
html[data-vw="phone"] .dock .btn.lg{min-height:52px;font-size:16px;padding:0 16px}
html[data-vw="phone"] .dock .summary{display:none}
html[data-vw="land"] .dock{padding-top:6px;padding-bottom:calc(8px + var(--sa-b))}

/* ---------- sheets (menu, confirm) ---------- */
.sheet{position:absolute;left:0;right:0;bottom:0;z-index:72;background:var(--ink);border-radius:22px 22px 0 0;border-top:1px solid var(--line2);
  padding:8px 16px calc(28px + var(--sa-b));display:flex;flex-direction:column;gap:10px;box-shadow:0 -20px 40px rgba(0,0,0,.5)}
.sheet .grab{width:44px;height:5px;border-radius:3px;background:var(--line2);margin:0 auto 2px}
.sheet .row{display:flex;align-items:center;gap:12px;min-height:52px;padding:0 6px;border-radius:12px;background:none;border:0;color:var(--txt);
  font-family:var(--disp);font-weight:700;font-size:16px;text-align:left;cursor:pointer;width:100%}
.sheet .row:hover{background:var(--s1)}
.sheet .row svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;flex:none}
.sheet .row .val{margin-left:auto;color:var(--dim);font-size:14px}
.sheet .row.danger{color:var(--signal)}
html[data-vw="wide"] .sheet{left:auto;right:calc(var(--rail,0px) + 14px);bottom:auto;top:calc(64px + var(--sa-t));width:300px;border-radius:16px;border:1px solid var(--line2);padding:8px}
html[data-vw="wide"] .sheet .grab{display:none}
.dialog{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:72;width:min(92%,380px);background:var(--s1);border:1px solid var(--line2);
  border-radius:var(--r-l);padding:22px;display:flex;flex-direction:column;gap:14px}
.dialog h3{font-family:var(--disp);font-weight:800;font-size:20px;margin:0}
.dialog p{color:var(--dim);margin:0}
.dialog .actions{display:flex;gap:10px;justify-content:flex-end}
.scrim{position:absolute;inset:0;z-index:71;background:rgba(4,6,14,.55)}

/* ---------- toast ---------- */
.toast{position:absolute;left:50%;top:calc(70px + var(--sa-t));transform:translateX(-50%) translateY(-8px);z-index:80;
  background:var(--s2);border:1px solid var(--line2);color:var(--txt);font-family:var(--disp);font-weight:700;font-size:13px;
  border-radius:10px;padding:8px 14px;opacity:0;pointer-events:none;transition:.25s}
.toast.on{opacity:1;transform:translateX(-50%) translateY(0)}
html[data-vw="wide"][data-convo="dock"] .toast{left:calc((100% - var(--rail))/2)}

/* ---------- rail tabs / player rows / settings summary ---------- */
.rail-tabs{display:flex;gap:4px;padding:calc(10px + var(--sa-t)) 12px 0;flex:none}
html:not([data-vw="wide"]) .rail-tabs{padding-top:4px}
.rail-tabs button{padding:8px 12px;border-radius:9px;font-family:var(--disp);font-weight:700;font-size:13px;color:var(--dim);background:none;border:0;cursor:pointer}
.rail-tabs button[aria-selected="true"]{background:var(--s1);color:var(--txt)}
.rail-tabs button .n{margin-left:5px;color:var(--lamp)}
.player-row{display:flex;align-items:center;gap:10px;padding:8px 6px;border-bottom:1px solid var(--line);font-size:14px;color:var(--txt)}
.player-row:last-child{border-bottom:0}
.player-row .face{width:26px;height:26px;border-radius:50%;overflow:hidden;background:#242C48;flex:none;position:relative}
.player-row .face svg{position:absolute;left:50%;top:50%;width:152%;transform:translate(-50%,-50%) translateY(21.9%)}
.player-row .st{margin-left:auto;font-family:var(--disp);font-weight:700;font-size:12px;color:var(--safe);white-space:nowrap}
.player-row .st.wait{color:var(--mute)}
.player-row .st.out{color:var(--signal)}
.player-row .pts{font-family:var(--disp);font-weight:800;color:var(--coin);font-variant-numeric:tabular-nums}
.set-summary{display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:13px}
.set-summary div{background:var(--s1);border:1px solid var(--line);border-radius:10px;padding:8px 10px}
.set-summary .k{font-size:11px;color:var(--dim);display:block}
.set-summary .v{font-family:var(--disp);font-weight:700;color:var(--txt)}
.rail-body{flex:1;min-height:0;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:10px;scrollbar-width:thin}
```

- [ ] **Step 2: Import it first in `client/src/main.tsx`**

```ts
import './ui.css'
import './styles.css'
import './stage/stage.css'
```

- [ ] **Step 3: Build**

Run: `npm run build`
Expected: succeeds, no CSS parse warnings.

- [ ] **Step 4: Commit**

```bash
git add client/src/ui.css client/src/main.tsx
git commit -m "feat(ui): add v8 token set and component kit"
```

---

### Task 3: pure HUD text/format helpers (TDD)

**Files:**
- Create: `client/src/stage/hud-format.ts`
- Create: `client/test/hud-format.test.ts`
- Modify: `client/src/i18n/vi.ts`, `client/src/i18n/en.ts` (new keys)

**Interfaces:**
- Produces:
  - `fmtClock(secs: number): string` — `0:21`, `2:00`, negative → `0:00`.
  - `phaseSub(state, t): string` — the small text beside the phase label.
  - `bannerFor(state, t): { text: string; alert?: boolean } | null` — the one sentence for the banner, or null.
  - `wordPillText(state, t): { k: string; w: string; masked: boolean } | null` — `null` when the pill is hidden.
  - `settingsSummary(settings, t): { k: string; v: string }[]` — four rows for the dock/rail summary.
- Consumes: `ClientRoomState` from `shared/types.ts`; `t` is `(key: string, params?) => string`.

- [ ] **Step 1: Add i18n keys**

Append to `client/src/i18n/vi.ts` (inside the `vi` object):

```ts
  phase_describing: 'Mô tả',
  sub_turn_you: 'lượt của bạn',
  sub_turn_of: 'lượt của {name}',
  sub_players: '{n} / {max}',
  sub_voted: '{a}/{b} đã bỏ phiếu',
  banner_need_more: 'Cần thêm {n} người. Gửi link cho bạn bè.',
  banner_ready_count: '{a}/{b} đã sẵn sàng. Bấm Sẵn sàng khi xong.',
  banner_all_ready_host: 'Đủ người. Rung chuông để bắt đầu.',
  banner_all_ready_guest: 'Đủ người. Chờ chủ phòng rung chuông.',
  banner_your_turn: 'Lượt của bạn — một câu về từ của bạn. Đừng lộ liễu quá.',
  banner_turn_of: 'Lượt của {name}. Nghe kỹ.',
  banner_discussion: 'Bàn bạc rồi mở bỏ phiếu khi đa số sẵn sàng.',
  banner_voting: 'Chạm người bạn nghi ngờ.',
  banner_voted: 'Đã bỏ phiếu. Chờ {n} người nữa.',
  banner_mrwhite_you: 'Cơ hội cuối: đoán từ của phe Dân.',
  banner_mrwhite: '{name} đang đoán…',
  banner_reconnecting: 'Mất kết nối — đang thử lại',
  word_none: 'Bạn không có từ',
  word_out: 'Bạn bị loại · xem tiếp',
  set_uc: 'Gián điệp',
  set_mw: 'Mr. White',
  set_pack: 'Bộ từ',
  set_time: 'Thời gian mô tả',
  set_secs: '{n} giây',
  set_mw_never_first: '{n} · không đi đầu',
```

`pack_vi` and `pack_en` are NOT in this list: they already exist (`'🇻🇳 Tiếng Việt'`
/ `'🇬🇧 English'`), the setup card renders them with the same `t(\`pack_${wp}\`)` call,
and one label for one word pack is the right amount. The new describe-time label is
`set_time`, not `set_describe`, because `set_describe` already exists as the setup
card's section heading for the describing phase ('✍️ Mô tả') and means something else.

Append the English equivalents to `client/src/i18n/en.ts`:

```ts
  phase_describing: 'Describe',
  sub_turn_you: 'your turn',
  sub_turn_of: "{name}'s turn",
  sub_players: '{n} / {max}',
  sub_voted: '{a}/{b} voted',
  banner_need_more: 'Need {n} more. Send the link to friends.',
  banner_ready_count: '{a}/{b} ready. Tap Ready when you are.',
  banner_all_ready_host: 'Everyone is here. Ring the bell to start.',
  banner_all_ready_guest: 'Everyone is here. Waiting for the host.',
  banner_your_turn: "Your turn — one sentence about your word. Don't give it away.",
  banner_turn_of: "{name}'s turn. Listen closely.",
  banner_discussion: 'Talk it over, then open the vote when most are ready.',
  banner_voting: 'Tap the player you suspect.',
  banner_voted: 'Vote cast. Waiting for {n} more.',
  banner_mrwhite_you: "Last chance: guess the civilians' word.",
  banner_mrwhite: '{name} is guessing…',
  banner_reconnecting: 'Connection lost — retrying',
  word_none: 'You have no word',
  word_out: 'You are out · spectating',
  set_uc: 'Undercover',
  set_mw: 'Mr. White',
  set_pack: 'Word pack',
  set_time: 'Describe time',
  set_secs: '{n}s',
  set_mw_never_first: '{n} · never first',
```

- [ ] **Step 2: Write the failing tests**

`client/test/hud-format.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { fmtClock, phaseSub, bannerFor, wordPillText, settingsSummary } from '../src/stage/hud-format'
import { DEFAULT_SETTINGS, MIN_PLAYERS, type ClientRoomState, type PublicPlayer } from '../../shared/types'

/* a fake t: returns the key with params inlined so assertions read the intent */
const t = (k: string, p?: Record<string, string | number>) =>
  p ? `${k}{${Object.entries(p).map(([a, b]) => `${a}=${b}`).join(',')}}` : k

const player = (id: string, over: Partial<PublicPlayer> = {}): PublicPlayer => ({
  id, nickname: id, avatarIdx: 0, score: 0, alive: true, connected: true, ready: false, isHost: id === 'host', hasVoted: false, micOn: false, ...over,
})
const base = (over: Partial<ClientRoomState> = {}): ClientRoomState => ({
  code: 'ABCD', phase: 'lobby', round: 0, settings: DEFAULT_SETTINGS,
  you: { id: 'me', alive: true, isHost: false },
  players: [player('host'), player('me')],
  ...over,
})

describe('fmtClock', () => {
  it('formats m:ss and clamps negatives', () => {
    expect(fmtClock(21)).toBe('0:21')
    expect(fmtClock(120)).toBe('2:00')
    expect(fmtClock(-3)).toBe('0:00')
  })
})

describe('phaseSub', () => {
  it('shows player count in the lobby', () => {
    expect(phaseSub(base(), t)).toBe('sub_players{n=2,max=10}')
  })
  it('names the describer, and says "you" on your turn', () => {
    const s = base({ phase: 'describing', turnOrder: ['host', 'me'], turnIndex: 0 })
    expect(phaseSub(s, t)).toBe('sub_turn_of{name=host}')
    expect(phaseSub({ ...s, turnIndex: 1 }, t)).toBe('sub_turn_you')
  })
  it('counts votes among the living', () => {
    const s = base({ phase: 'voting', players: [player('host', { hasVoted: true }), player('me'), player('x', { alive: false })] })
    expect(phaseSub(s, t)).toBe('sub_voted{a=1,b=2}')
  })
})

describe('bannerFor', () => {
  it('asks for more players below the minimum', () => {
    expect(bannerFor(base(), t)?.text).toBe(`banner_need_more{n=${MIN_PLAYERS - 2}}`)
  })
  it('counts ready guests, then tells host vs guest what to do', () => {
    const four = [player('host'), player('me'), player('a', { ready: true }), player('b')]
    expect(bannerFor(base({ players: four }), t)?.text).toBe('banner_ready_count{a=1,b=3}')
    const ready = four.map((p) => ({ ...p, ready: true }))
    expect(bannerFor(base({ players: ready }), t)?.text).toBe('banner_all_ready_guest')
    expect(bannerFor(base({ players: ready, you: { id: 'host', alive: true, isHost: true } }), t)?.text).toBe('banner_all_ready_host')
  })
  it('describes turns, voting state and Mr. White', () => {
    const d = base({ phase: 'describing', turnOrder: ['host', 'me'], turnIndex: 1 })
    expect(bannerFor(d, t)?.text).toBe('banner_your_turn')
    expect(bannerFor({ ...d, turnIndex: 0 }, t)?.text).toBe('banner_turn_of{name=host}')
    const v = base({ phase: 'voting', players: [player('host'), player('me', { hasVoted: true }), player('a')] })
    expect(bannerFor(v, t)?.text).toBe('banner_voted{n=2}')
    expect(bannerFor({ ...v, players: [player('host'), player('me'), player('a')] }, t)?.text).toBe('banner_voting')
    const w = base({ phase: 'mrwhite_guess', guesserId: 'host' })
    expect(bannerFor(w, t)?.text).toBe('banner_mrwhite{name=host}')
    expect(bannerFor({ ...w, guesserId: 'me' }, t)?.text).toBe('banner_mrwhite_you')
  })
  it('is silent during reveal, result and game over', () => {
    for (const phase of ['reveal', 'result', 'game_over'] as const) expect(bannerFor(base({ phase }), t)).toBeNull()
  })
})

describe('wordPillText', () => {
  it('hides in lobby, reveal and game over', () => {
    for (const phase of ['lobby', 'reveal', 'game_over'] as const) expect(wordPillText(base({ phase }), t, true)).toBeNull()
  })
  it('masks the word until revealed', () => {
    const s = base({ phase: 'describing', you: { id: 'me', alive: true, isHost: false, role: 'civilian', word: 'cà phê' } })
    expect(wordPillText(s, t, false)).toEqual({ k: 'your_word', w: '••••••', masked: true })
    expect(wordPillText(s, t, true)).toEqual({ k: 'your_word', w: 'cà phê', masked: false })
  })
  it('tells Mr. White and eliminated players the truth without masking', () => {
    const mw = base({ phase: 'discussion', you: { id: 'me', alive: true, isHost: false, role: 'mrwhite' } })
    expect(wordPillText(mw, t, false)).toEqual({ k: 'your_word', w: 'word_none', masked: false })
    const out = base({ phase: 'voting', you: { id: 'me', alive: false, isHost: false, role: 'civilian', word: 'x' } })
    expect(wordPillText(out, t, false)).toEqual({ k: '', w: 'word_out', masked: false })
  })
})

describe('settingsSummary', () => {
  it('lists undercovers, Mr. White, pack and describe time', () => {
    const rows = settingsSummary({ ...DEFAULT_SETTINGS, undercovers: 2, mrWhites: 1, describeSecs: 30, wordPack: 'vi', whiteNeverFirst: true }, t)
    expect(rows).toEqual([
      { k: 'set_uc', v: '2' },
      { k: 'set_mw', v: 'set_mw_never_first{n=1}' },
      { k: 'set_pack', v: 'pack_vi' },
      { k: 'set_time', v: 'set_secs{n=30}' },
    ])
  })
})
```

- [ ] **Step 3: Run the tests to see them fail**

Run: `npm test -w client -- hud-format`
Expected: FAIL — "Cannot find module '../src/stage/hud-format'".

- [ ] **Step 4: Implement `client/src/stage/hud-format.ts`**

```ts
import type { ClientRoomState, RoomSettings } from '../../../shared/types'
import { MIN_PLAYERS, MAX_PLAYERS } from '../../../shared/types'

type T = (key: string, params?: Record<string, string | number>) => string

export const fmtClock = (secs: number): string => {
  const s = Math.max(0, Math.floor(secs))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

const speakerOf = (st: ClientRoomState) =>
  st.phase === 'describing' ? st.players.find((p) => p.id === st.turnOrder?.[st.turnIndex ?? 0]) : undefined
const nameOf = (st: ClientRoomState, id: string | undefined, t: T) =>
  id === st.you.id ? t('you') : (st.players.find((p) => p.id === id)?.nickname ?? '?')

export function phaseSub(st: ClientRoomState, t: T): string {
  if (st.phase === 'lobby') return t('sub_players', { n: st.players.length, max: MAX_PLAYERS })
  if (st.phase === 'describing') {
    const sp = speakerOf(st)
    if (!sp) return ''
    return sp.id === st.you.id ? t('sub_turn_you') : t('sub_turn_of', { name: sp.nickname })
  }
  if (st.phase === 'voting') {
    const alive = st.players.filter((p) => p.alive)
    return t('sub_voted', { a: alive.filter((p) => p.hasVoted).length, b: alive.length })
  }
  return ''
}

export function bannerFor(st: ClientRoomState, t: T): { text: string; alert?: boolean } | null {
  switch (st.phase) {
    case 'lobby': {
      const guests = st.players.filter((p) => !p.isHost)
      const readyN = guests.filter((p) => p.ready).length
      if (st.players.length < MIN_PLAYERS) return { text: t('banner_need_more', { n: MIN_PLAYERS - st.players.length }) }
      if (readyN < guests.length) return { text: t('banner_ready_count', { a: readyN, b: guests.length }) }
      return { text: t(st.you.isHost ? 'banner_all_ready_host' : 'banner_all_ready_guest') }
    }
    case 'describing': {
      const sp = speakerOf(st)
      if (!sp) return null
      return { text: sp.id === st.you.id ? t('banner_your_turn') : t('banner_turn_of', { name: sp.nickname }) }
    }
    case 'discussion':
      return { text: t('banner_discussion') }
    case 'voting': {
      const alive = st.players.filter((p) => p.alive)
      const me = alive.find((p) => p.id === st.you.id)
      if (me?.hasVoted) return { text: t('banner_voted', { n: alive.filter((p) => !p.hasVoted).length }) }
      return { text: t('banner_voting') }
    }
    case 'mrwhite_guess':
      return { text: st.guesserId === st.you.id ? t('banner_mrwhite_you') : t('banner_mrwhite', { name: nameOf(st, st.guesserId, t) }) }
    default:
      return null
  }
}

export function wordPillText(st: ClientRoomState, t: T, revealed: boolean): { k: string; w: string; masked: boolean } | null {
  if (st.phase === 'lobby' || st.phase === 'reveal' || st.phase === 'game_over') return null
  if (!st.you.alive) return { k: '', w: t('word_out'), masked: false }
  if (st.you.role === 'mrwhite') return { k: t('your_word'), w: t('word_none'), masked: false }
  return revealed ? { k: t('your_word'), w: st.you.word ?? '…', masked: false } : { k: t('your_word'), w: '••••••', masked: true }
}

export function settingsSummary(s: RoomSettings, t: T): { k: string; v: string }[] {
  return [
    { k: t('set_uc'), v: String(s.undercovers) },
    { k: t('set_mw'), v: s.whiteNeverFirst ? t('set_mw_never_first', { n: s.mrWhites }) : String(s.mrWhites) },
    { k: t('set_pack'), v: t(`pack_${s.wordPack}`) },
    { k: t('set_time'), v: t('set_secs', { n: s.describeSecs }) },
  ]
}
```


- [ ] **Step 5: Run the tests**

Run: `npm test -w client -- hud-format`
Expected: PASS (5 describe blocks).

- [ ] **Step 6: Commit**

```bash
git add client/src/stage/hud-format.ts client/test/hud-format.test.ts client/src/i18n/vi.ts client/src/i18n/en.ts
git commit -m "feat(stage): pure HUD text helpers with tests"
```

---

### Task 4: top bar (`HudTop`) replaces `#hud`

**Files:**
- Create: `client/src/stage/Hud.tsx`
- Modify: `client/src/stage/Stage.tsx` (remove the `#hud` block at lines 528–614, `PHASE_KEY.describing`, `ARC`, `frac`, `totalSecs`, `speaker`, `shareRoom`)
- Modify: `client/src/stage/stage.css` (delete `#hud`, `#wordchip`, `.roomtag`, `#phasechip`, `#phasename`, `#timerwrap`, `#timertext`, `.hudbtns`, `.hudbtn`, `#turnchip` rules and their `html[data-vw="phone"]` overrides at 214–235, 629–645; keep `#micbtn` rules until Task 8)

**Interfaces:**
- Produces: `HudTop({ left, onMenu, connected }: { left: number; onMenu: () => void; connected: boolean })` — reads `useGame()` for state; renders room chip, phase pill (label + sub + timer), menu button. `copyInvite(code: string): Promise<void>` helper exported for the dock's Invite button.
- Consumes: `fmtClock`, `phaseSub` (Task 3); `engineRef.current?.toast` is replaced by a React toast: `HudTop` owns a `#toast` div with class `toast`; expose `showToast(msg)` via a tiny module-level event: `export const toast = (msg: string) => window.dispatchEvent(new CustomEvent('uc:toast', { detail: msg }))`.

- [ ] **Step 1: Create `client/src/stage/Hud.tsx` with `HudTop` and the toast**

```tsx
import { useEffect, useState } from 'react'
import type { Phase } from '../../../shared/types'
import { useGame } from '../game'
import { useT } from '../i18n'
import { fmtClock, phaseSub } from './hud-format'

export const PHASE_KEY: Record<Phase, string> = {
  lobby: 'phase_lobby',
  reveal: 'phase_reveal',
  describing: 'phase_describing',
  discussion: 'phase_discussion',
  voting: 'phase_voting',
  result: 'phase_result',
  mrwhite_guess: 'phase_mrwhite',
  game_over: 'phase_gameover',
}
/* reveal is on a real server timer too (settings.revealSecs) and the dossier has no
   clock of its own; mrwhite_guess is absent because MrWhiteCard draws #whitetimer. */
const TIMED: Phase[] = ['reveal', 'describing', 'discussion', 'voting']

/* one toast for the whole stage; anything may raise it */
export const toast = (msg: string) => window.dispatchEvent(new CustomEvent('uc:toast', { detail: msg }))

export async function copyInvite(code: string, t: (k: string) => string): Promise<void> {
  const url = `${location.origin}/r/${code}`
  if (navigator.share) {
    await navigator.share({ title: 'Undercover', text: t('share_text'), url }).catch(() => {})
    return
  }
  try {
    await navigator.clipboard.writeText(url)
    toast(t('copied_link'))
  } catch {
    toast(url)
  }
}

function Toast() {
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => {
    let timer = 0
    const on = (e: Event) => {
      setMsg((e as CustomEvent<string>).detail)
      clearTimeout(timer)
      timer = window.setTimeout(() => setMsg(null), 2000)
    }
    window.addEventListener('uc:toast', on)
    return () => {
      window.removeEventListener('uc:toast', on)
      clearTimeout(timer)
    }
  }, [])
  return <div className={`toast ${msg ? 'on' : ''}`} role="status">{msg}</div>
}

export function HudTop({ left, onMenu, connected }: { left: number; onMenu: () => void; connected: boolean }) {
  const { state } = useGame()
  const { t } = useT()
  if (!state) return null
  const sub = phaseSub(state, t)
  const timed = TIMED.includes(state.phase) && !!state.phaseEndsAt
  return (
    <>
      <div className="hud-top">
        <button className="roomchip" onClick={() => void copyInvite(state.code, t)} title={t('code_tip')} aria-label={t('room_code')}>
          <span className={`dot ${connected ? '' : 'off'}`} />
          {state.code}
          <svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></svg>
        </button>
        <div className="phasepill">
          <span>
            <span className="label">{t(PHASE_KEY[state.phase])}</span>
            {sub && <span className="sub">{sub}</span>}
            {timed && <span className={`timer ${left <= 10 ? 'hot' : ''}`}>{fmtClock(left)}</span>}
          </span>
        </div>
        <button className="menubtn" onClick={onMenu} aria-label={t('menu')} aria-haspopup="dialog">⋯</button>
      </div>
      <Toast />
    </>
  )
}
```

Add keys `menu: 'Menu'` (vi) / `menu: 'Menu'` (en) to both dictionaries.

- [ ] **Step 2: Wire it into `Stage.tsx`**

In `Stage.tsx`:
1. Delete the `PHASE_KEY` constant (lines 25–34) and `const ARC = 91`; import `{ HudTop, PHASE_KEY, toast }` from `./Hud`.
2. Delete the whole `<div id="hud">…</div>` block (lines 528–614) and the `<div id="toast" />` line. In its place render:

```tsx
      <HudTop left={left} onMenu={() => setMenuOpen(true)} connected={game.connected} />
```

3. Add `const [menuOpen, setMenuOpen] = useState(false)` next to the other state hooks (the menu itself is Task 5; until then the button does nothing visible).
4. Delete `totalSecs`, `frac`, `speaker`, `shareRoom` (lines 405–428) and the `wordOpen` state (the pill comes back in Task 6).
5. In the engine `onInvite` callback (line ~113) replace `eng.toast(t('copied_link'))` with `toast(t('copied_link'))`.
6. Keep `MicButton` in the file for now; it moves in Task 8. Remove its `<MicButton />` usage together with the `#hud` block — mic returns in the dock in Task 8. (Between Task 4 and Task 8 the mic is temporarily unreachable; this is fine on a feature branch.)

- [ ] **Step 3: Retarget `engine.toast` and delete the old CSS**

In `engine.ts` `toast(msg)` (line 1162) replace the body with `window.dispatchEvent(new CustomEvent('uc:toast', { detail: msg })); pop()` so the two remaining engine callers (interactions) still work. Delete the `#toast` rules in `stage.css` (lines 1137–1143).

Delete from `stage.css`: lines 214–235 (`#hud` … `.hudbtn.text`), the `#turnchip` rules (search `#turnchip`), and the phone overrides at 629–645 for `.roomtag`, `#phasename`, `#phasechip`, `#wordchip`, `#turnchip`, `.hudbtn`, `#timerwrap`. Keep `#micbtn…` rules (lines 236–250) until Task 8.

- [ ] **Step 4: Typecheck + build + look**

Run: `npm run build` — expected clean. Then `npm run dev`, create a room: the top bar shows `● CODE`, `Sảnh chờ 1 / 10`, `⋯`. Click the code: toast "Đã chép link mời ✓". Resize to 390px wide: pill stays inside, no clipping.

- [ ] **Step 5: Commit**

```bash
git add client/src/stage/Hud.tsx client/src/stage/Stage.tsx client/src/stage/engine.ts client/src/stage/stage.css client/src/i18n
git commit -m "feat(stage): v8 top bar with phase pill, timer and copy-link toast"
```

---

### Task 5: menu sheet and a real leave dialog

**Files:**
- Create: `client/src/stage/Modal.tsx` (move `Modal` from `Stage.tsx:1542–1557`)
- Modify: `client/src/stage/Hud.tsx` (add `MenuSheet`, `LeaveDialog`)
- Modify: `client/src/stage/Stage.tsx` (remove `confirmLeave` state + its 3s effect; render `MenuSheet`; `StageModals` imports `Modal` from `./Modal`)
- Modify: i18n

**Interfaces:**
- Produces: `MenuSheet({ open, close, soundOn, toggleSound, calmOn, toggleCalm, openHow }: {...})` — rows: Cách chơi · Âm thanh · Chế độ yên tĩnh · Ngôn ngữ · Rời phòng. `LeaveDialog({ open, stay, leave })`.
- Consumes: `Modal` (portal into `#stage`, scrim, Escape handled by caller).

- [ ] **Step 1: Move `Modal` to `client/src/stage/Modal.tsx`**

```tsx
import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/* A card is a modal on the stage, not a child of whatever opened it — nested
   inside the lobby stack its own box became the containing block and clipped it. */
export function Modal({ open, dismiss, children, scrimClass = '' }: { open: boolean; dismiss: () => void; children: ReactNode; scrimClass?: string }) {
  const [host, setHost] = useState<HTMLElement | null>(null)
  useEffect(() => setHost(document.getElementById('stage')), [])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && dismiss()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [open, dismiss])
  if (!host || !open) return null
  return createPortal(
    <>
      <div className={`scrim ${scrimClass}`} onClick={dismiss} />
      {children}
    </>,
    host,
  )
}
```

In `Stage.tsx` delete the local `Modal` and `import { Modal } from './Modal'`. `StageModals` keeps its own Escape handler (it dismisses the right card) and passes `scrimClass="cardscrim-compat"`; add `.scrim.cardscrim-compat{z-index:60}` to `ui.css` so the setup / casting / how-to cards (z 61–62 in `stage.css`, search `.modalcard{`) still sit above their scrim. Remove the old `#cardscrim` div and its CSS rule (search `#cardscrim` in `stage.css`).

- [ ] **Step 2: Add `MenuSheet` and `LeaveDialog` to `Hud.tsx`**

```tsx
import { Modal } from './Modal'
import { useState as useLocal } from 'react'

export function MenuSheet(p: {
  open: boolean; close: () => void
  soundOn: boolean; toggleSound: () => void
  calmOn: boolean; toggleCalm: () => void
  openHow: () => void
}) {
  const { t, lang, setLang } = useT()
  const { leave } = useGame()
  const [confirm, setConfirm] = useLocal(false)
  const row = (label: string, icon: JSX.Element, onClick: () => void, val?: string, cls = '') => (
    <button className={`row ${cls}`} onClick={onClick}>{icon}{label}{val && <span className="val">{val}</span>}</button>
  )
  return (
    <>
      <Modal open={p.open && !confirm} dismiss={p.close}>
        <div className="sheet" role="dialog" aria-label={t('menu')}>
          <div className="grab" />
          {row(t('how_title'), <svg viewBox="0 0 24 24"><path d="M9 9a3 3 0 1 1 4.6 2.5c-1 .7-1.6 1.3-1.6 2.5M12 18h.01" /></svg>, () => { p.close(); p.openHow() })}
          {row(t('menu_sound'), <svg viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4V5zM15.5 8.5a5 5 0 0 1 0 7" /></svg>, p.toggleSound, t(p.soundOn ? 'on' : 'off'))}
          {row(t('calm_mode'), <svg viewBox="0 0 24 24"><path d="M3 12h4l3-8 4 16 3-8h4" /></svg>, p.toggleCalm, t(p.calmOn ? 'on' : 'off'))}
          {row(t('menu_lang'), <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.6 3 2.6 15 0 18M12 3c-2.6 3-2.6 15 0 18" /></svg>, () => setLang(lang === 'vi' ? 'en' : 'vi'), lang === 'vi' ? 'Tiếng Việt' : 'English')}
          {row(t('leave_room'), <svg viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></svg>, () => setConfirm(true), undefined, 'danger')}
        </div>
      </Modal>
      <Modal open={confirm} dismiss={() => setConfirm(false)}>
        <div className="dialog" role="alertdialog" aria-labelledby="leave-title">
          <h3 id="leave-title">{t('leave_title')}</h3>
          <p>{t('leave_body')}</p>
          <div className="actions">
            <button className="btn" onClick={() => setConfirm(false)}>{t('leave_stay')}</button>
            <button className="btn danger" onClick={() => { setConfirm(false); p.close(); leave() }}>{t('leave_room')}</button>
          </div>
        </div>
      </Modal>
    </>
  )
}
```

i18n (vi): `menu_sound: 'Âm thanh'`, `menu_lang: 'Ngôn ngữ'`, `on: 'Bật'`, `off: 'Tắt'`, `leave_title: 'Rời phòng?'`, `leave_body: 'Bạn có thể quay lại bằng link phòng chừng nào ván chưa kết thúc.'`, `leave_stay: 'Ở lại'`. (en): `'Sound'`, `'Language'`, `'On'`, `'Off'`, `'Leave the room?'`, `'You can come back with the room link while the match is still running.'`, `'Stay'`. Delete `leave_confirm` from both dictionaries (its only user was the old HUD button).

- [ ] **Step 3: Wire into `Stage.tsx`**

Remove `confirmLeave` state and its `useEffect` (lines 49, 385–389). Render after `<HudTop … />`:

```tsx
      <MenuSheet
        open={menuOpen}
        close={() => setMenuOpen(false)}
        soundOn={soundOn}
        toggleSound={() => { primeAudio(); setSoundOn(toggleSound()) }}
        calmOn={calmOn}
        toggleCalm={() => setCalmOn((c) => { engineRef.current?.setCalm(!c); return !c })}
        openHow={() => setHowOpen(true)}
      />
```

Also, spec §6 "settings sheet opens scrolled to top": in `SetupCard` (Stage.tsx, search `function SetupCard`) add

```tsx
  useEffect(() => { document.querySelector('.modalcard-body')?.scrollTo(0, 0) }, [])
```

as its first hook.

- [ ] **Step 4: Verify**

`npm run build` clean. In the browser: `⋯` opens the sheet (bottom sheet on phone width, popover top-right on desktop); Esc closes; Rời phòng → dialog → Rời returns to Home; Ở lại closes. Language row flips VI/EN instantly.

- [ ] **Step 5: Commit**

```bash
git add client/src/stage/Modal.tsx client/src/stage/Hud.tsx client/src/stage/Stage.tsx client/src/stage/stage.css client/src/ui.css client/src/i18n
git commit -m "feat(stage): menu sheet and confirm dialog replace the icon row"
```

---

### Task 6: word pill (hold to reveal)

**Files:**
- Modify: `client/src/stage/Hud.tsx` (add `WordPill`)
- Modify: `client/src/stage/Stage.tsx` (render it)

**Interfaces:**
- Produces: `WordPill()` — self-contained; reads `useGame()`; uses `wordPillText` (Task 3). Pointer-down reveals, pointer-up/cancel/leave hides; on devices without hover (`matchMedia('(hover: none)')` false, i.e. desktop) a click toggles instead.

- [ ] **Step 1: Add to `Hud.tsx`**

```tsx
import { wordPillText } from './hud-format'

export function WordPill() {
  const { state } = useGame()
  const { t } = useT()
  const [held, setHeld] = useState(false)
  const [pinned, setPinned] = useState(false)
  useEffect(() => { setPinned(false); setHeld(false) }, [state?.phase, state?.round])
  if (!state) return null
  const txt = wordPillText(state, t, held || pinned)
  if (!txt) return null
  const touch = matchMedia('(hover: none)').matches
  return (
    <button
      className="wordpill"
      aria-label={t('word_peek')}
      aria-pressed={held || pinned}
      onPointerDown={() => touch && setHeld(true)}
      onPointerUp={() => touch && setHeld(false)}
      onPointerCancel={() => setHeld(false)}
      onPointerLeave={() => setHeld(false)}
      onClick={() => !touch && setPinned((v) => !v)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {txt.k && <span className="k">{txt.k}</span>}
      <span className={`w ${txt.masked ? 'mask' : ''}`}>{txt.w}</span>
      {txt.masked && <svg viewBox="0 0 24 24"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>}
    </button>
  )
}
```

- [ ] **Step 2: Render in `Stage.tsx`** directly after `<HudTop … />`: `<WordPill />`. Delete the old `#wordchip` CSS if any survived Task 4.

- [ ] **Step 3: Verify**

Start a 4-player game (use `scripts/bots.mjs` from Task 11 if already written, otherwise three extra tabs on `127.0.0.1:5173`). During describing: pill shows `Từ của bạn ••••••`; desktop click toggles; phone (DevTools device mode) hold shows the word, release hides. Eliminated player sees `Bạn bị loại · xem tiếp`.

- [ ] **Step 4: Commit**

```bash
git add client/src/stage/Hud.tsx client/src/stage/Stage.tsx client/src/stage/stage.css
git commit -m "feat(stage): paper word pill, hidden until held"
```

---

### Task 7: banner replaces every table-centre note

**Files:**
- Modify: `client/src/stage/Hud.tsx` (add `Banner`)
- Modify: `client/src/stage/engine.ts` (`onNote` option; `tableNote`/`clearNote` route there; delete `#tablenote` DOM access)
- Modify: `client/src/stage/Stage.tsx` (delete `#tablenote` markup, the lobby-status effect, `flashHint`/`tableNote` calls; add `note` state fed by the engine)
- Modify: `client/src/stage/stage.css` (delete `#tablenote…` rules 462–478, `#readydots` rules, and the `.tnkick/.tnbody` block)

**Interfaces:**
- Produces: `Banner({ override }: { override: { text: string; alert?: boolean } | null })` — shows `override` when set, else `bannerFor(state, t)`, else the reconnecting alert when `!connected`.
- Engine: new option `onNote?: (text: string | null, opts: { ms: number; kind: string }) => void`. `tableNote(text, opts)` calls `this.opts.onNote?.(text, { ms: opts.ms ?? 2600, kind: opts.kind ?? '' })`; `clearNote()` calls `onNote(null, …)`; `flashHint` unchanged (delegates to `tableNote`).

- [ ] **Step 1: Engine**

Replace the body of `tableNote` (engine.ts 1136–1155) with:

```ts
  tableNote(
    text: string,
    { ms = 2600, kind = '' }: { kick?: string; ms?: number; kind?: string; big?: boolean; dots?: boolean[] } = {},
  ) {
    this.opts.onNote?.(text, { ms, kind })
  }
  clearNote() {
    this.opts.onNote?.(null, { ms: 0, kind: '' })
  }
```

Add `onNote?: (text: string | null, o: { ms: number; kind: string }) => void` to the engine options type (next to `onScoreboardToggle`, line 63). Remove the `private noteT` field if it is now unused (`grep noteT`).

- [ ] **Step 2: `Banner` in `Hud.tsx`**

```tsx
import { bannerFor } from './hud-format'

export function Banner({ override }: { override: { text: string; alert?: boolean } | null }) {
  const { state, connected } = useGame()
  const { t } = useT()
  if (!state) return null
  const b = !connected ? { text: t('banner_reconnecting'), alert: true } : (override ?? bannerFor(state, t))
  return <div className={`banner ${b?.alert ? 'alert' : ''}`} aria-live="polite">{b?.text ?? ''}</div>
}
```

- [ ] **Step 3: `Stage.tsx`**

1. State: `const [note, setNote] = useState<{ text: string; alert?: boolean } | null>(null)` and a `noteT = useRef(0)`.
2. Engine options: add

```ts
      onNote: (text, { ms, kind }) => {
        clearTimeout(noteT.current)
        if (!text) return setNote(null)
        setNote({ text, alert: kind === 'alert' })
        if (ms > 0) noteT.current = window.setTimeout(() => setNote(null), ms)
      },
```

3. Delete: the `<div id="tablenote">…</div>` block; the whole "lobby status lives on the felt" effect (lines 246–272); in the phase-transition effect delete `eng.clearNote()`, `eng.flashHint(t('hint_discussion'), 4200)`, `eng.tableNote(t('hint_voting'), …)`, `eng.tableNote(t('hint_mrwhite'), …)` (keep `runVerdict`, `enterMrWhite`, `startCelebration`, game-over branches); delete the round-ritual `eng.tableNote(t('round_n'…))` line but keep `eng.startRoundSweep()`; delete `if (myTurn) eng.flashHint(t('your_turn'))`; in `onSeatClick` replace `eng.tableNote(t('you_voted'), …)` with `toast(t('you_voted'))`; in the server-error effect replace `tableNote(tErr(game.error), { kind: 'alert', ms: 2600 })` with `setNote({ text: tErr(game.error), alert: true })` plus a 2600ms clear via `noteT`.
4. Render `<Banner override={note} />` after `<WordPill />`.
5. `ConnectionBanner` in `App.tsx` must not double up inside the room: change `App.tsx` to render `<ConnectionBanner />` only when `!state` — i.e. move it into `Router`: `{!state && <ConnectionBanner />}` (it needs `useGame`, which `Router` already calls).

- [ ] **Step 4: CSS**

Delete `#tablenote…` (462–478 incl. `@keyframes tnpop`), `#readydots` rules (search), and `#stage.sb-open` is untouched. The engine's `start_flash` ("BẮT ĐẦU!") now shows as a 2.1s banner instead of over the dossier — that is the intent.

- [ ] **Step 5: Verify + commit**

`npm run build`; `npm test -w client`. Browser: lobby with 1 player shows "Cần thêm 3 người. Gửi link cho bạn bè." under the top bar and nothing on the table. Kill the server: banner turns red "Mất kết nối — đang thử lại"; restart: banner returns to the phase text.

```bash
git add client/src/stage client/src/App.tsx
git commit -m "feat(stage): one banner under the top bar replaces table-centre notes"
```

---

### Task 8: the dock (phase-dependent bottom row)

**Files:**
- Create: `client/src/stage/Dock.tsx`
- Modify: `client/src/stage/Stage.tsx` (delete `LobbyUi`, `CallVote`, `ActionBar`, `Composer`, `MicButton`, `useTier`, `MIC_MODES`, `TAP_MS`; render `<Dock …/>`)
- Modify: `client/src/stage/stage.css` (delete `#lobbyui…#primary…#gameplan…` 251–283 and their tier overrides 664–690; `#actionbar`, `#cluewrap`, `#inputmode`, `#chatinput`, `#sendbtn`, `#skipvote` 400–428; `#callvote` 483–495; `#micbtn` 236–250; `#chatpill` 607–614; the `#convo #cluewrap/#chatinput/#sendbtn` overrides must be REWRITTEN, not kept — see below — and the dead `#actionbar` tier overrides go too)

**Interfaces:**
- Produces:
  - `Dock({ myTurn, unread, openChat, openSetup }: { myTurn: boolean; unread: number; openChat: () => void; openSetup: () => void })`.
  - `Composer({ myTurn, autoFocus }: { myTurn: boolean; autoFocus?: boolean })` — exported, reused by `Rail.tsx`.
  - `MicButton()` — exported; same three-mode behaviour as today, new classes `mic off|ptt|open live`.
  - `useTier(): 'wide' | 'mid' | 'phone' | 'land'` — exported.
- Consumes: `settingsSummary` (Task 3), `copyInvite`, `toast` (Task 4), `maxUndercoversFor`, `MIN_PLAYERS` from shared types.

- [ ] **Step 1: Create `Dock.tsx`**

Move `useTier` (Stage.tsx 1189–1200), `Composer` (1202–1257), `MicButton` (1329–1460, incl. `MIC_MODES`, `TAP_MS`) verbatim into `Dock.tsx` and export them, with these edits:
- `Composer` root: `<div className="composer">` with `<input …>` and `<button className="send" …><svg viewBox="0 0 24 24"><path d="M3 11.5 21 3l-8.5 18-2.4-7.1L3 11.5z"/></svg></button>`; drop `#cluewrap/#inputmode/#chatinput/#sendbtn` ids and the `mode_clue/mode_chat` label (the banner already says whose turn it is).
- `MicButton` root: `className={\`mic ${blocked || !supported ? 'off' : mode} ${live ? 'live' : ''}\`}`, remove `id="micbtn"` and `hudbtn`.

Then add:

```tsx
import { useGame } from '../game'
import { useT } from '../i18n'
import { MIN_PLAYERS, maxUndercoversFor } from '../../../shared/types'
import { settingsSummary } from './hud-format'
import { copyInvite } from './Hud'

export function Dock({ myTurn, unread, openChat, openSetup }: { myTurn: boolean; unread: number; openChat: () => void; openSetup: () => void }) {
  const { state, send } = useGame()
  const { t } = useT()
  const tier = useTier()
  if (!state) return null
  const { you, players, settings, phase } = state
  const me = players.find((p) => p.id === you.id)
  const chatBtn = tier !== 'wide' && (
    <button className="btn icon chatbtn" onClick={openChat} aria-label={t('chat_header')}>
      <svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-8 8H7l-4 3v-5.5A8 8 0 0 1 11 4h2a8 8 0 0 1 8 8Z" /></svg>
      <span className={`n ${unread > 0 ? 'on' : ''}`}>{unread > 9 ? '9+' : unread}</span>
    </button>
  )

  if (phase === 'reveal' || phase === 'game_over' || phase === 'mrwhite_guess') return null

  if (phase === 'lobby') {
    const guests = players.filter((p) => !p.isHost)
    const readyN = guests.filter((p) => p.ready).length
    const badMax = maxUndercoversFor(Math.max(players.length, MIN_PLAYERS), settings.mrWhites)
    const locked = players.length < MIN_PLAYERS || settings.undercovers > badMax || readyN < guests.length
    const summary = settingsSummary(settings, t)
    return (
      <div className="dock">
        {chatBtn}
        <button className="btn" onClick={() => void copyInvite(state.code, t)}>{t('invite')}</button>
        <button className="summary" onClick={openSetup} title={t('plan_tip')}>
          {summary.map((r, i) => <span key={r.k}>{i > 0 && ' · '}{r.k} <b>{r.v}</b></span>)}
        </button>
        {you.isHost ? (
          <button className="btn pri lg" aria-disabled={locked} onClick={() => !locked && void send('lobby:start')}>{t('ring_bell')}</button>
        ) : (
          <button className={`btn lg ${me?.ready ? 'ok' : 'pri'}`} onClick={() => void send('lobby:ready', { ready: !me?.ready })}>
            {me?.ready ? t('ready_done_label') : t('ready_label')}
          </button>
        )}
        <MicButton />
      </div>
    )
  }

  if (phase === 'describing') {
    const sp = players.find((p) => p.id === state.turnOrder?.[state.turnIndex ?? 0])
    return (
      <div className="dock">
        {chatBtn}
        {myTurn ? <Composer myTurn autoFocus /> : (
          <div className="status">{t('describe_waiting', { name: sp?.nickname ?? '…' })}</div>
        )}
        <MicButton />
      </div>
    )
  }

  if (phase === 'discussion') {
    const alive = players.filter((p) => p.alive).length
    const calls = state.voteCalls ?? []
    const need = Math.floor(alive / 2) + 1
    const called = calls.includes(you.id)
    return (
      <div className="dock">
        {chatBtn}
        <div className="status" />
        {you.alive && (
          <button className={`btn lg ${called ? 'ok' : 'pri'}`} aria-pressed={called} onClick={() => !called && void send('game:callVote')}>
            {t('start_vote')} {calls.length}/{need}
          </button>
        )}
        <MicButton />
      </div>
    )
  }

  if (phase === 'voting') {
    const voted = !!me?.hasVoted
    return (
      <div className="dock">
        {chatBtn}
        <div className="status">{voted ? t('dock_voted') : t('banner_voting')}</div>
        {you.alive && !voted && <button className="btn" onClick={() => void send('vote:cast', { target: 'skip' })}>{t('skip_vote')}</button>}
        <MicButton />
      </div>
    )
  }

  /* result */
  return (
    <div className="dock">
      {chatBtn}
      <div className="status" style={{ textAlign: 'center' }}>{t('tap_continue')}</div>
      <MicButton />
    </div>
  )
}
```

i18n: `invite` already exists (vi `'Mời bạn'`), reuse it; `dock_voted: 'Đã bỏ phiếu'` / `'Vote cast'`; `skip_vote` shorten to `'Bỏ qua'` / `'Skip'`. The vote target chip ("Bạn chọn: Hà") is not available client-side today (the server hides targets) — leave it out; the seat's own vote tick is the confirmation.

- [ ] **Step 2: `Stage.tsx`**

Delete `LobbyUi`, `CallVote`, `ActionBar`, `Composer`, `MicButton`, `useTier`, `MIC_MODES`, `TAP_MS` and their imports that became unused (`agentSVG` stays for the rail, `Face`/`CHARACTERS` stay for the casting call). Replace `<CallVote />`, `<LobbyUi … />`, `<ActionBar … />` with:

```tsx
      <Dock myTurn={myTurn} unread={unread} openChat={() => setSheetOpen(true)} openSetup={() => setSetupOpen(true)} />
```

`ConvoRail` still needs `Composer`: `import { Composer, useTier } from './Dock'` at the top of `Stage.tsx` until Task 9 moves the rail out.

- [ ] **Step 3: CSS deletions** listed in **Files** above. Also delete `#skipnote` in `#verdictwrap` markup and CSS (the dock now says "chạm để tua nhanh").

- [ ] **Step 4: Verify**

Build clean; tests pass. Browser with bots: lobby dock = Mời · summary · Rung chuông · mic (host) / Sẵn sàng (guest); describing = composer on your turn, status otherwise; discussion = Mở bỏ phiếu 1/3; voting = Bỏ qua; result = "chạm để tua nhanh". Phone width: summary hidden, buttons ≥ 52px, nothing wraps off-screen.

- [ ] **Step 5: Commit**

```bash
git add client/src/stage client/src/i18n
git commit -m "feat(stage): phase-aware dock replaces action bar, lobby stack and centre vote token"
```

---

### Task 9: tabbed rail / bottom sheet

**Files:**
- Create: `client/src/stage/Rail.tsx` (move `ConvoRail` from `Stage.tsx:1461–1540`, add tabs)
- Modify: `client/src/stage/Stage.tsx` (import from `./Rail`, remove local copy)
- Modify: `client/src/stage/stage.css` (`.railhead` → deleted; `#convohead` markup gone)

**Interfaces:**
- Produces: `ConvoRail({ open, close, myTurn, openSetup }: { open: boolean; close: () => void; myTurn: boolean; openSetup: () => void })`. Tabs: lobby → `players | settings | chat`; otherwise `clues | chat | players`. Default tab: lobby `players`, game `clues`; switching to `chat` when a new chat message arrives while the sheet is open is **not** automatic (user picks).
- Consumes: `Composer`, `useTier` (Task 8), `settingsSummary` (Task 3), `agentSVG`, `agentColor` from `./rig`.

- [ ] **Step 1: Create `Rail.tsx`**

Copy `ConvoRail` verbatim, then:

1. Split `entries` into two memos: `clueEntries` (kinds `round` | `clue`) and `chatEntries` (kind `chat`). Keep the existing round-scoped chat filter.
2. Tab selection is real state logic, so it lives as pure functions in
   `client/src/stage/hud-format.ts` (tested there, matching how the rest of this
   phase handles logic) and the component only calls them:

```ts
export type RailTab = 'players' | 'settings' | 'chat' | 'clues'

export const railTabsFor = (phase: Phase): readonly RailTab[] =>
  phase === 'lobby' ? ['players', 'settings', 'chat'] : ['clues', 'chat', 'players']

/** The tab to show after a phase change. `prev` is undefined before the first
    room snapshot arrives — mounting mid-match must still land on that phase's
    default rather than stranding the lobby's. */
export function nextRailTab(prev: Phase | undefined, phase: Phase, tab: RailTab): RailTab {
  const tabs = railTabsFor(phase)
  if (prev === undefined || !tabs.includes(tab)) return tabs[0]
  const crossed = (prev === 'lobby') !== (phase === 'lobby')
  return crossed ? tabs[0] : tab
}
```

   In `Rail.tsx`: `const [tab, setTab] = useState<RailTab>(() => railTabsFor(state?.phase ?? 'lobby')[0])`,
   a `prevPhase` ref, and one effect that calls `setTab((t) => nextRailTab(prevPhase.current, state.phase, t))`
   then updates the ref.
3. Replace `<div id="convohead" className="railhead">…</div>` with:

```tsx
      <div className="rail-tabs" role="tablist">
        {tabs.map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {t(`rail_${k}`)}{k === 'chat' && unreadDot}
          </button>
        ))}
      </div>
```

where `tabs = state.phase === 'lobby' ? ['players', 'settings', 'chat'] : ['clues', 'chat', 'players']` and `unreadDot` is `null` (unread lives on the dock button).

4. Body per tab (`<div className="rail-body" ref={listRef}>`):
   - `clues`: the existing `.crounddiv` / `.centry.cluecard` rendering over `clueEntries`; empty → `<p className="u-dim">{t('rail_no_clues')}</p>`.
   - `chat`: `.centry` rendering over `chatEntries`; empty → `t('rail_no_chat')`.
   - `players`: 

```tsx
        {state.players.map((p) => (
          <div key={p.id} className="player-row">
            <span className="face" dangerouslySetInnerHTML={{ __html: agentSVG(p.avatarIdx, { coat: false }) }} />
            <span>{p.id === state.you.id ? t('you') : p.nickname}</span>
            {p.isHost && <span className="rolechip" style={{ height: 22, fontSize: 11 }}>{t('host')}</span>}
            {state.phase === 'lobby'
              ? <span className={`st ${p.ready || p.isHost ? '' : 'wait'}`}>{p.isHost ? '—' : t(p.ready ? 'ready_label' : 'not_ready')}</span>
              : <span className={`st ${p.alive ? '' : 'out'}`}>{p.alive ? '' : t('eliminated')} <span className="pts">{p.score}</span></span>}
          </div>
        ))}
```

   - `settings`:

```tsx
        <div className="set-summary">
          {settingsSummary(state.settings, t).map((r) => <div key={r.k}><span className="k">{r.k}</span><span className="v">{r.v}</span></div>)}
        </div>
        {state.you.isHost && <button className="btn sm" onClick={openSetup}>{t('edit_settings')}</button>}
```

5. Footer: keep `{!myTurn && tab === 'chat' && <Composer myTurn={false} autoFocus={open && tier !== 'wide'} />}` — the chat composer only on the chat tab.

i18n (vi/en): `rail_players: 'Người chơi' / 'Players'`, `rail_settings: 'Cài đặt' / 'Settings'`, `rail_chat: 'Chat' / 'Chat'`, `rail_clues: 'Manh mối' / 'Clues'`, `rail_no_clues: 'Chưa có manh mối' / 'No clues yet'`, `rail_no_chat: 'Chưa ai nói gì' / 'Nobody has said anything yet'`, `host: 'Chủ phòng' / 'Host'`, `not_ready: 'Chưa sẵn sàng' / 'Not ready'`, `eliminated: 'bị loại' / 'out'`, `edit_settings: 'Chỉnh cài đặt' / 'Edit settings'`.

- [ ] **Step 2: `Stage.tsx`** — `import { ConvoRail } from './Rail'`, delete the local one, pass `openSetup={() => setSetupOpen(true)}`.

- [ ] **Step 3: CSS** — delete `.railhead`, `#convoclose`, `#convohead` rules (371–378 region and the `html:not([data-vw="wide"]) #convohead` line). `#convolist` rules can go too (the body is `.rail-body` now); keep `.centry*`, `.crounddiv`, `#convo`, `#convograb`, `#convoscrim` and the tier rules for `#convo`.

- [ ] **Step 4: Verify** — desktop lobby rail shows Người chơi tab with ready states, Cài đặt tab with 4 rows + Chỉnh cài đặt (host only), Chat tab with composer. In game: Manh mối by round, Chat, Người chơi with scores and "bị loại". Phone: chat button opens the sheet with the same tabs; the scene does not move.

- [ ] **Step 5: Commit**

```bash
git add client/src/stage client/src/i18n
git commit -m "feat(stage): tabbed rail — players, settings, clues, chat"
```

---

### Task 10: scoreboard popup stacking and Escape

**Files:**
- Modify: `client/src/stage/stage.css:108–110`
- Modify: `client/src/stage/Stage.tsx` (`onKey` handler in the engine effect)

- [ ] **Step 1: CSS** — the popup must sit above the game-over card (z 58), Mr. White card (57) and rail (47/64):

```css
#sbdim{position:absolute;inset:0;z-index:66;background:rgba(4,6,14,.6);opacity:0;pointer-events:none;transition:opacity .4s}
#stage.sb-open #sbdim{opacity:1;pointer-events:auto}
#stage.sb-open #scoreboard{z-index:67;cursor:zoom-out}
```

`#scoreboard` lives inside `#room`, whose stacking context is below the overlays; to escape it, in `engine.toggleScoreboard` when opening, move the node: `this.stage.appendChild(sb)` before measuring, and on close `this.room.appendChild(sb)` (the `#room` element is `this.room`). Re-measure `r` after the move.

- [ ] **Step 2: Escape** — in `Stage.tsx` engine effect:

```ts
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      eng.closeRadial()
      eng.toggleScoreboard(false)
    }
```

- [ ] **Step 3: Verify** — at game over, click the wall board: popup on top of the result card with a dimmed backdrop; Esc, click outside, or click the board closes it. Rail and menu are under the backdrop.

- [ ] **Step 4: Commit**

```bash
git add client/src/stage/stage.css client/src/stage/engine.ts client/src/stage/Stage.tsx
git commit -m "fix(stage): scoreboard popup stacks above every card and closes on Escape"
```

---

### Task 11: dev bots + dead-code sweep + final QA

**Files:**
- Create: `scripts/bots.mjs`
- Modify: `client/src/i18n/vi.ts`, `en.ts` (delete keys no longer referenced), `client/src/stage/stage.css` (delete orphaned rules), `README.md` (one paragraph under Dev)

- [ ] **Step 1: `scripts/bots.mjs`**

```js
// Three guest bots join a room, ready up, submit a clue on their turn, call the
// vote, vote for a random living player, and guess "xoài" as Mr. White.
// Usage: node scripts/bots.mjs ROOMCODE [http://localhost:3011]
import { io } from 'socket.io-client'

const [code, BASE = `http://localhost:${process.env.PORT ?? 3001}`] = process.argv.slice(2)
if (!code) { console.error('usage: node scripts/bots.mjs ROOMCODE [server-url]'); process.exit(1) }
const names = ['Linh', 'Minh', 'Hà']
const clues = ['nó màu vàng', 'mua ở chợ', 'ăn buổi sáng', 'ngọt lắm', 'ai cũng thích']
const pick = (a) => a[Math.floor(Math.random() * a.length)]
const ack = (s, ev, p = {}) => new Promise((res) => s.emit(ev, p, res))

for (const name of names) {
  const r = await fetch(`${BASE}/auth/guest`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ displayName: name }) }).then((x) => x.json())
  const s = io(BASE, { auth: { session: r.token } })
  await new Promise((ok) => s.on('connect', ok))
  console.log(name, JSON.stringify(await ack(s, 'room:join', { code: code.toUpperCase(), nickname: name, avatarIdx: Math.floor(Math.random() * 14) })))
  let acted = ''
  s.on('room:state', (st) => {
    const key = `${st.phase}:${st.round}:${st.turnIndex ?? ''}`
    const me = st.players.find((p) => p.id === st.you.id)
    if (st.phase === 'lobby' && me && !me.ready && !me.isHost) ack(s, 'lobby:ready', { ready: true })
    if (acted === key) return
    if (st.phase === 'describing' && st.turnOrder?.[st.turnIndex] === st.you.id) { acted = key; setTimeout(() => ack(s, 'describe:submit', { text: pick(clues) }), 2500) }
    if (st.phase === 'discussion') { acted = key; setTimeout(() => { ack(s, 'chat:send', { text: `hmm ${name} nghi ai đó…` }); ack(s, 'game:callVote') }, 4000) }
    if (st.phase === 'voting' && st.you.alive) { acted = key; const tg = st.players.filter((p) => p.alive && p.id !== st.you.id); setTimeout(() => ack(s, 'vote:cast', { target: pick(tg).id }), 3000) }
    if (st.phase === 'mrwhite_guess' && st.guesserId === st.you.id) { acted = key; setTimeout(() => ack(s, 'mrwhite:guess', { word: 'xoài' }), 3000) }
  })
}
console.log('bots running — Ctrl-C to stop')
```

`socket.io-client` is already a workspace dependency (hoisted to the root `node_modules`), so `node scripts/bots.mjs` resolves it from the repo root. Add to `README.md` under **Dev**:

```
Need players? `node scripts/bots.mjs CODE` seats three guest bots in room CODE
that ready up, describe, vote and guess on a timer (server on $PORT, default 3001).
```

- [ ] **Step 2: Dead keys and rules**

For each key in `vi.ts`, `grep -rn "'<key>'" client/src` — delete keys with zero hits from both dictionaries. Expected removals include: `leave_confirm`, `hint_discussion`, `hint_voting`, `hint_mrwhite`, `your_turn`, `invite_kick`, `need_more`, `ready_count`, `ready_kick`, `allready_*`, `start_locked_*`, `too_many_bad_for`, `ready_hint`, `mode_clue`, `mode_chat`, `turn_now`, `plan_imp`, `copied`, `vote_called`, `chat_header` (check), `start_flash` stays (engine). Run `npm run build` after — a deleted key that is still used fails the typecheck.

In `stage.css`, for each selector deleted in Tasks 4–9 run `grep -c` to confirm no rule remains; also drop `html[data-vw=…] #lobbyui/#primary/#gameplan/#callvote/#chatpill/#actionbar` tier overrides.

- [ ] **Step 3: Full QA (the spec §10 manual pass)**

Run `npm run dev`, then `node scripts/bots.mjs CODE` after creating a room. At **1440×900** and **390×844** (DevTools device toolbar, iPhone 14 Pro preset), play one full match and check:

| check | expected |
|-------|----------|
| `document.getElementById('stage').scrollTop` after focusing the clue input | `0` |
| top bar text during describing | `Vòng N · Mô tả · lượt của X · 0:21`, never "Thảo luận" |
| phone: phase pill vs room chip vs menu | no overlap, pill truncates with ellipsis |
| nothing at the table centre except dossier / polaroid / Mr. White card / game-over card | true |
| word pill | hidden by default, hold reveals (phone), click toggles (desktop) |
| copy link | toast "Đã chép link mời ✓" within 2s |
| leave | dialog, no timer; Ở lại keeps you in the room |
| scoreboard popup at game over | above the result card; Esc closes |
| phone chat sheet | opens over the scene; scene does not move; tabs work |
| `npm test` (client + server) and `npm run build` | green |

Save four screenshots (desktop lobby, desktop describing, phone voting, phone game over) to `docs/design/screens/v8-phase1-*.png` for the PR.

- [ ] **Step 4: Commit and open the PR**

```bash
git add scripts/bots.mjs README.md client/src/i18n client/src/stage/stage.css docs/design/screens
git commit -m "chore(stage): dev bots, prune dead HUD strings and rules"
git push -u origin HEAD
gh pr create --title "Shell v8 phase 1: stage layout + HUD" --body-file - <<'EOF'
Implements phase 1 of docs/superpowers/specs/2026-09-08-shell-v8-design.md.

- fixed stage can no longer scroll itself (`overflow: clip`)
- one token/component file `client/src/ui.css`
- top bar (room chip · phase + timer · menu), banner, paper word pill
- phase-aware dock replaces action bar, lobby stack and the centre vote token
- tabbed rail / bottom sheet: players · settings · clues · chat
- menu sheet with a real leave dialog; scoreboard popup stacks above cards
- `scripts/bots.mjs` for local play-testing

Screenshots in docs/design/screens/v8-phase1-*.png.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01Wbuu2HRgA6F2tyNtwAboWN
EOF
```

---

## Self-review against the spec (§6, §9 phase 1)

| spec item | task |
|-----------|------|
| `overflow: clip`, no focus-scroll | 1 |
| tokens/components in `ui.css` | 2 |
| top bar: room chip copies link + toast; phase pill is the single phase source; timer `m:ss`, red < 10s | 3, 4 |
| banner is the only message zone; reconnect alert in the banner; centre notes removed | 7 |
| word pill hidden by default, hold to reveal, Mr. White / eliminated texts | 3, 6 |
| dock table per phase | 8 |
| menu sheet; leave confirm dialog, no timed double-tap | 5 |
| rail tabs (lobby: players/settings/chat; game: clues/chat/players); phone sheet never moves the scene | 9, 1 |
| scoreboard popup portal-ish, above result sheet, Esc / outside closes | 10 |
| settings sheet opens scrolled to top | 5 |
| scene scale `min(100vw/1280, 100vh/800)` | deliberately skipped: seats are already laid out from the measured stage rect (`composition.test.ts`); the audit's horizontal overflow was the scroll bug fixed in Task 1. Re-open if Task 11 QA still shows a seat outside the viewport. |
| `ConnectionBanner` replaced inside the room | 7 |
| tests for pure helpers, manual pass at both sizes | 3, 11 |

Type names used across tasks: `HudTop`, `MenuSheet`, `WordPill`, `Banner`, `toast`, `copyInvite`, `PHASE_KEY` (Hud.tsx); `Dock`, `Composer`, `MicButton`, `useTier` (Dock.tsx); `ConvoRail` (Rail.tsx); `Modal` (Modal.tsx); `fmtClock`, `phaseSub`, `bannerFor`, `wordPillText`, `settingsSummary` (hud-format.ts); engine option `onNote`.

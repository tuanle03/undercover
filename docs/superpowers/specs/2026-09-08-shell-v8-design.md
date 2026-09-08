# Shell v8 — one design language for app chrome and stage HUD

Date: 2026-09-08. Mockup (the visual spec): `docs/design/proto-v8-shell.html`.
This document is the behavioural spec that goes with it. Where the two disagree,
the mockup wins for look, this file wins for behaviour.

## 1. Goal

Make Undercover feel like one product. Today the login/home/profile screens and
the in-room diorama are two unrelated UIs with two palettes, two button styles,
no navigation model, and a game-over moment that shows no reward. v8 keeps the
diorama and replaces everything layered on top of it, plus every screen outside
the room, with a single token set and component kit.

Priorities, in order: clarity → usability → consistency → visual quality.

## 2. Decisions taken (from the 2026-09-08 review)

| # | Question | Decision |
|---|----------|----------|
| A | Keep the diorama? | Yes. Scene, weather, seats, throws, polaroid reveal all stay. Only the HUD layer changes. |
| B | What is "rank"? | Coins, as today. Add a **tier** derived from coins, shown next to the name. No seasons. |
| C | In-room scoreboard | Keep the wall board and its popup. Fix stacking (popup above everything, backdrop, Esc / click-outside closes). Do not add it to the rail. |
| D | Secret word | Hidden by default; press-and-hold (or tap-toggle on desktop) to reveal. |
| E | Primary button colour | Lamp amber. Red is reserved for Undercover / danger. |
| F | Routing | Tiny in-house router on `history` + `popstate`. No new dependency (5 routes, ~40 lines). |
| G | Rollout | Four shippable phases, see §9. |
| H | Auth | Guest login allowed in **both** `AUTH_MODE=guest` and `AUTH_MODE=google`. In google mode the login screen shows Google first, guest below. |

## 3. Design system

Tokens live in one file, `client/src/ui.css`, which replaces the primitives in
`styles.css`. `stage/stage.css` keeps everything that draws the scene and drops
its own HUD/button/card rules in favour of `ui.css`.

Colour (all existing values, now with fixed roles):

| token | value | role |
|-------|-------|------|
| `--ink` | #0B0E1A | page ground |
| `--s1` / `--s2` / `--s3` | #141A2E / #1D2440 / #273052 | card / secondary button / hover |
| `--line` / `--line2` | #2A3354 / #38426B | hairlines / control borders |
| `--txt` / `--dim` / `--mute` | #EDEFF7 / #9AA3C0 / #6B7396 | text |
| `--paper` / `--paper2` / `--paper-ink` / `--paper-dim` | #F2E7C9 / #E4D5AE / #2B2117 / #6E5F48 | content you *read*: secret word, clues, result sheet, replay header |
| `--lamp` / `--lamp2` / `--lamp-ink` | #FFB454 / #F79A2B / #2A1A05 | every primary action |
| `--coin` | #FFC85C | coin amounts only |
| `--safe` / `--signal` / `--wild` | #3DDC97 / #FF4D5E / #B48CFF | Civilian / Undercover / Mr. White — and nothing else. `--safe` doubles as "won", `--signal` as "destructive". |
| `--info` | #4DD6FF | informational rows |

Type: Baloo 2 (display, 700/800) + Nunito (body, 600/700/800). Scale: 34 / 24 /
18 / 15 / 13 / 12-label. Labels are the only uppercase text.

Shape: radius 8 (small chips) / 14 (buttons, inputs) / 22 (cards, sheets).
Touch targets ≥ 48px on phones, icon buttons 44px. Spacing steps 4 / 8 / 12 /
16 / 20 / 28.

Components (names are the CSS classes in the mockup and become the real ones):
`btn` (`pri` / `ghost` / `danger` / `sm` / `lg` / `icon` / `wide`), `input`,
`code-boxes`, `card` (`paper` / `flat`), `chip` (`civ` / `uc` / `mw` / `win` /
`lose` / `live`), `coin`, `tier`, `tile`, `bar`, `tabs`, `list` / `it`,
`topnav`, `tabbar`, `mtop`, and the stage set: `hud-top`, `banner`, `wordpill`,
`dock`, `rail`, `sheet`, `result`.

Rules: no emoji as system icons (coin, mic, chat, roles are SVG/CSS); emoji only
for avatars and reactions. One motion moment per phase change; honour
`prefers-reduced-motion`.

## 4. Information architecture and routing

Routes:

| path | screen | notes |
|------|--------|-------|
| `/` | Home ("Chơi") | create room, join by code |
| `/rank` | Leaderboard | |
| `/me` | Profile + stats + history | |
| `/me/history/:id` | Replay | |
| `/r/:code` | Room (Stage) | unchanged; lobby and game share it |

There is no `/login` path. When unauthenticated, `Router` renders `Login` at
whatever path was requested and keeps that path, so `/r/YHXN` → login → straight
into the room, skipping Home.

Router implementation: `client/src/router.ts` exposing `useRoute(): { path,
params }`, `navigate(path, { replace? })`. It listens to `popstate`, and
`navigate` calls `history.pushState` then notifies subscribers. The existing
`history.replaceState('/r/CODE')` calls in `Home` become `navigate(..., {replace:true})`.

Navigation chrome (`client/src/components/AppShell.tsx`):
- ≥ 900px: top nav — brand, links Chơi / Xếp hạng / Hồ sơ, user chip (avatar,
  name, coins) on the right.
- < 900px: `mtop` title row + bottom `tabbar` with three tabs.
- Inside `/r/:code` no AppShell; the stage owns the viewport.

Language switch moves from a floating absolute pill into the top nav / `mtop`
and into the in-room menu sheet.

## 5. Screens outside the room

### 5.1 Login
- Left/top: eyebrow "Trò chơi suy luận cho 4–10 người", headline, one-paragraph
  pitch, three role mini-cards (civ / uc / mw colours).
- Card "Vào chơi": name input (2–20 chars) inside a real `<form>`; Enter submits.
- Info row (`--info`): "Tài khoản lưu trên trình duyệt này. Xoá dữ liệu trang
  hoặc đổi máy là mất lịch sử và xu."
- Google mode: Google button on top, divider "hoặc chơi với tên tạm", then the
  same guest form. Guest mode: guest form only.
- Errors render inline under the form in `--signal`, never as a toast.

### 5.2 Home
- Hero card: headline, one line of rules ("Cần 4 người để bắt đầu, tối đa 10"),
  `Tạo phòng mới` (pri, lg) and beside it four `code-boxes` + `Vào`. `Vào` is
  disabled until 4 letters; typing auto-uppercases and auto-advances; paste of a
  full code or a `/r/CODE` URL fills all four.
- "Ván gần nhất" card: result chip, role chip, word, room code, rounds, coins
  earned, time. Links to `/me/history/:id`. Hidden when there is no history.
- Right column (desktop) / stacked (mobile): "you" card (avatar, name, tier,
  rank position, four tiles: Ván / Thắng % / Chuỗi / Xu), "Cách chơi 60 giây"
  paper card that opens the existing How-to-Play carousel, "Thưởng hằng ngày"
  flat card showing `+25` until claimed today.
- Data: `/api/me`, `/api/me/stats`, `/api/me/matches?limit=1`, `/api/leaderboard`
  (for rank position, see §7).

### 5.3 Profile (`/me`)
- Header: avatar (lg), name, tier badge, "Tham gia {date} · #{rank}", `Sửa hồ sơ`
  button → edit sheet (name input + avatar grid + Lưu / Huỷ). Saving name and
  avatar happens together on Lưu (today avatar saves on click, name on Save —
  unify).
- Four tiles: Ván đã chơi / Tỉ lệ thắng / Chuỗi thắng (with "kỷ lục N") / Xu.
- "Hiệu suất theo vai": three rows, role chip, "N ván · X%", bar in the role
  colour.
- History list (20 most recent): result chip, role chip, word (or "đoán đúng
  'X'" / "—" for Mr. White), room code, rounds, coins, relative date (Hôm nay /
  Hôm qua / d MMM). Row → `/me/history/:id`.
- Mobile: tiles → tabs `Thống kê | Lịch sử` → content.
- Footer: `Đăng xuất` as ghost button with the guest caveat beside it.

### 5.4 Leaderboard (`/rank`)
- Header "Xếp hạng", subline "Theo xu tích luỹ · N người chơi".
- Column headers: # / Người chơi / Thắng / ván / Xu. Top 3 rank numbers in
  `--lamp`. Tier badge next to top names.
- My row highlighted in place; if I am outside the returned rows, a pinned "me"
  row at the bottom shows my real rank.
- "Tất cả / Tuần này" toggle is **not** built (no seasons, decision B). The
  mockup shows it greyed; drop it.

### 5.5 Replay (`/me/history/:id`)
- Mobile: full page. Desktop: 480px right drawer over `/me`.
- Paper header: "Bạn thắng/thua" in `--safe`/`--signal`, subline "Phe X thắng ·
  reason", coins earned, then the reveal grid (avatar, name, role in role
  colour, word).
- Timeline by round: clue bubbles with avatar + name, then a verdict chip
  ("Minh bị loại · Mr. White", "Hoà phiếu · không ai bị loại"), Mr. White guess
  line where relevant.
- Clue text is shown as submitted; no name prefix is added.

### 5.6 Tier
`shared/tier.ts`: `tierFor(coins)` → `bronze` < 200 ≤ `silver` < 500 ≤ `gold`.
Labels Đồng / Bạc / Vàng. Client-only, no persistence.

## 6. Inside the room — HUD

The scene is untouched. The HUD becomes three fixed zones, all
`position:fixed`, all styled from `ui.css`:

**Top bar** (60px desktop / 52px + safe-area phone): room chip on the left
(`● YHXN`, click copies the `/r/CODE` link and shows a 2s toast "Đã sao chép
link"); phase pill in the centre (`Vòng 2 · Mô tả` + sub-label + timer chip);
`⋯` menu on the right. The phase pill is the single source of phase text — the
old `#phase` title, `#turnchip`, and timer ring are removed.

Timer chip: `m:ss`, lamp background, turns `--signal` under 10s. Present in
describing / discussion / voting / mrwhite_guess.

**Banner**: one pill directly under the top bar, centred, for the one sentence
the player needs now. Nothing is ever rendered at the table centre anymore
(removes the "MỜI BẠN BÈ / Cần thêm 3 điệp viên", "BẮT ĐẦU!", "Chạm một điệp
viên…" overlays). Connection loss uses the same banner in `--signal`
("Mất kết nối — đang thử lại"), replacing `ConnectionBanner` inside the room.

**Word pill**: top-left under the top bar, paper. "Từ của bạn ••••••" with an
eye icon; hold to reveal (pointerdown/up), click toggles on desktop. Mr. White
sees "Bạn không có từ". Eliminated players see "Bạn bị loại · xem tiếp".

**Dock**: bottom strip, phase-dependent content (mockup §10 table):

| phase | dock |
|-------|------|
| lobby (host) | `Mời bạn bè` · settings summary text (click → settings sheet) · `Rung chuông bắt đầu` (pri) · mic |
| lobby (guest) | `Mời bạn bè` · `Sẵn sàng` (pri) / `Bỏ sẵn sàng` · mic |
| reveal | hidden (dossier card owns the screen) |
| describing, my turn | clue input (paper, lamp border, send button) · mic |
| describing, other | status "Lượt của **Linh**…" · chat · mic |
| discussion | `Mở bỏ phiếu 1/3` (pri) · chat · mic |
| voting | status "Bạn chọn: **Hà** — chạm lại để đổi" / "Chạm người bạn nghi ngờ" · `Bỏ qua` |
| result | "Chạm để tua nhanh" |
| mrwhite_guess | guesser: paper sheet with input + timer; others: status "Minh đang đoán…" |
| game_over | hidden (result sheet owns the screen) |

**Menu sheet** (`⋯`): Cách chơi · Âm thanh on/off · Chế độ yên tĩnh · Ngôn ngữ ·
Rời phòng. Rời phòng opens a real confirm dialog (Rời / Ở lại), no timed
double-tap.

**Rail / sheet**: desktop right rail 340px with tabs `Người chơi | Cài đặt | Chat`
in the lobby and `Manh mối | Chat | Người chơi` in game; the tab strip is the
existing `#convo` rail with a real tab control. Phone: the same content as a
bottom sheet opened from the chat button in the dock, with a grab handle;
opening it never moves the scene.

**Scoreboard popup** (decision C): unchanged content, moved to a top-level
portal with a backdrop, `z-index` above the result sheet, closes on Esc, click
outside, and the ✕.

Settings sheet: opens scrolled to top. Content unchanged.

Layout fixes (root causes from the audit):
- `#stage` gets `overflow: clip` (not `hidden`) so focusing the clue input can
  no longer scroll the fixed root; clue input additionally calls
  `scrollIntoView` guard-free (remove any focus-scroll).
- Scene scale = `min(100vw / 1280, 100vh / 800)` via `--scale`; seats and props
  keep their design coordinates. Nothing in the scene may exceed the viewport.
- The phase pill uses `min-width: 0` and truncates; it never collides with the
  room chip or menu because those have fixed widths and the pill sits in
  `flex: 1` between them.

## 7. Result sheet and payout

At `game_over` the dock is replaced by a paper sheet (centred card desktop,
bottom sheet mobile, scrollable):

1. "Bạn thắng" / "Bạn thua" (safe / signal), subline "Phe X thắng — reason".
   Reasons: "gián điệp bị lộ ở vòng N", "gián điệp sống sót", "Mr. White đoán
   đúng", "phe Dân bị áp đảo".
2. Coins earned: total in `coin lg`, then one line per bonus, then "Tổng · số dư N".
   Anonymous seats (no account) see "Đăng nhập để nhận xu" instead.
3. Reveal grid: every player, avatar, name, role in role colour, word / guess.
4. `Chơi lại · k/n sẵn sàng` (pri) and `Rời phòng`.

Server changes:
- `coins.ts`: `awardCoinLines(input): Record<userId, CoinLine[]>` where
  `CoinLine = { key: keyof typeof COIN_TABLE, n: number }`. `awardCoins` becomes
  `sum(awardCoinLines(...))` so existing tests stay valid.
- `Room.gameOver()`: compute the end record, call `onMatchEnd` **before**
  `setPhase('game_over')`, store its return value as `this.payouts:
  Record<playerId, CoinLine[]>`, then `setPhase`. `onMatchEnd` returns the
  payouts map (empty when the match is not recordable).
- `ClientRoomState.payout?: { lines: CoinLine[], balance: number }` present only
  for the requesting player during `game_over`.
- Client: on entering `game_over`, `GameProvider` calls `auth.refresh()` so the
  user chip and Home show the new balance (fixes the stale `🪙 0`).

Leaderboard: `GET /api/leaderboard` gains an optional bearer; when authed the
response becomes `{ rows, me: { rank, coins, wins, played } | null }`. Rank =
`1 + count(users with more coins)`.

## 8. Auth

- `guestLogin` route drops the `authMode() !== 'guest'` guard; guest accounts
  work in both modes. `/auth/google` keeps its google-only guard.
- Socket: unchanged — a guest session resolves `ctx.user`, so `auth:required`
  is not emitted.
- Login screen: Google button (when `VITE_GOOGLE_CLIENT_ID` is set) above the
  guest form; guest form always present.
- README auth section updated to say guest works in both modes.

## 9. Rollout (each phase is one PR, each ships alone)

1. **Stage layout + HUD** — `ui.css` tokens/components, `overflow: clip`,
   scene scale, top bar / banner / word pill / dock / menu sheet / confirm
   leave / scoreboard portal / clipboard toast. Remove centre-table overlays.
2. **Result sheet + payout** — coin lines, `payout` in state, `refresh()` on
   game over, result sheet UI.
3. **Shell** — router, AppShell (top nav + tab bar), Login (with guest-in-google),
   Home, Profile + edit sheet, Leaderboard with `me`, tier. Delete `styles.css`
   primitives that `ui.css` replaces.
4. **Replay** — `/me/history/:id` page/drawer.

## 10. Testing

Server (vitest): `awardCoinLines` sums to `awardCoins` for every existing coin
test fixture; `payout` appears in `snapshotFor` only at `game_over` and only
for the owner; `/auth/guest` returns 200 under `AUTH_MODE=google`;
`/api/leaderboard` returns `me.rank` for an authed user outside the top 50.

Client (vitest): router parses the five paths and `:id`/`:code` params;
`tierFor` thresholds; Login form submits on Enter; word pill reveals on hold.

Manual, per phase, in Chrome at 1440×900 and 390×844: play one full match with
the bot script (`scratchpad/bots.mjs` pattern) and confirm no element leaves
the viewport, no internal scroll, phase pill text always readable.

## 11. Out of scope

Seasons / weekly boards, friends, shop or cosmetics, new avatars, changes to
game rules, changes to the diorama engine, dark/light theming (the product is
single-theme by design).

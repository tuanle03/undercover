# Undercover Webgame — Design Spec

Ngày: 2026-08-14. Trạng thái: đã duyệt qua 4 phần brainstorming.

## Tổng quan

Webgame social deduction **Undercover** (lấy cảm giác realtime của Among Us): phòng chơi theo room code, role bí mật, chat tự do, vote loại người, elimination qua nhiều round tới khi một phe thắng. Ưu tiên mobile, chạy tốt trên desktop. Đơn giản — không account, không database.

## Quyết định nền tảng (đã chốt)

- **Stack:** Node + TypeScript + Socket.io (server), Vite + React + TypeScript (client).
- **Roles v1:** Civilian / Undercover / Mr. White.
- **Identity:** nickname ẩn danh, không DB. State 100% in-memory; mất khi server restart (chấp nhận cho party game). Reconnect bằng `playerId` trong localStorage.
- **Từ khóa:** file JSON built-in ~100–200 cặp từ tiếng Việt (ví dụ: cà phê / trà sữa). Random mỗi game, không lặp trong cùng room session.
- **Game loop:** elimination cổ điển — chia từ + role 1 lần đầu game, mỗi round loại tối đa 1 người tới khi có phe thắng.
- **Server-authoritative:** client chỉ gửi intent (vote, chat…); server validate, giữ state, broadcast. Phase timer chạy trên server.

## Architecture

```
undercover/
├── server/          # Node + TypeScript + Socket.io
│   └── src/
│       ├── index.ts     # HTTP + Socket.io setup, serve client build
│       ├── room.ts      # Room class: state + FSM + phase timers
│       ├── rules.ts     # win check, vote tally, validate settings (pure functions)
│       └── words.ts     # load word-pairs.json
├── client/          # Vite + React + TypeScript
│   └── src/
│       ├── screens/     # Home, Lobby, Game
│       ├── components/  # Chat, VotePanel, WordCard, ResultModal…
│       └── socket.ts
└── shared/
    └── types.ts     # Phase, events, ClientRoomState — import cả 2 bên
```

- Production: server serve luôn client build → 1 process, 1 deploy (Railway/Fly).
- Dev: Vite dev server proxy WebSocket sang server.

### Data model (in-memory)

```ts
type Player = {
  id: string            // uuid, client giữ trong localStorage → reconnect
  nickname: string
  avatarIdx: number     // 12 avatar màu/emoji preset
  isHost: boolean
  connected: boolean
  ready: boolean
  alive: boolean
  role?: 'civilian' | 'undercover' | 'mrwhite'
  word?: string
  vote?: string | 'skip' | null
}

type RoomSettings = {
  undercovers: number      // 1–3, default 1
  mrWhites: number         // 0–2, default 1
  discussionSecs: number   // 30–600, default 180
  votingSecs: number       // 15–120, default 30
  guessSecs: number        // 10–60, default 20
  revealSecs: number       // 3–10, default 5
  resultSecs: number       // 5–20, default 8
}

type Room = {
  code: string               // 4 chữ cái A-Z
  phase: Phase
  round: number
  settings: RoomSettings
  players: Map<string, Player>
  wordPair?: { civilian: string; undercover: string }
  chat: ChatMessage[]        // cap 200
  phaseEndsAt?: number       // epoch ms — client render countdown từ đây
  timer?: NodeJS.Timeout     // 1 timeout duy nhất cho phase hiện tại
}

const rooms = new Map<string, Room>()
```

- GC: room không còn ai connected quá 5 phút → xóa.

### Nguyên tắc sync

Mỗi thay đổi state → broadcast **full personalized snapshot** (`room:state`) cho từng người: chỉ chứa role/word của chính người nhận, người khác chỉ lộ `hasVoted: boolean`. Không diff, không event replay — snapshot <5KB, reconnect nhận 1 snapshot là đủ. Chat và typing là 2 event append riêng, không nằm trong snapshot.

Countdown: client render từ `phaseEndsAt` so với clock local (lệch vài trăm ms chấp nhận được). Hết giờ server tự chuyển phase — không tin client.

## State machine & luật chơi

```
lobby → assign (chia role+từ) → reveal (revealSecs)
  → discussion (discussionSecs) → voting (votingSecs) → result (resultSecs)
      ├─ loại Mr. White → mrwhite_guess (guessSecs) ─┬─ đoán đúng → game_over
      │                                              └─ sai → tiếp ↓
      ├─ win condition đạt → game_over → (chơi lại) → lobby
      └─ chưa ai thắng → discussion (round+1)
```

Mỗi phase = 1 `setTimeout`. Chuyển sớm được (mọi người vote xong; host bấm "Vote ngay") → clear timer, chuyển luôn.

### Settings (host chỉnh trong lobby)

- Chỉ host sửa (`lobby:updateSettings`), chỉ khi `phase === 'lobby'`. Mọi người thấy live.
- Validate lúc **start**, không phải lúc sửa: `undercovers ≥ 1`, `undercovers + mrWhites <` số civilian (phe xấu ít hơn phe tốt). Sai → nút Start disable kèm lý do.
- Timer: stepper với preset; server clamp min/max.
- "Chơi lại" giữ nguyên settings.

### Luật

- **Start:** ≥4 người (max 10), tất cả ready, settings hợp lệ.
- **Reveal:** round 1 — mỗi người thấy từ của mình; Mr. White thấy "Bạn là Mr. White 🤫". Round sau bỏ qua reveal, vào thẳng discussion.
- **Voting:** chỉ alive players; target = alive player khác hoặc `skip`. Đổi vote tới hết giờ. Hết giờ: chưa vote = skip. Tất cả vote xong = kết thúc sớm. Disconnected mà alive → auto skip.
- **Tally:** nhiều vote nhất → loại + reveal role người đó. Tie số cao nhất, hoặc skip ≥ số cao nhất → không ai bị loại, sang round mới. Bảng result lộ ai vote ai (chỉ lúc này mới lộ).
- **Mr. White guess:** modal nhập từ. So sánh normalize: lowercase, trim, gộp khoảng trắng. Đúng = Mr. White thắng solo. Sai/hết giờ = game tiếp.
- **Win check** (sau mỗi lần loại):
  - Undercover + Mr. White chết hết → Civilian thắng.
  - Alive ≤ 2 mà còn ≥1 Undercover/Mr. White → phe Undercover thắng.
- **Game over:** reveal toàn bộ role + 2 từ. Host bấm "Chơi lại" → về lobby giữ người, reset ready.

### Disconnect / leave

- Disconnect: `connected = false`, vẫn alive, không pause game.
- Lobby: disconnect quá 30s → remove khỏi phòng.
- Trong game: leave hẳn hoặc disconnect quá 2 phút → xử như bị loại (reveal role), chạy win check.
- Host rời → chuyển host cho người vào sớm nhất còn lại.

## Socket protocol

Tất cả client→server event có ack callback `{ok}` / `{error}`.

```ts
// Client → Server
'room:create'   { nickname, avatarIdx }        → { code, playerId }
'room:join'     { code, nickname, avatarIdx }  → { playerId } | lỗi (đầy/đang chơi/trùng tên)
'room:leave'    {}
'lobby:ready'          { ready: boolean }
'lobby:updateSettings' { ...RoomSettings }      // host only
'lobby:start'          {}                       // host only
'chat:send'     { text }        // max 300 chars, rate limit 1 msg/500ms
'chat:typing'   {}              // client throttle 2s
'vote:cast'     { target: playerId | 'skip' }
'mrwhite:guess' { word }
'game:playAgain'{}                              // host only

// Server → Client
'room:state'    ClientRoomState   // full personalized snapshot
'chat:message'  { id, playerId, nickname, text, ts }
'chat:typing'   { playerId }      // client tự clear sau 3s
'room:closed'   { reason }
```

```ts
type ClientRoomState = {
  code, phase, round, settings, phaseEndsAt,
  you: { id, role?, word?, alive, isHost },
  players: [{ id, nickname, avatarIdx, alive, connected, ready, isHost, hasVoted }],
  lastResult?: { votes: {voterId, target}[], eliminatedId?, revealedRole?, tie?: boolean },
  winner?: 'civilian' | 'undercover' | 'mrwhite',
  revealAll?: { playerId, role, word }[]   // game_over
}
```

Server strip snapshot theo từng người nhận — không leak role/word/vote target qua network tab.

### Reconnect

1. Client giữ `{playerId, roomCode}` trong localStorage, gửi trong Socket.io handshake `auth`.
2. Server match playerId → gắn socket mới, `connected = true`, gửi 1 snapshot + 50 chat gần nhất.
3. Client show banner "Đang kết nối lại…" khi mất kết nối (Socket.io tự retry).
4. Không match → clear localStorage, về Home kèm thông báo.

### Trust boundary

Server validate mọi intent: đúng phase, đúng quyền (host-only, alive mới chat/vote, Mr. White mới guess), target hợp lệ, độ dài text, rate limit. Sai → ack `{error}`, không crash, không broadcast. Spectator đọc chat, không gửi được — server chặn.

## UX flow & screens

```
Home → Lobby → Game (1 screen, UI đổi theo phase) → Game Over → Lobby
```

Mobile-first single column. Desktop: cùng layout, max-width ~480px căn giữa, nền tối trang trí.

- **Home:** logo, nickname input (lưu localStorage), chọn avatar (grid 12), nút "Tạo phòng" / "Nhập mã" (4 ô chữ, auto-uppercase, auto-submit). Join link thẳng: `/r/ABCD`.
- **Lobby:** room code to + tap copy + share (Web Share API / copy link). Grid avatar, badge 👑 host, ✓ ready, mờ khi disconnected. Settings panel: host chỉnh stepper, người khác read-only, cập nhật live. Nút Ready toggle đáy màn hình; host thấy Start (disable kèm lý do khi chưa hợp lệ).
- **Game screen** — khung cố định: WordCard ghim trên đầu + progress bar countdown; player strip ngang (alive/dead/hasVoted/online); vùng giữa đổi theo phase; input đáy.
  - **WordCard:** úp mặc định, **tap giữ để xem** (chống nhìn trộm). Mr. White: card tím. Spectator: card xám "Bạn đã bị loại".
  - **Reveal:** full-screen card flip (revealSecs), tự úp → discussion.
  - **Discussion:** chat bubble + avatar màu, typing indicator, chấm online trên strip. Host có nút "Vote ngay ⏩".
  - **Voting:** overlay trượt lên (chat thu nhỏ phía sau). Grid avatar alive kiểu Among Us — tap chọn → viền đỏ + xác nhận ✓. Nút **Skip Vote** riêng, xám. Người khác chỉ thấy badge "✓ đã vote", không thấy target. Đổi vote được. 10s cuối countdown đỏ + haptic mobile.
  - **Result (resultSecs):** modal — phiếu bay vào đếm stagger 200ms → bảng ai vote ai → công bố: "An là **Undercover**!" (màu theo role) hoặc "Không ai bị loại 😶" khi tie/skip.
  - **Mr. White guess:** mọi người thấy "Mr. White đang đoán từ… 👀" + countdown; Mr. White thấy input.
  - **Game Over:** banner phe thắng (confetti 🎉 / màn đỏ 🔪 / tím 🎭), bảng reveal toàn bộ role + từ. Host: "Chơi lại"; người khác: "Chờ host…".
- **Spectator:** thấy mọi thứ public, chat input khóa nhãn "Spectator 👻", không có vote UI, avatar xám ❌.
- **Feedback:** phase chuyển = slide + toast tên phase to giữa màn ("VOTING!"). Sound nhẹ (tick 5s cuối, reveal), mute toggle. Toast join/leave. CSS transition + 1 lib confetti — không animation framework.

## Error handling

- Mọi client event sai → ack `{error: string}`, UI toast, không đổi state.
- Join lỗi: phòng không tồn tại / đầy (10) / đang chơi / trùng nickname → message rõ.
- Server crash/restart: mất room (chấp nhận). Client nhận reconnect fail → về Home.
- Room GC → `room:closed` cho ai còn kết nối.

## Testing

- **Unit (vitest):** `rules.ts` — tally (tie, skip, majority), win check, role distribution, settings validation, normalize từ Mr. White. Pure functions, test dày nhất ở đây.
- **Integration:** socket.io-client giả 4–5 client vào 1 server in-process: full game happy path, reconnect giữa voting, disconnect → auto-skip, host migration.
- **Manual:** checklist mobile (tap giữ WordCard, share link, haptic).

## Ngoài scope v1

Account/stats/history, spectator chat riêng (ghost chat), host tự nhập cặp từ, song ngữ, matchmaking public, Redis persistence, nhiều phòng scale ngang.

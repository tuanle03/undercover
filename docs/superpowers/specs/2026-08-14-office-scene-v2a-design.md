# Undercover v2a — Office Scene Design Spec

Ngày: 2026-08-14. Trạng thái: đã duyệt qua 5 phần brainstorming. Nền tảng: v1 đã merge (spec `2026-08-14-undercover-webgame-design.md`).

## Tổng quan

Biến Game screen từ UI phẳng thành **khung cảnh văn phòng**: nhân vật ngồi quanh 2 dãy bàn suốt ván, chat hiện thành bubble trên đầu, thanh hội thoại compact ở đáy, thời tiết ambience, nhạc nền + SFX, ném đồ cosmetic. Vote bằng cách tap nhân vật trong scene. Toàn bộ render bằng DOM + CSS animation — không thêm game engine, không asset ngoài trừ 3 file nhạc CC0.

Ngoài scope đợt này (v2b, spec riêng): voice chat WebRTC.

## Quyết định đã chốt

- **Render:** DOM + CSS/inline-SVG. Không PixiJS/Phaser. Không asset hình ngoài (tự vẽ CSS/SVG).
- **Bubble = chat**, không phải từ khóa bí mật. Từ bí mật vẫn chỉ ở WordCard của mỗi người.
- **Thời tiết:** server-authoritative, random mỗi ván, host override được.
- **Voice:** đẩy sang v2b (STUN-only đã chốt trước cho v2b).
- **Ném đồ:** cosmetic thuần, mọi người kể cả spectator, cooldown 3s server-side, từ phase `reveal` trở đi (không có ở lobby).
- **Lobby screen giữ nguyên v1.** Scene chỉ tồn tại trong Game screen.

## 1. Scene văn phòng & nhân vật

**Components mới:** `OfficeScene.tsx` (sân khấu + seats + layers), `Character.tsx` (1 nhân vật). `PlayerStrip` bị loại bỏ — mọi badge chuyển vào nhân vật.

- Phòng vẽ thuần CSS/inline-SVG: tường + sàn gradient, cửa sổ (đổi cảnh theo thời tiết), đồng hồ, cây, bảng trắng ghi "Round N". 2 dãy bàn.
- `SEATS: {x: number; y: number}[10]` — tọa độ % cố định, 2 hàng 5+5, hàng sau scale ~85% (phối cảnh giả). Player gán seat theo `joinOrder`, ổn định suốt game.
- Nhân vật: đầu = emoji AVATARS (to), thân = khối bo màu theo `avatarIdx`, tên dưới chân. Idle animation nhấp nhô CSS 3s, `animation-delay` lệch theo seat index.
- Trạng thái: chết = xám + 👻 thay đầu, vẫn ngồi ghế; disconnected = mờ 40% + 📡; đã vote (voting) = ✓ trên đầu; host = 👑 cạnh tên.
- Z-index theo y (hàng sau thấp hơn). Scene tỉ lệ ~4:3, full-width khung 480px.
- `Character` bọc `React.memo`.

Layout Game screen:

```
┌──────────────────────────┐
│ WordCard (nhỏ) │ ⏱ │ 🎵🔔 │
├──────────────────────────┤
│      OFFICE SCENE        │  ← characters + WeatherLayer + ThrowLayer + bubbles
├──────────────────────────┤
│ DialogueBar              │
└──────────────────────────┘
```

Modal reveal/result/mrwhite_guess giữ nguyên v1, đè lên scene. Riêng game_over KHÔNG dùng modal che kín: banner phe thắng + bảng reveal thu gọn hiển thị phía trên, scene vẫn thấy và tap được để ném đồ ăn mừng/trút giận.

## 2. Chat bubble + Thanh hội thoại

- `chat:message` → bubble trên đầu nhân vật người gửi, TTL **4s** (message mới cùng người thay thế ngay). Tối đa 2 dòng ~60 ký tự, cắt "…". Logic TTL trong `Character.tsx`.
- Typing indicator: bubble "💬…" nhấp nháy trên đầu người đang gõ (bỏ dòng text "đang gõ" cũ).
- System message: toast nhỏ giữa scene, không bubble.
- `DialogueBar.tsx` thay `Chat.tsx`:
  - Thu gọn (mặc định): input + 3 dòng gần nhất mờ dần, cao ~120px.
  - Mở rộng: tap handle ▲ → trượt phủ ~70% màn, full history (cap 200), tap ▼/vuốt xuống thu lại.
  - Spectator: input khóa "Spectator 👻". Host: nút "Vote ngay ⏩" cạnh input trong discussion.
  - Luật chat giữ v1: chỉ gửi được trong discussion; phase khác bar read-only.
- Không đổi protocol chat server.

## 3. Thời tiết + Nhạc/SFX

**Thời tiết:**

- `WeatherTheme = 'sunny' | 'rain' | 'snow' | 'night' | 'fog'`.
- `RoomSettings.weather: 'random' | WeatherTheme` (default `'random'`). Lobby thêm 1 setting row chọn (host-only).
- `start()` chốt: random nếu 'random', ghi `Room.weather`, đưa vào snapshot (`ClientRoomState.weather?: WeatherTheme`). Giữ nguyên khi playAgain reset về lobby (chốt lại mỗi start).
- `WeatherLayer.tsx`: CSS particles ≤60 nodes — mưa = thanh nghiêng rơi; tuyết = chấm lắc lư; sương = gradient trôi; đêm = overlay tối + đèn bàn vàng; nắng = vệt nắng qua cửa sổ. Tôn trọng `prefers-reduced-motion` (tắt particles + idle).

**Nhạc (file) + SFX (synth):**

- 4 file CC0 bundle `client/src/assets/` (~2MB tổng): `lofi.mp3` loop (reveal + discussion), `tense.mp3` loop (voting + mrwhite_guess), `sting-win.mp3` / `sting-lose.mp3` phát 1 lần ở game_over — win khi phe của NGƯỜI XEM thắng, lose khi thua (mỗi client tự chọn theo `you`).
- `music.ts`: HTMLAudioElement loop, crossfade thô (dừng/phát), chỉ start sau user gesture đầu tiên (autoplay policy).
- SFX mở rộng `sound.ts` (WebAudio synth, không file): tick (sẵn), whoosh + splat/thud (ném), pop (chat message), chime (cast vote), drum ngắn (reveal role).
- Mute tách 2 toggle 🎵/🔔, localStorage riêng (`undercover-muted-music`, `undercover-muted-sfx`). Nút 🔊 cũ thay bằng 2 nút.

## 4. Ném đồ

**Protocol:**

```ts
// Client → Server
'throw:item' { targetId: string, item: 'rock' | 'brick' | 'tomato' | 'egg' }
// Validate: sender trong phòng (alive hoặc spectator), target là người khác đang trong phòng
// (chết vẫn ném được), phase ≠ lobby, cooldown 3s/sender (throttle helper sẵn có, ack lỗi khi spam).

// Server → Client (broadcast tất cả, kể cả sender; ephemeral, không vào snapshot)
'throw:event' { fromId: string, targetId: string, item: string }
```

**Render (`ThrowLayer.tsx`):** event → emoji bay đường cong từ seat người ném tới seat target (CSS keyframe + CSS vars), ~600ms. Chạm đích: 🍅🥚 để vệt splat 2s trên nhân vật; 🪨🧱 rung lắc nhân vật 300ms + 💫. SFX whoosh → splat/thud. Nhiều event chồng nhau OK — mỗi event 1 node tự hủy.

**UI:** ngoài voting — tap nhân vật khác → popover 4 emoji → ném. Trong voting — tap = vote; long-press = popover ném. Cooldown: popover mờ + đếm ngược.

## 5. Voting trong scene

- Game_over: scene interactive (ném đồ); banner + reveal panel chiếm phần trên màn hình, nút Chơi lại của host dưới cùng.
- Tap nhân vật sống khác (phase voting) → viền đỏ + nút confirm nổi dưới scene ("Vote An ✓") + nút "Bỏ qua vote (Skip)" cạnh đó. Đổi vote tới hết giờ như v1. `VotePanel.tsx` bị loại bỏ.
- Spectator trong voting: tap không làm gì (chỉ long-press ném).

## Server changes (tổng)

1. `shared/types.ts`: `WeatherTheme`, `RoomSettings.weather`, `ClientRoomState.weather?`, throw item union.
2. `rules.ts`/`room.ts`: clamp/validate weather setting; chốt weather trong `start()`; đưa vào snapshot.
3. `index.ts`: handler `throw:item` (validate + cooldown 3s + broadcast `throw:event`).

Còn lại toàn client. Không migration, tương thích ngược (client cũ bỏ qua field/event mới).

## Error handling

- `throw:item` sai phase/target/cooldown → ack `{error}` (toast). Weather setting sai giá trị → clamp về 'random'.
- Nhạc load fail → im lặng, không chặn game. `prefers-reduced-motion` → tắt weather particles + idle animation, giữ bubble.

## Testing

- **Server (vitest):** weather chốt lúc start + nằm trong snapshot + host set cụ thể; throw validate (lobby bị chặn, self-throw bị chặn, cooldown 3s, spectator ném được); integration: throw:event broadcast tới mọi client.
- **Client:** strict build; manual checklist 2 browser: scene render 4-10 người, bubble TTL + typing bubble, DialogueBar thu/mở, 5 theme (host đổi setting), ném → bay + rung + splat 2 phía, vote-tap + confirm + skip, long-press ném trong voting, mute 2 kênh, reduced-motion.

## Ngoài scope v2a

Voice chat (v2b), đổi chỗ ngồi, tùy biến nhân vật/skin, ném có ảnh hưởng gameplay, weather API thật, lobby scene.

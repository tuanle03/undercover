# Undercover v2c — Turn-Based Describe & Bad-Team Cap Design Spec

Ngày: 2026-08-14. Trạng thái: đã duyệt qua 4 phần brainstorming. Nền tảng: v1 + v2a + v2b đã merge (`2026-08-14-undercover-webgame-design.md`, `2026-08-14-office-scene-v2a-design.md`, `2026-08-14-voice-chat-v2b-design.md`).

## Tổng quan

Hai thay đổi gameplay:

1. **Nới cap phe ác** — 6 người chơi được phép tối đa 3 phe ác (công thức cũ chỉ cho 2).
2. **Phase `describing` mới** — trước khi thảo luận, mọi người lần lượt gõ **một câu mô tả từ của mình** theo thứ tự do server chỉ định. Chat và mic bị khóa trong suốt phase này; chỉ khi tất cả đã mô tả xong mới sang `discussion` và mở mic.

Mục tiêu: bỏ cảnh mọi người nói chen nhau ngay đầu round, và làm phần mô tả thành thông tin đọc lại được khi vote.

## Quyết định đã chốt

- **Mô tả bằng text** (1 câu), không phải bằng mic. Câu mô tả dán cạnh nhân vật suốt round, không tan như bubble chat.
- **Thứ tự lượt: random mỗi round**, chỉ gồm người còn sống.
- **Mic khóa toàn bộ** trong `reveal` và `describing`; mở lại ở `discussion` (người chơi tự bấm bật, không tự động).
- **Hết giờ lượt → bỏ lượt**, đánh dấu "(không mô tả)". Timer mỗi lượt, mặc định 30s.
- **Giữ nguyên luật thắng của v1** — không thêm luật parity.
- Chat text bị **khóa** trong `describing` (chỉ ô nhập mô tả của người tới lượt mở).

## 1. Cap phe ác

Công thức cũ (`validateStart`) từ chối khi `2 * bad >= playerCount`, nên 6 người chỉ được 2 ác. Công thức mới:

```
bad = undercovers + mrWhites
hợp lệ khi:  bad >= 1
             bad <= floor(playerCount / 2)
             playerCount - bad >= 1        (luôn còn ít nhất 1 dân)
```

Bảng kết quả: 4 người → tối đa 2; 5 → 2; 6 → **3**; 7 → 3; 8 → 4; 9 → 4; 10 → 5. Giới hạn từng loại trong `SETTINGS_LIMITS` giữ nguyên (undercovers 1–3, mrWhites 0–2), nên 3 ác = 3 UC hoặc 2 UC + 1 MrW.

Thông báo lỗi khi vượt cap đổi theo công thức mới, ví dụ: `"6 người: tối đa 3 phe xấu — giảm Undercover/Mr. White"`.

**Luật thắng KHÔNG đổi** (v1): dân thắng khi mọi Undercover + Mr. White đã chết; phe ác thắng khi số người sống ≤ 2 mà còn ít nhất 1 phe ác; Mr. White đoán đúng từ dân thì thắng riêng.

Hệ quả đã biết và chấp nhận: với 6 người / 3 ác, hai phe bằng nhau ngay từ đầu (lợi thế lớn cho phe ác), và nếu dân bị loại hết sớm thì những người ác còn lại vẫn chơi tiếp — họ không biết nhau — cho tới khi còn ≤ 2 người sống. Ván vẫn luôn kết thúc.

## 2. Phase `describing`

**FSM:**

```
lobby → reveal → describing → discussion → voting → result → ...
                                                        ↓
                                          (round mới) → describing
```

Mọi round đều có `describing`, thứ tự xáo lại mỗi lần. Người đã bị loại không có lượt.

Giữ nguyên luật v1 về `reveal`: chỉ round 1 mới có màn lật thẻ xem từ. Round 1 đi `reveal → describing → discussion`; các round sau đi thẳng `describing → discussion`.

**State thêm vào `Room`:**

```ts
turnOrder: string[]                    // xáo mỗi lần vào describing, chỉ người còn sống
turnIndex: number
descriptions: Record<string, string>   // reset đầu mỗi round; '' = bỏ lượt
```

**Timer:** mỗi lượt một timer riêng `settings.describeSecs` (mặc định 30, giới hạn 10–120). Hết giờ → lưu `''`, sang lượt kế. Người cuối xong → `discussion`.

**Protocol — 1 event mới:**

```ts
// Client → Server
'describe:submit' { text: string }     // ack {ok} / {ok:false, error}
```

Server validate: phase phải là `describing`; người gửi phải đúng là `turnOrder[turnIndex]`; còn sống; `text` sau trim dài 1–120 ký tự; chưa submit trong round này. Sai → ack lỗi tiếng Việt, state không đổi.

Không có event riêng cho lượt: `turnOrder`, `turnIndex`, `descriptions` và `phaseEndsAt` nằm trong snapshot, client tự suy ra ai đang tới lượt.

**Mic:** khi vào `describing`, server đặt `micOn = false` cho tất cả và **từ chối** `voice:mic {on:true}` khi phase là `reveal` hoặc `describing` (thông báo "Chờ tới phần thảo luận"). Sang `discussion` mới cho bật lại.

**Edge cases:**

- Người tới lượt bị forfeit (rời phòng / mất mạng quá hạn) → bỏ lượt ngay (`descriptions[họ] = ''`), sang lượt kế; nếu là người cuối → vào `discussion` luôn.
- Reconnect giữa lượt của mình: snapshot cho biết vẫn tới lượt và `phaseEndsAt` còn nguyên; gõ tiếp bình thường.
- Host "Vote ngay ⏩" không dùng được trong `describing` (chỉ có ở `discussion`, như v1).
- Toàn bộ người sống rời giữa `describing` → `checkWin` hiện có xử lý, không cần thêm gì.

## 3. UI

**Trong scene khi `describing`:**

- Người đang tới lượt: nhân vật nảy lên + viền vàng + ✍️ trên đầu; người khác mờ 60%.
- Dãy thứ tự lượt: hàng avatar nhỏ ngay dưới bảng "Round N" — đã xong ✓, đang tới lượt được khoanh, chưa tới lượt xám.
- **Thẻ mô tả** dán cạnh nhân vật khi họ gửi xong; tồn tại suốt round (đọc lại được lúc thảo luận và lúc vote), khác hẳn bubble chat 4s. Bỏ lượt → thẻ "…" mờ.
- Countdown lượt dùng lại component `Countdown` (`phaseEndsAt`), 5s cuối đỏ + tick như hiện tại.

**DialogueBar khi `describing`:**

- Tới lượt bạn: placeholder "Mô tả từ của bạn (1 câu)…", viền vàng, Enter hoặc ➤ để gửi; gửi xong ô khóa.
- Chưa tới lượt: ô khóa, "Đang chờ <tên> mô tả…".
- Spectator: "Spectator 👻 — chỉ xem" như cũ.

**Nút mic** ở `reveal`/`describing`: disabled, tooltip "Chờ tới phần thảo luận".

**Phase toast:** thêm nhãn `describing` → "MÔ TẢ TỪ ✍️".

**Lobby:** thêm SettingRow "✍️ Mô tả" cho `describeSecs` (step 10s); dòng validate cap phe ác đổi theo công thức mới.

## 4. Error handling

- `describe:submit` sai phase / sai lượt / trùng / đã chết / text rỗng hoặc > 120 ký tự → ack lỗi tiếng Việt, toast, state không đổi.
- `voice:mic {on:true}` trong `reveal`/`describing` → ack lỗi, `micOn` giữ `false`.
- `describeSecs` sai kiểu/ngoài khoảng → `clampSettings` đưa về khoảng hợp lệ (mặc định 30).
- Forfeit người đang tới lượt → bỏ lượt ngay, không chờ hết giờ.

## 5. Server changes

1. `shared/types.ts`: thêm `'describing'` vào `Phase`; `RoomSettings.describeSecs`; `SETTINGS_LIMITS.describeSecs = [10, 120]`; `DEFAULT_SETTINGS.describeSecs = 30`; `ClientRoomState.turnOrder?: string[]`, `turnIndex?: number`, `descriptions?: Record<string, string>`.
2. `server/src/rules.ts`: `validateStart` dùng công thức cap mới; thêm hàm thuần `shuffleOrder(ids, rand?)` (Fisher-Yates, nhận `rand` để test deterministic).
3. `server/src/room.ts`: state `turnOrder`/`turnIndex`/`descriptions`; `enterDescribing()` (xáo thứ tự, reset descriptions, ép `micOn=false` cho tất cả, đặt timer lượt đầu); `submitDescription(id, text)`; `nextTurn()`; `reveal` → `describing` thay vì `discussion`; `enterDiscussionNextRound()` đi qua `describing`; forfeit người đang tới lượt → `nextTurn()`; `setMic` từ chối khi phase là `reveal`/`describing`; đưa 3 field mới vào `snapshotFor`.
4. `server/src/index.ts`: handler `describe:submit` (guard + throttle 250ms như các event khác).

## 6. Testing

- **Server (vitest):** bảng cap mới cho 4→10 người (chặn `bad = 0`, chặn vượt cap, cho phép 3 ác với 6 người); `turnOrder` chỉ gồm người sống và được xáo lại mỗi round; `submitDescription` đúng lượt / sai lượt / sai phase / trùng / quá 120 ký tự / người chết; hết giờ lượt lưu `''` và sang lượt kế; người cuối xong → `discussion`; forfeit người đang tới lượt bỏ lượt ngay; `micOn` bị ép `false` khi vào `describing`; `voice:mic{on:true}` bị từ chối ở `reveal` và `describing` nhưng được ở `discussion`; `descriptions` reset mỗi round; snapshot chứa 3 field mới.
- **Client:** build strict; kiểm tra thủ công 1 tab UI + 3 bot (bot tự submit khi tới lượt): thẻ mô tả dán đúng người và sống qua sang `discussion`/`voting`, dãy thứ tự cập nhật, ô nhập chỉ mở đúng lượt, nút mic disabled cho tới `discussion`.

## 7. Ngoài scope v2c

Mô tả bằng giọng nói theo lượt; giới hạn mô tả đúng 1 từ; cấm trùng từ người trước; chấm điểm mô tả; xem lại mô tả của các round trước (chỉ giữ round hiện tại); luật parity cho phe ác.

# Undercover v2b — Voice Chat Design Spec

Ngày: 2026-08-14. Trạng thái: đã duyệt qua 4 phần brainstorming. Nền tảng: v1 + v2a đã merge (`2026-08-14-undercover-webgame-design.md`, `2026-08-14-office-scene-v2a-design.md`).

## Tổng quan

Thêm **voice chat P2P** vào phòng chơi: mesh WebRTC giữa mọi người trong phòng, signaling đi qua kết nối socket.io sẵn có, STUN-only (không hạ tầng mới, không chi phí). Mic mặc định TẮT, người chơi tự bật. Người đang nói hiện quầng sáng quanh nhân vật trong office scene. Voice không bao giờ được làm game kẹt: mọi lỗi đều degrade về chơi bằng text như v2a.

## Quyết định đã chốt

- **Kiến trúc:** mesh P2P thuần (mỗi cặp 1 `RTCPeerConnection`), STUN-only. Không SFU, không TURN mặc định.
- **Spectator:** người đã bị loại **không phát được tiếng**, vẫn **nghe được tất cả** — khớp luật chat text của v1/v2a.
- **Phase:** voice hoạt động ở **mọi phase, kể cả lobby**. (Chat text vẫn giữ luật cũ: chỉ gửi trong `discussion`.)
- **Mic:** open mic + nút bật/tắt, **mặc định TẮT**; quyền mic chỉ xin khi người chơi bấm bật lần đầu.
- **Không có:** push-to-talk, ghost voice riêng cho người chết, thu âm, volume từng người.

## 1. Signaling & luật kết nối

**Chống glare:** so sánh chuỗi `playerId`; **id nhỏ hơn là bên gọi (offerer)**, id lớn hơn chỉ chờ. Deterministic, không cần perfect-negotiation.

**Ai nối với ai:** mọi cặp người trong phòng đang `connected`, kể cả spectator (họ cần nghe). Mesh dựng ngay khi vào phòng (từ lobby) và sống tới khi rời.

**Nguồn danh sách peer:** `players` trong snapshot (đã lọc `connected`). Không có event danh sách riêng — một nguồn sự thật.

**Protocol — 2 event mới:**

```ts
// Client → Server
'voice:signal' { to: string, kind: 'offer' | 'answer' | 'ice', data: unknown }
'voice:mic'    { on: boolean }

// Server → Client
'voice:signal' { from: string, kind: 'offer' | 'answer' | 'ice', data: unknown }
```

Server **relay thuần**, không đọc `data`. Validate: người gửi và người nhận cùng phòng, khác nhau, người nhận đang `connected`. Sai → drop im lặng (không ack lỗi; tránh spam toast khi peer vừa rời).

Rate limit là **trần chống lạm dụng, không phải shaping**: đếm theo cửa sổ 1 giây, tối đa **200 signal/giây/socket**, vượt thì drop phần thừa. Ngưỡng đặt cao có chủ đích — ICE candidate đến theo cụm và **drop một candidate có thể làm hỏng kết nối**, nên không dùng min-interval throttle kiểu `throttled(key, ms)` cho event này.

Trạng thái mic nằm trong snapshot: `PublicPlayer.micOn: boolean`.

**Server enforce (không tin client):**

- `voice:mic {on:true}` từ người `alive === false` → từ chối, `micOn` giữ `false`.
- Người bị loại (`resolveResult`, `forfeit`) → server tự đặt `micOn = false` và broadcast.
- `playAgain` reset `micOn` về `false` cho tất cả.

**Giới hạn cưỡng chế:** audio đi P2P nên server không chặn được luồng thật. Luật spectator được thực thi ở 2 lớp client:

1. Người chết tự gọi `disableMic()` ngay khi snapshot báo `alive:false` (dừng và gỡ track khỏi mọi peer connection).
2. Bên nhận đặt `audioEl.muted = true` cho mọi peer có `alive === false` trong snapshot, và bỏ mute khi họ sống lại (ván mới) — nghĩa là kể cả peer cố tình phát tiếp thì các client bình thường vẫn không nghe.

Người sửa code client lách được — chấp nhận với party game bạn bè.

## 2. Client voice module

**`client/src/voice.ts`** — class `VoiceMesh`, thuần TS, không dính React:

```ts
type PeerState = 'connecting' | 'live' | 'failed'

type VoiceEvents = {
  onPeerState: (peerId: string, state: PeerState) => void
  onSpeaking: (peerId: string, speaking: boolean) => void // gồm cả chính mình
}

class VoiceMesh {
  constructor(socket: Socket, selfId: string, events: VoiceEvents)
  setPeers(ids: string[]): void
  enableMic(): Promise<void>
  disableMic(): void
  destroy(): void
}
```

Hai hàm thuần tách riêng để test được:

```ts
export const shouldOffer = (selfId: string, peerId: string): boolean => selfId < peerId
export const diffPeers = (prev: string[], next: string[]): { add: string[]; remove: string[] }
```

**Vòng đời:**

- `setPeers(ids)` diff: id mới → tạo `RTCPeerConnection` (chỉ bên `shouldOffer` tạo offer); id biến mất → `pc.close()`, gỡ audio element.
- Mic bật muộn: `enableMic()` xin `getUserMedia({audio: {echoCancellation: true, noiseSuppression: true, autoGainControl: true}})`, add track vào mọi pc → renegotiate qua `onnegotiationneeded`, vẫn theo luật `shouldOffer`.
- Audio ra: mỗi peer một `HTMLAudioElement` (autoplay) tạo bằng JS, gắn vào một div ẩn ngoài cây React — tránh remount làm đứt tiếng.
- `iceconnectionstate === 'failed'` → `pc.restartIce()` một lần; vẫn hỏng → `onPeerState(peerId, 'failed')`.
- Socket reconnect: `RTCPeerConnection` sống độc lập, chớp mạng ngắn không đứt tiếng. Snapshot mới tới → `setPeers` diff như thường.

**Phát hiện đang nói:** một `AudioContext` dùng chung; mỗi luồng (của mình + từng peer) một `AnalyserNode`, đọc RMS mỗi 100ms. Hysteresis: bật khi RMS > 0.02, tắt sau 400ms dưới ngưỡng. Không thêm thư viện.

**`client/src/voice-context.tsx`** — `VoiceProvider` mỏng giữ instance `VoiceMesh`, expose:

```ts
{ micOn: boolean; toggleMic: () => void; speaking: Set<string>; peerState: Record<string, PeerState>; supported: boolean }
```

Đặt trong `App`, bọc ngoài `Router`, để mesh sống qua chuyển màn lobby ↔ game.

## 3. UI

- **Nút mic** trong header Game (cạnh 🎵/🔔) và trong Lobby (cạnh nút Sẵn sàng). Tắt: 🎙️ xám. Bật: 🎙️ viền xanh + vòng sáng nhấp theo âm lượng của chính mình. Spectator: disabled, tooltip "Bạn đã bị loại — chỉ nghe".
- **Đang nói:** quầng sáng xanh pulse quanh `.char-head` + 🔊 nhỏ ở góc nhân vật. Độc lập với bubble chat (hai thứ cùng lúc vẫn đọc được). `prefers-reduced-motion` → viền tĩnh, không pulse.
- **Trạng thái peer:** chỉ hiện khi có vấn đề — `connecting` quá 5s hoặc `failed` → 🔇 xám nhỏ cạnh tên, tooltip "Không kết nối được voice". Mesh khỏe thì không badge gì.
- **Lobby:** hàng avatar hiện chấm 🎙️ cho ai đang bật mic.
- **Tự tắt khi bị loại:** snapshot `alive:false` → `disableMic()` ngay + toast "Bạn đã bị loại — mic đã tắt".

## 4. Error handling

- Mic bị từ chối / không có thiết bị / thiết bị bận → toast đỏ qua `ConnectionBanner` sẵn có, nút về tắt, game chạy tiếp.
- Peer `failed` sau 1 lần `restartIce()` → chỉ peer đó bị đánh dấu; peer khác không ảnh hưởng.
- Trình duyệt không có `RTCPeerConnection` → `supported: false`, ẩn nút mic, game như v2a.
- Signal tới người vừa rời → server drop im lặng.
- Autoplay policy: `audio.play()` chỉ chạy sau tương tác đầu; dùng lại pattern `primeAudio` của v2a, `play()` reject thì thử lại ở lần chạm kế tiếp.

## 5. Server changes

1. `shared/types.ts`: `PublicPlayer.micOn: boolean`.
2. `server/src/room.ts`: field `micOn` trên `ServerPlayer` (default `false`); `setMic(id, on): string | null` (từ chối nếu người chơi đã chết); đặt `micOn = false` khi loại người (`resolveResult`, `forfeit`) và trong `playAgain`; đưa vào `snapshotFor`.
3. `server/src/index.ts`: handler `voice:signal` (relay + validate + trần 200/s theo cửa sổ 1 giây) và `voice:mic` (gọi `room.setMic`).

Không đổi luật game, không đổi bất kỳ invariant riêng tư nào của v1: snapshot vẫn không lộ role/word/vote target.

## 6. Testing

- **Server (vitest):** relay tới đúng người cùng phòng; drop khi người nhận không tồn tại / khác phòng / tự gửi mình; `voice:mic{on:true}` từ người chết bị từ chối và `micOn` vẫn `false` trong snapshot; bị loại giữa game → `micOn` tự về `false`; `playAgain` reset `micOn`; trần 200/s chặn được flood nhưng cho qua một cụm ICE bình thường (ví dụ 30 signal liên tiếp).
- **Client:** unit test hai hàm thuần `shouldOffer` và `diffPeers`. Không mock WebRTC.
- **Manual (controller):** 2 browser thật — nghe hai chiều, chỉ báo đang nói khớp người nói, bật/tắt mic giữa ván, bị loại → mic tự tắt, một bên reload → tiếng nối lại.

## 7. Giới hạn đã biết

- STUN-only: khoảng 10–15% mạng khó (thường 4G carrier-grade NAT) không nối được. Nâng cấp bằng TURN qua biến môi trường `VITE_TURN_URL` / `VITE_TURN_USER` / `VITE_TURN_PASS`; không đặt thì chỉ dùng STUN (`stun:stun.l.google.com:19302`).
- Mesh ≤10 người (9 kết nối/client). Trên 10 cần SFU — ngoài scope.
- Luật spectator cưỡng chế phía client; client sửa code lách được.
- Không thu âm, không log audio, không volume riêng từng người.

## Ngoài scope v2b

Push-to-talk, ghost voice cho người chết, SFU, TURN tự host, volume/mute từng người, proximity audio, ghi âm ván đấu.

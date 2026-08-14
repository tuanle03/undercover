# Voice Chat v2b Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** P2P voice chat in every room — WebRTC mesh, signalling over the existing socket.io connection, mic off by default, speaking players glow in the office scene.

**Architecture:** The server only relays opaque signalling payloads and owns one new authoritative flag (`micOn`, forced false for eliminated players). All WebRTC lives client-side in a framework-free `VoiceMesh` class driven by the snapshot's player list; a thin React provider exposes its state to the UI.

**Tech Stack:** Existing stack (Node + TS + Socket.io, Vite + React). Browser-native WebRTC + WebAudio. No new npm dependencies.

**Spec:** `docs/superpowers/specs/2026-08-14-voice-chat-v2b-design.md` — read it first. v1 game rules and v2a scene behaviour remain in force (`2026-08-14-undercover-webgame-design.md`, `2026-08-14-office-scene-v2a-design.md`).

## Global Constraints

- Branch: `feature/voice-chat-v2b` off `main`. Repo root `/Users/tuanle/projects/undercover`; all commands run from there.
- No new npm dependencies. Browser-native `RTCPeerConnection`, `getUserMedia`, `AudioContext` only.
- Mesh peers = every player in the snapshot with `connected === true`, including spectators (they must hear). Mesh exists in **every phase including lobby**.
- Glare rule: **the smaller `playerId` string is the offerer** (`selfId < peerId`).
- Mic defaults to OFF; `getUserMedia` is only called when the player presses the mic button.
- Spectator rule, enforced on both sides: a player whose snapshot says `alive === false` calls `disableMic()` immediately, AND every receiver sets `audioEl.muted = true` for peers that are `alive === false` (unmuted again when they are alive in a new game).
- Server authority: `voice:mic {on:true}` from a dead player is rejected; elimination (`resolveResult`, `forfeit`) and `playAgain` force `micOn = false`.
- `voice:signal` relay validates same-room + different player + recipient connected; invalid → drop silently (no ack error). Rate limit is an **abuse ceiling, not shaping**: 1-second window, max **200 signals/second/socket**; never a min-interval throttle (dropping one ICE candidate can break a connection).
- Voice never blocks the game: any failure degrades to text play. Strict TS build must stay green; Vietnamese UI copy; code/comments/commits in English.
- ICE servers: `stun:stun.l.google.com:19302` by default, plus optional TURN from `VITE_TURN_URL` / `VITE_TURN_USER` / `VITE_TURN_PASS`.

---

### Task 1: Server — `micOn` state and authority

**Files:**
- Modify: `shared/types.ts`, `server/src/room.ts`
- Test: `server/test/voice-mic.test.ts`

**Interfaces:**
- Consumes: existing `Room` (v1/v2a), `ServerPlayer`, `snapshotFor`.
- Produces (later tasks depend on these exact names):
  - `PublicPlayer.micOn: boolean`
  - `ServerPlayer.micOn: boolean` (default `false`)
  - `Room.setMic(id: string, on: boolean): string | null` — returns a Vietnamese error string, or `null` on success

- [ ] **Step 1: Write the failing tests**

`server/test/voice-mic.test.ts`:

```ts
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { Room } from '../src/room'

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
}

beforeEach(() => {
  vi.useFakeTimers()
  setup()
})
afterEach(() => vi.useRealTimers())

const byRole = (role: string) => [...room.players.values()].filter((p) => p.role === role)

describe('mic state', () => {
  it('defaults to off and appears in snapshots', () => {
    const snap = room.snapshotFor(ids[0])
    expect(snap.players.every((p) => p.micOn === false)).toBe(true)
  })

  it('a living player can turn the mic on and off', () => {
    expect(room.setMic(ids[0], true)).toBeNull()
    expect(room.snapshotFor(ids[1]).players.find((p) => p.id === ids[0])!.micOn).toBe(true)
    expect(room.setMic(ids[0], false)).toBeNull()
    expect(room.snapshotFor(ids[1]).players.find((p) => p.id === ids[0])!.micOn).toBe(false)
  })

  it('rejects an unknown player', () => {
    expect(room.setMic('nope', true)).toBeTruthy()
  })

  it('rejects mic-on from an eliminated player and keeps micOn false', () => {
    room.updateSettings(ids[0], { mrWhites: 0 })
    room.start(ids[0])
    const victim = room.players.get(ids[1])!
    room.forfeit(victim.id)
    expect(victim.alive).toBe(false)
    expect(room.setMic(victim.id, true)).toBeTruthy()
    expect(room.snapshotFor(ids[0]).players.find((p) => p.id === victim.id)!.micOn).toBe(false)
  })

  it('forces the mic off when a player is eliminated mid-game', () => {
    room.updateSettings(ids[0], { mrWhites: 0 })
    room.start(ids[0])
    const victim = room.players.get(ids[1])!
    expect(room.setMic(victim.id, true)).toBeNull()
    room.forfeit(victim.id)
    expect(victim.micOn).toBe(false)
  })

  it('forces the mic off for the player voted out', () => {
    room.updateSettings(ids[0], { mrWhites: 0 })
    room.start(ids[0])
    vi.advanceTimersByTime(room.settings.revealSecs * 1000)
    const target = byRole('undercover')[0]
    expect(room.setMic(target.id, true)).toBeNull()
    room.forceVoting(ids[0])
    for (const p of [...room.players.values()].filter((p) => p.alive)) {
      room.castVote(p.id, p.id === target.id ? 'skip' : target.id)
    }
    vi.advanceTimersByTime(room.settings.resultSecs * 1000)
    expect(target.alive).toBe(false)
    expect(target.micOn).toBe(false)
  })

  it('playAgain resets every mic to off', () => {
    room.updateSettings(ids[0], { mrWhites: 0 })
    room.start(ids[0])
    room.setMic(ids[0], true)
    const alive = [...room.players.values()].filter((p) => p.alive)
    for (const p of alive.slice(0, alive.length - 2)) room.forfeit(p.id)
    if (room.phase === 'game_over') {
      room.playAgain(ids[0])
      expect([...room.players.values()].every((p) => p.micOn === false)).toBe(true)
    }
  })
})
```

- [ ] **Step 2: Run tests, verify FAIL**

Run: `npm test`
Expected: FAIL — `room.setMic is not a function`, `micOn` missing from snapshots.

- [ ] **Step 3: Implement**

`shared/types.ts` — add `micOn: boolean` to `PublicPlayer` (after `hasVoted`).

`server/src/room.ts`:
- add `micOn: boolean` to the `ServerPlayer` type, and `micOn: false,` to the object literal built in `addPlayer`.
- add the method (place it next to `setReady`):

```ts
  setMic(id: string, on: boolean): string | null {
    const p = this.players.get(id)
    if (!p) return 'Không ở trong phòng'
    if (on && !p.alive) return 'Bạn đã bị loại — chỉ nghe'
    p.micOn = !!on
    this.broadcastState()
    return null
  }
```

- in `forfeit(id)`, right after `p.alive = false`, add `p.micOn = false`.
- in `resolveResult()`, right after the `p.alive = false` that eliminates the voted-out player, add `p.micOn = false`.
- in `playAgain(byId)`, inside the loop that resets each player, add `player.micOn = false`.
- in `snapshotFor`, add `micOn: p.micOn,` to the mapped player object (after `hasVoted`).

- [ ] **Step 4: Run tests, verify PASS**

Run: `npm test`
Expected: all suites pass (59 existing + 7 new).

- [ ] **Step 5: Commit**

```bash
git add shared/types.ts server/src/room.ts server/test/voice-mic.test.ts
git commit -m "feat: server-authoritative mic state with spectator rule"
```

---

### Task 2: Server — signalling relay

**Files:**
- Modify: `server/src/index.ts`
- Test: `server/test/voice-signal.test.ts`

**Interfaces:**
- Consumes: `Room.setMic` (Task 1); existing `guard`, `send`, `socketIds` in `server/src/index.ts`.
- Produces:
  - client→server `'voice:signal' { to: string, kind: 'offer'|'answer'|'ice', data: unknown }` — relayed as server→client `'voice:signal' { from, kind, data }`; no ack on the relay path
  - client→server `'voice:mic' { on: boolean }` — acked `{ok}` / `{ok:false,error}`
  - constant `VOICE_SIGNAL_MAX_PER_SEC = 200`

- [ ] **Step 1: Write the failing test**

`server/test/voice-signal.test.ts`:

```ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { io as connect, type Socket } from 'socket.io-client'
import type { AddressInfo } from 'node:net'
import { createApp } from '../src/index'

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

describe('voice signalling', () => {
  it('relays to the named peer only, and mic state reaches snapshots', async () => {
    const a = client()
    const created = await emit<{ code: string; playerId: string }>(a, 'room:create', {
      nickname: 'A',
      avatarIdx: 0,
    })
    const b = client()
    const bJoin = await emit<{ playerId: string }>(b, 'room:join', {
      code: created.code,
      nickname: 'B',
      avatarIdx: 1,
    })
    const c = client()
    await emit(c, 'room:join', { code: created.code, nickname: 'C', avatarIdx: 2 })

    // B receives; C must not
    const bGot = new Promise<any>((r) => b.once('voice:signal', r))
    let cGot = false
    c.once('voice:signal', () => (cGot = true))
    a.emit('voice:signal', { to: bJoin.playerId, kind: 'offer', data: { sdp: 'x' } })
    const payload = await bGot
    expect(payload).toEqual({ from: created.playerId, kind: 'offer', data: { sdp: 'x' } })
    await new Promise((r) => setTimeout(r, 100))
    expect(cGot).toBe(false)

    // unknown recipient and self-send are dropped silently (no crash, nothing delivered)
    let aGot = false
    a.once('voice:signal', () => (aGot = true))
    a.emit('voice:signal', { to: 'nobody', kind: 'ice', data: {} })
    a.emit('voice:signal', { to: created.playerId, kind: 'ice', data: {} })
    await new Promise((r) => setTimeout(r, 100))
    expect(aGot).toBe(false)

    // mic state flows into the snapshot
    const micSeen = new Promise<any>((r) =>
      b.on('room:state', (st: any) => {
        if (st.players.find((p: any) => p.id === created.playerId)?.micOn) r(st)
      }),
    )
    const ack = await emit(a, 'voice:mic', { on: true })
    expect(ack.ok).toBe(true)
    await micSeen
  }, 20000)

  it('lets a normal ICE burst through and drops only beyond the ceiling', async () => {
    const a = client()
    const created = await emit<{ code: string; playerId: string }>(a, 'room:create', {
      nickname: 'A2',
      avatarIdx: 0,
    })
    const b = client()
    const bJoin = await emit<{ playerId: string }>(b, 'room:join', {
      code: created.code,
      nickname: 'B2',
      avatarIdx: 1,
    })

    let received = 0
    b.on('voice:signal', () => received++)
    for (let i = 0; i < 30; i++) {
      a.emit('voice:signal', { to: bJoin.playerId, kind: 'ice', data: { i } })
    }
    await new Promise((r) => setTimeout(r, 300))
    expect(received).toBe(30) // a normal burst is never shaped

    for (let i = 0; i < 400; i++) {
      a.emit('voice:signal', { to: bJoin.playerId, kind: 'ice', data: { i } })
    }
    await new Promise((r) => setTimeout(r, 300))
    expect(received).toBeLessThan(430) // the ceiling clamped the flood
    expect(received).toBeGreaterThanOrEqual(200) // but it is generous
  }, 20000)
})
```

- [ ] **Step 2: Run test, verify FAIL**

Run: `npm test`
Expected: FAIL — `voice:signal` never arrives; the `voice:mic` ack times out.

- [ ] **Step 3: Implement** — in `server/src/index.ts`

Add the constant near `ROOM_GC_MS`:

```ts
const VOICE_SIGNAL_MAX_PER_SEC = 200
```

Inside `io.on('connection', ...)`, next to the existing `lastEvent`/`throttled` helpers, add a windowed counter (a min-interval throttle must NOT be used here — dropping a single ICE candidate can break a connection):

```ts
    let signalWindowStart = 0
    let signalCount = 0
    const signalAllowed = (): boolean => {
      const now = Date.now()
      if (now - signalWindowStart >= 1000) {
        signalWindowStart = now
        signalCount = 0
      }
      return ++signalCount <= VOICE_SIGNAL_MAX_PER_SEC
    }
```

Add the handlers after the `throw:item` handler:

```ts
    socket.on('voice:signal', (payload: any) => {
      const { room, playerId } = ctx
      if (!room || !playerId) return
      if (!signalAllowed()) return
      const to = String(payload?.to ?? '')
      const kind = payload?.kind
      if (kind !== 'offer' && kind !== 'answer' && kind !== 'ice') return
      if (to === playerId) return
      const target = room.players.get(to)
      if (!target?.connected) return
      send(to, 'voice:signal', { from: playerId, kind, data: payload?.data })
    })

    socket.on('voice:mic', guard((room, id, p) => room.setMic(id, !!p.on)))
```

- [ ] **Step 4: Run tests, verify PASS**

Run: `npm test`
Expected: all suites pass.

- [ ] **Step 5: Commit**

```bash
git add server/src/index.ts server/test/voice-signal.test.ts
git commit -m "feat: voice signalling relay with abuse ceiling"
```

---

### Task 3: Client — pure mesh helpers

**Files:**
- Create: `client/src/voice-helpers.ts`
- Test: `client/test/voice-helpers.test.ts`
- Modify: `client/package.json` (add a `test` script), root `package.json` (run client tests too)

**Interfaces:**
- Produces (Task 4 imports these):
  - `shouldOffer(selfId: string, peerId: string): boolean`
  - `diffPeers(prev: string[], next: string[]): { add: string[]; remove: string[] }`
  - `ICE_SERVERS: RTCIceServer[]`

- [ ] **Step 1: Add a client test runner**

The client currently has no test script. In `client/package.json` add to `scripts`: `"test": "vitest run"`, and add `"vitest": "^2.1.0"` to `devDependencies`. In the ROOT `package.json`, change the `test` script to `"npm test -w server && npm test -w client"`. Run `npm install`.

- [ ] **Step 2: Write the failing test**

`client/test/voice-helpers.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { diffPeers, shouldOffer, ICE_SERVERS } from '../src/voice-helpers'

describe('shouldOffer', () => {
  it('is exactly one-sided for any pair', () => {
    expect(shouldOffer('aaa', 'bbb')).toBe(true)
    expect(shouldOffer('bbb', 'aaa')).toBe(false)
  })

  it('never offers to yourself', () => {
    expect(shouldOffer('same', 'same')).toBe(false)
  })
})

describe('diffPeers', () => {
  it('reports additions and removals', () => {
    expect(diffPeers(['a', 'b'], ['b', 'c'])).toEqual({ add: ['c'], remove: ['a'] })
  })

  it('is empty when nothing changed', () => {
    expect(diffPeers(['a', 'b'], ['a', 'b'])).toEqual({ add: [], remove: [] })
  })

  it('handles empty inputs both ways', () => {
    expect(diffPeers([], ['a'])).toEqual({ add: ['a'], remove: [] })
    expect(diffPeers(['a'], [])).toEqual({ add: [], remove: ['a'] })
  })
})

describe('ICE_SERVERS', () => {
  it('always includes the public STUN server', () => {
    expect(JSON.stringify(ICE_SERVERS)).toContain('stun:stun.l.google.com:19302')
  })
})
```

- [ ] **Step 3: Run test, verify FAIL**

Run: `npm test -w client`
Expected: FAIL — cannot resolve `../src/voice-helpers`.

- [ ] **Step 4: Implement `client/src/voice-helpers.ts`**

```ts
/** The smaller playerId always creates the offer, so both sides never call each other at once. */
export const shouldOffer = (selfId: string, peerId: string): boolean => selfId < peerId

export function diffPeers(prev: string[], next: string[]): { add: string[]; remove: string[] } {
  const before = new Set(prev)
  const after = new Set(next)
  return {
    add: next.filter((id) => !before.has(id)),
    remove: prev.filter((id) => !after.has(id)),
  }
}

const turnUrl = import.meta.env.VITE_TURN_URL as string | undefined

export const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  ...(turnUrl
    ? [
        {
          urls: turnUrl,
          username: import.meta.env.VITE_TURN_USER as string | undefined,
          credential: import.meta.env.VITE_TURN_PASS as string | undefined,
        },
      ]
    : []),
]
```

- [ ] **Step 5: Run tests, verify PASS**

Run: `npm test` (root — runs both workspaces) and `npm run build`.
Expected: server suites pass, 8 client tests pass, build clean.

- [ ] **Step 6: Commit**

```bash
git add client/src/voice-helpers.ts client/test/voice-helpers.test.ts client/package.json package.json package-lock.json
git commit -m "feat: pure voice mesh helpers with client test runner"
```

---

### Task 4: Client — `VoiceMesh`

**Files:**
- Create: `client/src/voice.ts`

**Interfaces:**
- Consumes: `shouldOffer`, `diffPeers`, `ICE_SERVERS` (Task 3); `Socket` from `socket.io-client`.
- Produces (Task 5 uses these):
  - `type PeerState = 'connecting' | 'live' | 'failed'`
  - `class VoiceMesh` with `constructor(socket, selfId, events)`, `setPeers(ids: string[]): void`, `setMuted(deadIds: string[]): void`, `enableMic(): Promise<void>`, `disableMic(): void`, `destroy(): void`, and the readonly property `micOn: boolean`
  - `type VoiceEvents = { onPeerState(peerId, state): void; onSpeaking(peerId, speaking): void }`

- [ ] **Step 1: Write `client/src/voice.ts`**

```ts
import type { Socket } from 'socket.io-client'
import { diffPeers, shouldOffer, ICE_SERVERS } from './voice-helpers'

export type PeerState = 'connecting' | 'live' | 'failed'

export type VoiceEvents = {
  onPeerState: (peerId: string, state: PeerState) => void
  onSpeaking: (peerId: string, speaking: boolean) => void
}

const SPEAK_ON = 0.02
const SPEAK_OFF_MS = 400
const POLL_MS = 100

type Peer = {
  pc: RTCPeerConnection
  audio: HTMLAudioElement
  analyser?: AnalyserNode
  speaking: boolean
  quietSince: number
  restarted: boolean
}

export class VoiceMesh {
  micOn = false
  private peers = new Map<string, Peer>()
  private peerIds: string[] = []
  private stream: MediaStream | null = null
  private ctx: AudioContext | null = null
  private selfAnalyser: AnalyserNode | null = null
  private selfSpeaking = false
  private selfQuietSince = 0
  private sink: HTMLDivElement
  private poll: number
  private buf = new Float32Array(1024)

  constructor(
    private socket: Socket,
    private selfId: string,
    private events: VoiceEvents,
  ) {
    this.sink = document.createElement('div')
    this.sink.style.display = 'none'
    document.body.appendChild(this.sink)
    socket.on('voice:signal', this.onSignal)
    this.poll = window.setInterval(this.measure, POLL_MS)
  }

  // ---- peers ----

  setPeers(ids: string[]): void {
    const next = ids.filter((id) => id !== this.selfId)
    const { add, remove } = diffPeers(this.peerIds, next)
    this.peerIds = next
    for (const id of add) this.open(id)
    for (const id of remove) this.close(id)
  }

  /** Receiver-side spectator rule: never play audio from an eliminated player. */
  setMuted(deadIds: string[]): void {
    const dead = new Set(deadIds)
    for (const [id, peer] of this.peers) peer.audio.muted = dead.has(id)
  }

  private open(peerId: string): void {
    if (this.peers.has(peerId)) return
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS })
    const audio = document.createElement('audio')
    audio.autoplay = true
    this.sink.appendChild(audio)
    const peer: Peer = { pc, audio, speaking: false, quietSince: 0, restarted: false }
    this.peers.set(peerId, peer)
    this.events.onPeerState(peerId, 'connecting')

    pc.onicecandidate = (e) => {
      if (e.candidate) this.signal(peerId, 'ice', e.candidate.toJSON())
    }
    pc.ontrack = (e) => {
      audio.srcObject = e.streams[0]
      void audio.play().catch(() => {})
      this.attachAnalyser(peerId, e.streams[0])
    }
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') this.events.onPeerState(peerId, 'live')
    }
    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState !== 'failed') return
      if (!peer.restarted) {
        peer.restarted = true
        pc.restartIce()
      } else {
        this.events.onPeerState(peerId, 'failed')
      }
    }
    pc.onnegotiationneeded = () => {
      if (shouldOffer(this.selfId, peerId)) void this.makeOffer(peerId)
    }

    if (this.stream) for (const t of this.stream.getTracks()) pc.addTrack(t, this.stream)
    if (shouldOffer(this.selfId, peerId) && !this.stream) void this.makeOffer(peerId)
  }

  private close(peerId: string): void {
    const peer = this.peers.get(peerId)
    if (!peer) return
    peer.pc.close()
    peer.audio.srcObject = null
    peer.audio.remove()
    this.peers.delete(peerId)
  }

  // ---- signalling ----

  private signal(to: string, kind: 'offer' | 'answer' | 'ice', data: unknown): void {
    this.socket.emit('voice:signal', { to, kind, data })
  }

  private async makeOffer(peerId: string): Promise<void> {
    const peer = this.peers.get(peerId)
    if (!peer) return
    const offer = await peer.pc.createOffer()
    await peer.pc.setLocalDescription(offer)
    this.signal(peerId, 'offer', offer)
  }

  private onSignal = async ({
    from,
    kind,
    data,
  }: {
    from: string
    kind: 'offer' | 'answer' | 'ice'
    data: any
  }): Promise<void> => {
    if (!this.peers.has(from)) this.open(from)
    const peer = this.peers.get(from)
    if (!peer) return
    try {
      if (kind === 'offer') {
        await peer.pc.setRemoteDescription(data)
        const answer = await peer.pc.createAnswer()
        await peer.pc.setLocalDescription(answer)
        this.signal(from, 'answer', answer)
      } else if (kind === 'answer') {
        await peer.pc.setRemoteDescription(data)
      } else {
        await peer.pc.addIceCandidate(data)
      }
    } catch {
      // A late or out-of-order signal is normal churn; the connection state machine recovers.
    }
  }

  // ---- microphone ----

  async enableMic(): Promise<void> {
    if (this.micOn) return
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    })
    this.micOn = true
    this.attachSelfAnalyser(this.stream)
    for (const [, peer] of this.peers) {
      for (const t of this.stream.getTracks()) peer.pc.addTrack(t, this.stream)
    }
  }

  disableMic(): void {
    if (!this.stream) {
      this.micOn = false
      return
    }
    for (const [, peer] of this.peers) {
      for (const sender of peer.pc.getSenders()) {
        if (sender.track) peer.pc.removeTrack(sender)
      }
    }
    for (const t of this.stream.getTracks()) t.stop()
    this.stream = null
    this.micOn = false
    this.selfAnalyser = null
    if (this.selfSpeaking) {
      this.selfSpeaking = false
      this.events.onSpeaking(this.selfId, false)
    }
  }

  // ---- speaking detection ----

  private audioCtx(): AudioContext {
    this.ctx ??= new AudioContext()
    return this.ctx
  }

  private attachSelfAnalyser(stream: MediaStream): void {
    const node = this.audioCtx().createMediaStreamSource(stream)
    const analyser = this.audioCtx().createAnalyser()
    analyser.fftSize = 2048
    node.connect(analyser)
    this.selfAnalyser = analyser
  }

  private attachAnalyser(peerId: string, stream: MediaStream): void {
    const peer = this.peers.get(peerId)
    if (!peer) return
    const node = this.audioCtx().createMediaStreamSource(stream)
    const analyser = this.audioCtx().createAnalyser()
    analyser.fftSize = 2048
    node.connect(analyser)
    peer.analyser = analyser
  }

  private rms(analyser: AnalyserNode): number {
    analyser.getFloatTimeDomainData(this.buf)
    let sum = 0
    for (let i = 0; i < this.buf.length; i++) sum += this.buf[i] * this.buf[i]
    return Math.sqrt(sum / this.buf.length)
  }

  private measure = (): void => {
    const now = Date.now()
    if (this.selfAnalyser) {
      const loud = this.rms(this.selfAnalyser) > SPEAK_ON
      if (loud) this.selfQuietSince = 0
      else if (!this.selfQuietSince) this.selfQuietSince = now
      const speaking = loud || now - this.selfQuietSince < SPEAK_OFF_MS
      if (speaking !== this.selfSpeaking) {
        this.selfSpeaking = speaking
        this.events.onSpeaking(this.selfId, speaking)
      }
    }
    for (const [id, peer] of this.peers) {
      if (!peer.analyser || peer.audio.muted) continue
      const loud = this.rms(peer.analyser) > SPEAK_ON
      if (loud) peer.quietSince = 0
      else if (!peer.quietSince) peer.quietSince = now
      const speaking = loud || now - peer.quietSince < SPEAK_OFF_MS
      if (speaking !== peer.speaking) {
        peer.speaking = speaking
        this.events.onSpeaking(id, speaking)
      }
    }
  }

  destroy(): void {
    clearInterval(this.poll)
    this.socket.off('voice:signal', this.onSignal)
    this.disableMic()
    for (const id of [...this.peers.keys()]) this.close(id)
    void this.ctx?.close().catch(() => {})
    this.ctx = null
    this.sink.remove()
  }
}
```

- [ ] **Step 2: Verify it type-checks**

Run: `npm run build`
Expected: PASS (strict tsc + vite).

If `import.meta.env` typing fails, add `/// <reference types="vite/client" />` at the top of `client/src/voice-helpers.ts` and record it in the report.

- [ ] **Step 3: Commit**

```bash
git add client/src/voice.ts
git commit -m "feat: WebRTC mesh with speaking detection"
```

---

### Task 5: Client — `VoiceProvider`

**Files:**
- Create: `client/src/voice-context.tsx`
- Modify: `client/src/App.tsx`

**Interfaces:**
- Consumes: `VoiceMesh`, `PeerState` (Task 4); `useGame()` from `client/src/game.tsx` (fields used: `state`, `send`, `setError`); `getSocket()` from `client/src/socket.ts`.
- Produces: `useVoice(): { micOn: boolean; toggleMic: () => void; speaking: Set<string>; peerState: Record<string, PeerState>; supported: boolean }`, and `VoiceProvider` (must be mounted INSIDE `GameProvider`, wrapping `Router`, so the mesh survives lobby ↔ game screen swaps).

- [ ] **Step 1: Write `client/src/voice-context.tsx`**

```tsx
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useGame } from './game'
import { getSocket } from './socket'
import { VoiceMesh, type PeerState } from './voice'

type Voice = {
  micOn: boolean
  toggleMic: () => void
  speaking: Set<string>
  peerState: Record<string, PeerState>
  supported: boolean
}

const Ctx = createContext<Voice>({
  micOn: false,
  toggleMic: () => {},
  speaking: new Set(),
  peerState: {},
  supported: false,
})

export const useVoice = () => useContext(Ctx)

const supported = typeof RTCPeerConnection !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

export function VoiceProvider({ children }: { children: ReactNode }) {
  const { state, send, setError } = useGame()
  const [micOn, setMicOn] = useState(false)
  const [speaking, setSpeaking] = useState<Set<string>>(new Set())
  const [peerState, setPeerState] = useState<Record<string, PeerState>>({})
  const mesh = useRef<VoiceMesh | null>(null)
  const selfId = state?.you.id

  // one mesh per room session
  useEffect(() => {
    if (!supported || !selfId) return
    const m = new VoiceMesh(getSocket(), selfId, {
      onPeerState: (peerId, s) => setPeerState((prev) => ({ ...prev, [peerId]: s })),
      onSpeaking: (peerId, isSpeaking) =>
        setSpeaking((prev) => {
          if (prev.has(peerId) === isSpeaking) return prev
          const next = new Set(prev)
          if (isSpeaking) next.add(peerId)
          else next.delete(peerId)
          return next
        }),
    })
    mesh.current = m
    return () => {
      m.destroy()
      mesh.current = null
      setMicOn(false)
      setSpeaking(new Set())
      setPeerState({})
    }
  }, [selfId])

  // peer list + receiver-side spectator muting follow the snapshot
  useEffect(() => {
    const m = mesh.current
    if (!m || !state) return
    m.setPeers(state.players.filter((p) => p.connected).map((p) => p.id))
    m.setMuted(state.players.filter((p) => !p.alive).map((p) => p.id))
  }, [state?.players])

  // eliminated players stop transmitting immediately
  const alive = state?.you.alive
  useEffect(() => {
    if (alive === false && mesh.current?.micOn) {
      mesh.current.disableMic()
      setMicOn(false)
      void send('voice:mic', { on: false }).catch(() => {})
      setError('Bạn đã bị loại — mic đã tắt')
    }
  }, [alive]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggleMic = () => {
    const m = mesh.current
    if (!m) return
    if (m.micOn) {
      m.disableMic()
      setMicOn(false)
      void send('voice:mic', { on: false }).catch(() => {})
      return
    }
    m.enableMic().then(
      () => {
        setMicOn(true)
        void send('voice:mic', { on: true }).catch(() => {
          m.disableMic()
          setMicOn(false)
        })
      },
      () => setError('Không truy cập được mic'),
    )
  }

  return (
    <Ctx.Provider value={{ micOn, toggleMic, speaking, peerState, supported }}>{children}</Ctx.Provider>
  )
}
```

- [ ] **Step 2: Mount it in `client/src/App.tsx`**

```tsx
import { GameProvider, useGame } from './game'
import { VoiceProvider } from './voice-context'
import Home from './screens/Home'
import Lobby from './screens/Lobby'
import Game from './screens/Game'
import ConnectionBanner from './components/ConnectionBanner'

function Router() {
  const { state } = useGame()
  if (!state) return <Home />
  if (state.phase === 'lobby') return <Lobby />
  return <Game />
}

export default function App() {
  return (
    <GameProvider>
      <ConnectionBanner />
      <VoiceProvider>
        <Router />
      </VoiceProvider>
    </GameProvider>
  )
}
```

- [ ] **Step 3: Verify**

Run: `npm run build` (must pass) and `npm test` (all suites still green).

- [ ] **Step 4: Commit**

```bash
git add client/src/voice-context.tsx client/src/App.tsx
git commit -m "feat: voice provider wiring mesh to snapshot state"
```

---

### Task 6: UI — mic button, speaking glow, peer trouble badge

**Files:**
- Modify: `client/src/screens/Game.tsx`, `client/src/screens/Lobby.tsx`, `client/src/scene/Character.tsx`, `client/src/scene/OfficeScene.tsx`, `client/src/styles.css`

**Interfaces:**
- Consumes: `useVoice()` (Task 5); `PublicPlayer.micOn` (Task 1).
- Produces: `Character` gains props `speaking: boolean` and `voiceTrouble: boolean`.

- [ ] **Step 1: Mic button in `client/src/screens/Game.tsx`**

Import `useVoice` from `../voice-context`, destructure `const { micOn, toggleMic, supported } = useVoice()`, and add this button in the header, before the 🎵 button:

```tsx
          {supported && (
            <button
              className={`btn mic-btn ${micOn ? 'on' : ''}`}
              style={{ padding: 8 }}
              disabled={!state.you.alive}
              title={state.you.alive ? 'Bật/tắt mic' : 'Bạn đã bị loại — chỉ nghe'}
              onClick={toggleMic}
            >
              🎙️
            </button>
          )}
```

- [ ] **Step 2: Mic button + lobby mic dots in `client/src/screens/Lobby.tsx`**

Import `useVoice` and destructure `const { micOn, toggleMic, supported } = useVoice()`. Add the button just above the Ready button in the bottom stack:

```tsx
        {supported && (
          <button className={`btn mic-btn ${micOn ? 'on' : ''}`} onClick={toggleMic}>
            {micOn ? '🎙️ Mic đang bật' : '🎙️ Bật mic'}
          </button>
        )}
```

In the player grid, add a mic dot under each avatar — inside the per-player `<div>`, right after the avatar `<div>`:

```tsx
              {p.micOn && <span style={{ fontSize: 11 }}>🎙️</span>}
```

- [ ] **Step 3: Speaking glow + trouble badge in `client/src/scene/Character.tsx`**

Add to `Props`:

```ts
  speaking: boolean
  voiceTrouble: boolean
```

Destructure them in the component signature, add `${speaking ? 'speaking' : ''}` to the root `className`, and render the badge inside `.char-badges` (after the existing entries):

```tsx
        {voiceTrouble && <span title="Không kết nối được voice">🔇</span>}
```

- [ ] **Step 4: Pass them from `client/src/scene/OfficeScene.tsx`**

Import `useVoice`, add `const { speaking, peerState } = useVoice()` next to the existing hooks, and extend the `<Character …>` props:

```tsx
          speaking={speaking.has(p.id)}
          voiceTrouble={peerState[p.id] === 'failed'}
```

- [ ] **Step 5: CSS in `client/src/styles.css`**

```css
.mic-btn.on { background: var(--good); }
.character.speaking .char-head {
  border-radius: 50%;
  box-shadow: 0 0 0 3px var(--good), 0 0 12px var(--good);
  animation: speak-pulse 1s ease-in-out infinite;
}
@keyframes speak-pulse {
  0%, 100% { box-shadow: 0 0 0 3px var(--good), 0 0 8px var(--good); }
  50% { box-shadow: 0 0 0 4px var(--good), 0 0 18px var(--good); }
}
@media (prefers-reduced-motion: reduce) {
  .character.speaking .char-head { animation: none; }
}
```

- [ ] **Step 6: Verify**

Run: `npm run build` and `npm test`. Both must be green. Then start a server on a free port — `PORT=3013 npm start` — confirm `curl -s localhost:3013/health` returns `{"ok":true}`, and kill only that process. Ports 3010/3011 and a cloudflared tunnel may be running on this machine; do not touch them.

- [ ] **Step 7: Commit**

```bash
git add client/src
git commit -m "feat: mic controls, speaking glow and voice trouble badge"
```

---

### Task 7: README + full verification

**Files:**
- Modify: `README.md`

**Interfaces:** consumes everything; produces no new API.

- [ ] **Step 1: README section**

Append to `README.md`:

```markdown
## Voice chat (v2b)

Every room has peer-to-peer voice: a WebRTC mesh signalled over the same
socket connection, STUN-only by default. The mic starts muted — press the
🎙️ button to join the conversation. Players who are voted out can still
hear but cannot transmit, and whoever is talking glows in the office scene.

Optional TURN for hard NATs (otherwise ~10-15% of networks fail to connect):

​```bash
VITE_TURN_URL=turn:example.com:3478 VITE_TURN_USER=user VITE_TURN_PASS=pass npm run build
​```

Design spec: `docs/superpowers/specs/2026-08-14-voice-chat-v2b-design.md`
```

(Write the real README with normal ``` fences — the zero-width characters above exist only to survive nesting in this plan.)

- [ ] **Step 2: Full verification**

Run `npm test` (report exact counts for both workspaces) and `npm run build`. Then `PORT=3013 npm start`, verify `curl -s localhost:3013/health` → `{"ok":true}` and `curl -s localhost:3013/` returns app HTML, then kill only that process. Do not disturb ports 3010/3011 or the cloudflared tunnel.

Report anything not verifiable headlessly — in particular real two-browser audio, which is the controller's job.

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: voice chat section"
```

---

## Plan Self-Review Notes

- Spec coverage: signalling protocol + glare rule (T2, T3, T4), peer list from snapshot (T5), `micOn` authority incl. elimination and playAgain (T1), spectator rule on both sides — sender `disableMic` on `alive:false` (T5) and receiver `setMuted` (T4 + T5), mesh in every phase incl. lobby (T5 mounts the provider above `Router`), mic default off + permission on first press (T5), speaking detection with hysteresis (T4), UI glow/mic button/lobby dots/trouble badge (T6), error handling — mic denied, peer failed, unsupported browser, silent relay drop (T4/T5/T2), TURN via env (T3), tests (T1, T2, T3), README (T7).
- Interface consistency: `setMic` (T1) ↔ `voice:mic` handler (T2); `shouldOffer`/`diffPeers`/`ICE_SERVERS` (T3) ↔ `VoiceMesh` (T4); `VoiceMesh.setPeers/setMuted/enableMic/disableMic/micOn` (T4) ↔ `VoiceProvider` (T5); `useVoice()` shape (T5) ↔ consumers (T6); `Character` props `speaking`/`voiceTrouble` (T6) passed from `OfficeScene` in the same task.
- Deliberate deviation from the spec: the spec names the module `client/src/voice.ts` for both the class and the pure helpers; the plan splits the helpers into `client/src/voice-helpers.ts` so they can be unit-tested without a DOM. Same names, same behaviour.
- The client had no test runner; Task 3 adds one (vitest, already a dev dependency of the server workspace) rather than leaving the spec's "unit test the pure functions" requirement unimplementable.

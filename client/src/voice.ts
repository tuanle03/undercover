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
  sourceNode?: MediaStreamAudioSourceNode
  speaking: boolean
  quietSince: number
  restarted: boolean
  polite: boolean
  makingOffer: boolean
  ignoreOffer: boolean
  chain: Promise<void>
}

export class VoiceMesh {
  micOn = false
  private peers = new Map<string, Peer>()
  private peerIds: string[] = []
  private stream: MediaStream | null = null
  private ctx: AudioContext | null = null
  private selfAnalyser: AnalyserNode | null = null
  private selfSourceNode: MediaStreamAudioSourceNode | null = null
  private selfSpeaking = false
  private selfQuietSince = 0
  private sink: HTMLDivElement
  private poll: number
  private buf = new Float32Array(1024)
  private deadIds = new Set<string>()
  private destroyed = false
  private micPending = false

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
    const { add } = diffPeers(this.peerIds, next)
    this.peerIds = next
    for (const id of add) this.open(id)
    // A peer opened by a late signal isn't in the previously-tracked id list,
    // so reap against the full current peer set instead of just `remove`.
    for (const id of [...this.peers.keys()]) if (!next.includes(id)) this.close(id)
  }

  /** Receiver-side spectator rule: never play audio from an eliminated player. */
  setMuted(deadIds: string[]): void {
    this.deadIds = new Set(deadIds)
    for (const [id, peer] of this.peers) peer.audio.muted = this.deadIds.has(id)
  }

  private open(peerId: string): void {
    if (this.peers.has(peerId)) return
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS })
    const audio = document.createElement('audio')
    audio.autoplay = true
    audio.muted = this.deadIds.has(peerId)
    this.sink.appendChild(audio)
    const peer: Peer = {
      pc,
      audio,
      speaking: false,
      quietSince: 0,
      restarted: false,
      polite: !shouldOffer(this.selfId, peerId),
      makingOffer: false,
      ignoreOffer: false,
      chain: Promise.resolve(),
    }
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
    pc.onnegotiationneeded = async () => {
      try {
        peer.makingOffer = true
        await pc.setLocalDescription()
        this.signal(peerId, 'offer', pc.localDescription!.toJSON())
      } catch {
        // transient; the connection state machine recovers
      } finally {
        peer.makingOffer = false
      }
    }

    // A peer with no local track yet still needs a media line so it can receive audio.
    pc.addTransceiver('audio', { direction: 'recvonly' })
    if (this.stream) for (const t of this.stream.getTracks()) pc.addTrack(t, this.stream)
  }

  private close(peerId: string): void {
    const peer = this.peers.get(peerId)
    if (!peer) return
    if (peer.speaking) this.events.onSpeaking(peerId, false)
    peer.pc.close()
    peer.audio.srcObject = null
    peer.audio.remove()
    peer.sourceNode?.disconnect()
    peer.analyser?.disconnect()
    this.peers.delete(peerId)
  }

  // ---- signalling ----

  private signal(to: string, kind: 'offer' | 'answer' | 'ice', data: unknown): void {
    this.socket.emit('voice:signal', { to, kind, data })
  }

  // Socket.io delivers signals in order (offer, then ice, ...), but onSignal is async:
  // without serializing per-peer, an `ice` call can run while the prior `offer` call is
  // still suspended awaiting setRemoteDescription, so addIceCandidate rejects and the
  // candidate is lost. Enqueue on the peer's own chain so handling stays in order.
  private onSignal = (msg: { from: string; kind: 'offer' | 'answer' | 'ice'; data: any }): void => {
    if (!this.peers.has(msg.from)) this.open(msg.from)
    const peer = this.peers.get(msg.from)
    if (!peer) return
    peer.chain = peer.chain.then(() => this.handleSignal(peer, msg)).catch(() => {})
  }

  private async handleSignal(
    peer: Peer,
    { from, kind, data }: { from: string; kind: 'offer' | 'answer' | 'ice'; data: any },
  ): Promise<void> {
    try {
      if (kind === 'offer') {
        const collision = peer.makingOffer || peer.pc.signalingState !== 'stable'
        peer.ignoreOffer = !peer.polite && collision
        if (peer.ignoreOffer) return
        await peer.pc.setRemoteDescription(data) // implicit rollback when polite + collision
        await peer.pc.setLocalDescription()
        this.signal(from, 'answer', peer.pc.localDescription!.toJSON())
      } else if (kind === 'answer') {
        await peer.pc.setRemoteDescription(data)
      } else {
        try {
          await peer.pc.addIceCandidate(data)
        } catch (err) {
          if (!peer.ignoreOffer) throw err
        }
      }
    } catch (e) {
      // A late or out-of-order signal is normal churn; the connection state machine recovers.
      if (import.meta.env.DEV) console.warn('voice signal', kind, e)
    }
  }

  // ---- microphone ----

  /**
   * Acquire the mic and attach it to every peer — once. Push-to-talk then only flips
   * `track.enabled`, so a keypress transmits instantly instead of paying for
   * getUserMedia + addTrack + a full ICE renegotiation on every press.
   * The track is attached muted; nothing goes out until setTransmit(true).
   */
  async armMic(): Promise<void> {
    if (this.stream || this.micPending) return
    this.micPending = true
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      if (this.destroyed) {
        for (const t of stream.getTracks()) t.stop()
        return
      }
      for (const t of stream.getTracks()) t.enabled = this.micOn
      this.stream = stream
      this.attachSelfAnalyser(stream)
      for (const [, peer] of this.peers) {
        for (const t of stream.getTracks()) peer.pc.addTrack(t, stream)
      }
    } finally {
      this.micPending = false
    }
  }

  /** Gate transmission on an already-armed mic. No renegotiation, no device churn. */
  setTransmit(on: boolean): void {
    this.micOn = on && !!this.stream
    for (const t of this.stream?.getTracks() ?? []) t.enabled = this.micOn
    if (!this.micOn && this.selfSpeaking) {
      this.selfSpeaking = false
      this.events.onSpeaking(this.selfId, false)
    }
  }

  /** Hand the device back to the OS (hard mute / eliminated / teardown). */
  releaseMic(): void {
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
    this.selfSourceNode?.disconnect()
    this.selfSourceNode = null
    this.selfAnalyser?.disconnect()
    this.selfAnalyser = null
    if (this.selfSpeaking) {
      this.selfSpeaking = false
      this.events.onSpeaking(this.selfId, false)
    }
  }

  // ---- speaking detection ----

  private audioCtx(): AudioContext {
    this.ctx ??= new AudioContext()
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {})
    return this.ctx
  }

  private attachSelfAnalyser(stream: MediaStream): void {
    this.selfSourceNode?.disconnect()
    this.selfAnalyser?.disconnect()
    const node = this.audioCtx().createMediaStreamSource(stream)
    const analyser = this.audioCtx().createAnalyser()
    analyser.fftSize = 2048
    node.connect(analyser)
    this.selfSourceNode = node
    this.selfAnalyser = analyser
  }

  private attachAnalyser(peerId: string, stream: MediaStream): void {
    const peer = this.peers.get(peerId)
    if (!peer) return
    peer.sourceNode?.disconnect()
    peer.analyser?.disconnect()
    const node = this.audioCtx().createMediaStreamSource(stream)
    const analyser = this.audioCtx().createAnalyser()
    analyser.fftSize = 2048
    node.connect(analyser)
    peer.sourceNode = node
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
    // Autoplay policy suspends the context and rejects audio.play() until a gesture
    // lands; without this retry the analysers read silence and nobody is ever heard.
    if (this.ctx?.state === 'suspended') void this.ctx.resume().catch(() => {})
    for (const [, peer] of this.peers) {
      if (peer.audio.paused && peer.audio.srcObject) void peer.audio.play().catch(() => {})
    }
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
    this.destroyed = true
    clearInterval(this.poll)
    this.socket.off('voice:signal', this.onSignal)
    this.releaseMic()
    for (const id of [...this.peers.keys()]) this.close(id)
    void this.ctx?.close().catch(() => {})
    this.ctx = null
    this.sink.remove()
  }
}

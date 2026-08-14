import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useGame } from './game'
import { emitAck, getSocket } from './socket'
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
  const { state, setError } = useGame()
  const [micOn, setMicOn] = useState(false)
  const [speaking, setSpeaking] = useState<Set<string>>(new Set())
  const [peerState, setPeerState] = useState<Record<string, PeerState>>({})
  const mesh = useRef<VoiceMesh | null>(null)
  const aliveRef = useRef(true)
  const selfId = state?.you.id

  useEffect(() => {
    aliveRef.current = state?.you.alive !== false
  }, [state?.you.alive])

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

  // Idempotent state assertion: never toast (the throttle rejection is not a real
  // error), retry once past the 250ms server throttle window. Safe because
  // voice:mic is idempotent and the guard re-checks mesh.current.micOn before
  // re-sending, so a user who toggled again in the meantime isn't reasserted stale.
  const assertMic = (on: boolean) => {
    void emitAck('voice:mic', { on }).catch(() => {
      window.setTimeout(() => {
        if (mesh.current && mesh.current.micOn === on) void emitAck('voice:mic', { on }).catch(() => {})
      }, 400)
    })
  }

  // peer list + receiver-side spectator muting follow the snapshot
  useEffect(() => {
    const m = mesh.current
    if (!m || !state) return
    m.setPeers(state.players.filter((p) => p.connected).map((p) => p.id))
    m.setMuted(state.players.filter((p) => !p.alive).map((p) => p.id))
  }, [state?.players])

  // Server-side micOn can drift from the mesh's local truth (playAgain resets it
  // server-side while the mesh survives with the mic live; a reload gives the mirror
  // case) — re-assert local truth whenever the snapshot disagrees. NOTE: server-side
  // micOn is only a roster display flag — audio is P2P and only actually stops when
  // the client calls VoiceMesh.disableMic(). Any "mic off during phase X" rule needs
  // its own client-side disableMic() trigger (see micLocked below); it can't be done
  // by rejecting `on` server-side alone, or this reconciler will just fight it.
  useEffect(() => {
    const m = mesh.current
    const me = state?.players.find((p) => p.id === state.you.id)
    if (!m || !me) return
    if (me.micOn !== m.micOn) assertMic(m.micOn)
  }, [state?.players, state?.you.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // eliminated players and phases where mic is locked (reveal/describing) stop
  // transmitting immediately, and agree with the drift reconciler instead of
  // fighting it.
  const alive = state?.you.alive
  const micLocked = state?.phase === 'reveal' || state?.phase === 'describing'
  const micLockedRef = useRef(false)
  useEffect(() => {
    micLockedRef.current = micLocked
  }, [micLocked])
  useEffect(() => {
    if ((alive === false || micLocked) && mesh.current?.micOn) {
      mesh.current.disableMic()
      setMicOn(false)
      assertMic(false)
      if (alive === false) setError('Bạn đã bị loại — mic đã tắt')
    }
  }, [alive, micLocked]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggleMic = () => {
    const m = mesh.current
    if (!m) return
    if (m.micOn) {
      m.disableMic()
      setMicOn(false)
      assertMic(false)
      return
    }
    if (state?.you.alive === false) {
      setError('Bạn đã bị loại — chỉ nghe')
      return
    }
    m.enableMic().then(
      () => {
        if (!aliveRef.current || micLockedRef.current) {
          m.disableMic()
          setMicOn(false)
          return
        }
        setMicOn(true)
        assertMic(true)
      },
      () => setError('Không truy cập được mic'),
    )
  }

  return (
    <Ctx.Provider value={{ micOn, toggleMic, speaking, peerState, supported }}>{children}</Ctx.Provider>
  )
}

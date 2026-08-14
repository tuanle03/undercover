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

  // peer list + receiver-side spectator muting follow the snapshot
  useEffect(() => {
    const m = mesh.current
    if (!m || !state) return
    m.setPeers(state.players.filter((p) => p.connected).map((p) => p.id))
    m.setMuted(state.players.filter((p) => !p.alive).map((p) => p.id))
  }, [state?.players])

  // Server-side micOn can drift from the mesh's local truth (playAgain resets it
  // server-side while the mesh survives with the mic live; a reload gives the mirror
  // case) — re-assert local truth whenever the snapshot disagrees.
  useEffect(() => {
    const m = mesh.current
    const me = state?.players.find((p) => p.id === state.you.id)
    if (!m || !me) return
    if (me.micOn !== m.micOn) void send('voice:mic', { on: m.micOn }).catch(() => {})
  }, [state?.players, state?.you.id]) // eslint-disable-line react-hooks/exhaustive-deps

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
    if (state?.you.alive === false) {
      setError('Bạn đã bị loại — chỉ nghe')
      return
    }
    m.enableMic().then(
      () => {
        if (!aliveRef.current) {
          m.disableMic()
          setMicOn(false)
          return
        }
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

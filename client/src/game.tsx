import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { ChatMessage, ClientRoomState, Expression, ThrowItem } from '../../shared/types'
import { clearSession, emitAck, getSocket, saveSession } from './socket'
import { setAuthToken } from './api'
import { navigate } from './router'
import { useAuth } from './auth'

export type ThrowFx = { key: number; fromId: string; targetId: string; item: ThrowItem }
export type ExpressFx = { id: number; playerId: string; key: Expression }

type Game = {
  state: ClientRoomState | null
  chat: ChatMessage[]
  react: (messageId: string, emoji: string) => void
  typing: string[]
  lastChatByPlayer: Record<string, ChatMessage>
  connected: boolean
  error: string | null
  setError: (e: string | null) => void
  send: <T = object>(event: string, payload?: unknown) => Promise<T>
  leave: () => void
  throws: ThrowFx[]
  expressions: ExpressFx[]
  throwItem: (targetId: string, item: ThrowItem) => Promise<boolean>
}

const Ctx = createContext<Game>(null!)
export const useGame = () => useContext(Ctx)

export function GameProvider({ children }: { children: ReactNode }) {
  const { refresh } = useAuth()
  const [state, setState] = useState<ClientRoomState | null>(null)
  const [chat, setChat] = useState<ChatMessage[]>([])
  const [typing, setTyping] = useState<string[]>([])
  const [connected, setConnected] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [throws, setThrows] = useState<ThrowFx[]>([])
  const [expressions, setExpressions] = useState<ExpressFx[]>([])
  const throwKey = useRef(0)
  const typingTimers = useRef(new Map<string, number>())
  /* after leave(), stray room:state events must not re-save the old session */
  const leftRef = useRef(false)
  /* room:state is subscribed once below (see the deps comment on that effect),
     so the handler can't read `state` to detect the game_over transition —
     it would close over the stale value from mount. Track it here instead. */
  const prevPhaseRef = useRef<string | null>(null)

  const lastChatByPlayer = useMemo(() => {
    const map: Record<string, ChatMessage> = {}
    for (const m of chat) if (m.playerId !== 'system') map[m.playerId] = m
    return map
  }, [chat])

  useEffect(() => {
    const s = getSocket()
    setConnected(s.connected)
    s.on('connect', () => setConnected(true))
    s.on('disconnect', () => setConnected(false))
    s.on('room:state', (st: ClientRoomState) => {
      if (leftRef.current) return
      setState(st)
      saveSession(st.you.id, st.code)
      if (st.phase === 'game_over' && prevPhaseRef.current !== 'game_over') void refresh()
      prevPhaseRef.current = st.phase
    })
    s.on('chat:history', (ms: ChatMessage[]) => setChat(ms))
    s.on('chat:message', (m: ChatMessage) => {
      setChat((c) => [...c.slice(-199), m])
    })
    s.on('chat:react', ({ messageId, emoji, playerId, on }: { messageId: string; emoji: string; playerId: string; on: boolean }) => {
      setChat((c) =>
        c.map((m) => {
          if (m.id !== messageId) return m
          const reactions = { ...m.reactions }
          const who = new Set(reactions[emoji] ?? [])
          if (on) who.add(playerId)
          else who.delete(playerId)
          if (who.size) reactions[emoji] = [...who]
          else delete reactions[emoji]
          return { ...m, reactions }
        }),
      )
    })
    s.on('chat:typing', ({ playerId }: { playerId: string }) => {
      setTyping((t) => (t.includes(playerId) ? t : [...t, playerId]))
      clearTimeout(typingTimers.current.get(playerId))
      typingTimers.current.set(
        playerId,
        window.setTimeout(() => setTyping((t) => t.filter((x) => x !== playerId)), 3000),
      )
    })
    s.on('throw:event', (e: { fromId: string; targetId: string; item: ThrowItem }) => {
      const key = ++throwKey.current
      setThrows((t) => [...t, { key, ...e }])
      window.setTimeout(() => setThrows((t) => t.filter((x) => x.key !== key)), 1200)
    })
    s.on('express:event', (e: { playerId: string; key: Expression }) => {
      const id = ++throwKey.current
      setExpressions((x) => [...x, { id, ...e }])
      window.setTimeout(() => setExpressions((x) => x.filter((v) => v.id !== id)), 1200)
    })
    s.on('room:closed', (p: { reason?: string } | undefined) => {
      clearSession()
      setState(null)
      setChat([])
      setError(p?.reason ?? 'ROOM_CLOSED')
    })
    // The server holds no session for this socket (never signed in, or the
    // session died mid-connection). Drop the dead token so Router falls back
    // to <Login/> instead of stranding the profile chip on stale/blank data.
    s.on('auth:required', () => {
      setAuthToken(null)
      void refresh()
    })
    return () => {
      s.removeAllListeners()
    }
    // refresh's behaviour never depends on props/state that change across
    // renders (it only reads authToken() and calls stable setters), so the
    // mount-time closure is equivalent to the latest one — deliberately not
    // a dependency, to avoid tearing down and re-subscribing every socket
    // listener on every auth context change (e.g. right after login).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const send = <T,>(event: string, payload: unknown = {}) => {
    if (event === 'room:join' || event === 'room:create') leftRef.current = false
    return emitAck<T>(event, payload).catch((e: Error) => {
      setError(e.message)
      throw e
    })
  }

  const leave = () => {
    leftRef.current = true
    const s = getSocket()
    /* reconnect with a clean handshake so the server can't resume us into the old room */
    void emitAck('room:leave')
      .catch(() => {})
      .finally(() => {
        s.disconnect()
        s.connect()
      })
    clearSession()
    setState(null)
    setChat([])
    /* navigate(), not history.replaceState: the raw call does not notify the
       router's subscribers, so every mounted useRoute kept its old route. Leaving
       a room after visiting /me left the URL at "/" while Profile stayed on screen. */
    navigate('/', { replace: true })
  }

  // fire-and-forget: reaction spam hitting the rate limit shouldn't toast
  const react = (messageId: string, emoji: string) =>
    void emitAck('chat:react', { messageId, emoji }).catch(() => {})

  const throwItem = (targetId: string, item: ThrowItem) =>
    send('throw:item', { targetId, item }).then(
      () => true,
      () => false,
    )

  return (
    <Ctx.Provider
      value={{
        state,
        chat,
        react,
        typing,
        lastChatByPlayer,
        connected,
        error,
        setError,
        send,
        leave,
        throws,
    expressions,
        throwItem,
      }}
    >
      {children}
    </Ctx.Provider>
  )
}

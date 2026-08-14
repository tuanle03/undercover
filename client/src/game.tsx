import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { ChatMessage, ClientRoomState } from '../../shared/types'
import { clearSession, emitAck, getSocket, saveSession } from './socket'

export const AVATARS = ['🦊', '🐼', '🐸', '🐯', '🐰', '🐙', '🦄', '🐷', '🐨', '🦁', '🐧', '🐢']

type Game = {
  state: ClientRoomState | null
  chat: ChatMessage[]
  typing: string[]
  lastChatByPlayer: Record<string, ChatMessage>
  connected: boolean
  error: string | null
  setError: (e: string | null) => void
  send: <T = object>(event: string, payload?: unknown) => Promise<T>
  leave: () => void
}

const Ctx = createContext<Game>(null!)
export const useGame = () => useContext(Ctx)

export function GameProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ClientRoomState | null>(null)
  const [chat, setChat] = useState<ChatMessage[]>([])
  const [typing, setTyping] = useState<string[]>([])
  const [connected, setConnected] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const typingTimers = useRef(new Map<string, number>())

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
      setState(st)
      saveSession(st.you.id, st.code)
    })
    s.on('chat:history', (ms: ChatMessage[]) => setChat(ms))
    s.on('chat:message', (m: ChatMessage) => setChat((c) => [...c.slice(-199), m]))
    s.on('chat:typing', ({ playerId }: { playerId: string }) => {
      setTyping((t) => (t.includes(playerId) ? t : [...t, playerId]))
      clearTimeout(typingTimers.current.get(playerId))
      typingTimers.current.set(
        playerId,
        window.setTimeout(() => setTyping((t) => t.filter((x) => x !== playerId)), 3000),
      )
    })
    s.on('room:closed', () => {
      clearSession()
      setState(null)
      setChat([])
      setError('Phòng đã đóng')
    })
    return () => {
      s.removeAllListeners()
    }
  }, [])

  const send = <T,>(event: string, payload: unknown = {}) =>
    emitAck<T>(event, payload).catch((e: Error) => {
      setError(e.message)
      throw e
    })

  const leave = () => {
    void emitAck('room:leave').catch(() => {})
    clearSession()
    setState(null)
    setChat([])
    history.replaceState(null, '', '/')
  }

  return (
    <Ctx.Provider
      value={{ state, chat, typing, lastChatByPlayer, connected, error, setError, send, leave }}
    >
      {children}
    </Ctx.Provider>
  )
}

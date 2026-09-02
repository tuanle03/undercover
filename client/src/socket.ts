import { io, type Socket } from 'socket.io-client'
import { authToken } from './api'

const KEY = 'undercover-session'

let socket: Socket | null = null

export function getSocket(): Socket {
  if (!socket) {
    socket = io({
      auth: (cb) => {
        try {
          const sess = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { roomCode?: string }
          /* an explicit /r/CODE link wins over the cached session — never resume a different room */
          const urlCode = location.pathname.match(/^\/r\/([a-z]{4})$/i)?.[1]?.toUpperCase()
          if (urlCode && sess.roomCode && sess.roomCode !== urlCode) {
            localStorage.removeItem(KEY)
            return cb({ session: authToken() ?? undefined })
          }
          cb({ ...sess, session: authToken() ?? undefined })
        } catch {
          cb({ session: authToken() ?? undefined })
        }
      },
    })
  }
  if (import.meta.env.DEV) (window as unknown as { __socket: Socket }).__socket = socket
  return socket
}

export function saveSession(playerId: string, roomCode: string): void {
  localStorage.setItem(KEY, JSON.stringify({ playerId, roomCode }))
}

export function clearSession(): void {
  localStorage.removeItem(KEY)
}

export function emitAck<T = object>(event: string, payload: unknown = {}): Promise<T> {
  return new Promise((resolve, reject) => {
    getSocket()
      .timeout(5000)
      .emit(event, payload, (err: unknown, res: any) => {
        if (err || !res?.ok) reject(new Error(res?.error ?? 'CONN_LOST'))
        else resolve(res)
      })
  })
}

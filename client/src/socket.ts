import { io, type Socket } from 'socket.io-client'

const KEY = 'undercover-session'

let socket: Socket | null = null

export function getSocket(): Socket {
  if (!socket) {
    socket = io({
      auth: (cb) => {
        try {
          cb(JSON.parse(localStorage.getItem(KEY) ?? '{}'))
        } catch {
          cb({})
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

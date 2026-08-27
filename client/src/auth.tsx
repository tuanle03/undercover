import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, authToken, setAuthToken, type Me } from './api'
import { clearSession, getSocket } from './socket'

type Auth = {
  me: Me | null
  loading: boolean
  loginGoogle: (idToken: string) => Promise<void>
  loginGuest: (name: string) => Promise<void>
  logout: () => void
  refresh: () => Promise<void>
}

const Ctx = createContext<Auth>(null!)
export const useAuth = () => useContext(Ctx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null)
  const [loading, setLoading] = useState(true)

  const refresh = async () => {
    if (!authToken()) {
      setMe(null)
      setLoading(false)
      return
    }
    try {
      setMe(await api<Me>('/api/me'))
    } catch {
      setMe(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refresh()
  }, [])

  const finish = (r: { token: string; user: Me }) => {
    setAuthToken(r.token)
    // The socket connected (if at all) before this token existed, so its
    // handshake resolved no session. socket.io re-invokes the auth callback
    // on every connection attempt, so forcing one here is what makes the
    // in-flight socket — and any request it carries right after — carry the
    // signed-in account instead of staying (or seating a ghost) unauthed.
    const s = getSocket()
    s.disconnect()
    s.connect()
    setMe(r.user)
    setLoading(false)
  }

  const loginGoogle = async (idToken: string) =>
    finish(await api('/auth/google', { method: 'POST', body: JSON.stringify({ idToken }) }))

  const loginGuest = async (displayName: string) =>
    finish(await api('/auth/guest', { method: 'POST', body: JSON.stringify({ displayName }) }))

  const logout = () => {
    void api('/auth/logout', { method: 'POST' }).catch(() => {})
    setAuthToken(null)
    clearSession() // drop any resumable seat too, so the next sign-in can't be bound into it
    setMe(null)
    location.reload() // drop the socket so it reconnects without a session
  }

  return (
    <Ctx.Provider value={{ me, loading, loginGoogle, loginGuest, logout, refresh }}>
      {children}
    </Ctx.Provider>
  )
}

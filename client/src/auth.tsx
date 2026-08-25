import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, authToken, setAuthToken, type Me } from './api'

type Auth = {
  me: Me | null
  loading: boolean
  loginGoogle: (idToken: string) => Promise<void>
  loginDev: (name: string) => Promise<void>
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
    setMe(r.user)
    setLoading(false)
  }

  const loginGoogle = async (idToken: string) =>
    finish(await api('/auth/google', { method: 'POST', body: JSON.stringify({ idToken }) }))

  const loginDev = async (displayName: string) =>
    finish(await api('/auth/dev', { method: 'POST', body: JSON.stringify({ displayName }) }))

  const logout = () => {
    void api('/auth/logout', { method: 'POST' }).catch(() => {})
    setAuthToken(null)
    setMe(null)
    location.reload() // drop the socket so it reconnects without a session
  }

  return (
    <Ctx.Provider value={{ me, loading, loginGoogle, loginDev, logout, refresh }}>
      {children}
    </Ctx.Provider>
  )
}

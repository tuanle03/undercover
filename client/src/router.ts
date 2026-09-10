import { useEffect, useState } from 'react'

export type RouteName = 'home' | 'rank' | 'me' | 'replay' | 'room' | 'notfound'
export type Route = { name: RouteName; params: Record<string, string> }

/** Pure so it can be tested — the client suite has no jsdom. */
export function parsePath(raw: string): Route {
  const path = raw.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/'
  if (path === '/') return { name: 'home', params: {} }
  if (path === '/rank') return { name: 'rank', params: {} }
  if (path === '/me') return { name: 'me', params: {} }
  const replay = path.match(/^\/me\/history\/([^/]+)$/)
  if (replay) return { name: 'replay', params: { id: replay[1] } }
  const room = path.match(/^\/r\/([A-Za-z]{4})$/)
  if (room) return { name: 'room', params: { code: room[1].toUpperCase() } }
  return { name: 'notfound', params: {} }
}

const subs = new Set<() => void>()

export function navigate(path: string, opts: { replace?: boolean } = {}): void {
  if (opts.replace) history.replaceState(null, '', path)
  else history.pushState(null, '', path)
  for (const fn of subs) fn()
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parsePath(location.pathname + location.search))
  useEffect(() => {
    const sync = () => setRoute(parsePath(location.pathname + location.search))
    subs.add(sync)
    addEventListener('popstate', sync)
    sync() // reconcile: the URL may have changed between render and commit
    return () => {
      subs.delete(sync)
      removeEventListener('popstate', sync)
    }
  }, [])
  return route
}

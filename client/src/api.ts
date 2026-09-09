const KEY = 'undercover-auth'

export type Me = { id: string; displayName: string; avatarIdx: number; coins: number; createdAt: number }

export const authToken = (): string | null => localStorage.getItem(KEY)

export function setAuthToken(token: string | null): void {
  if (token) localStorage.setItem(KEY, token)
  else localStorage.removeItem(KEY)
}

/** Calls the game API with the stored session; a dead session clears itself. */
export async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const token = authToken()
  const res = await fetch(path, {
    ...init,
    headers: {
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {}),
    },
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    if (res.status === 401) setAuthToken(null)
    throw new Error((body as { error?: string }).error ?? `HTTP_${res.status}`)
  }
  return body as T
}

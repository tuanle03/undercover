import { describe, it, expect, vi, beforeEach } from 'vitest'
import { api, authToken, setAuthToken } from '../src/api'

const store: Record<string, string> = {}
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store[k] ?? null,
  setItem: (k: string, v: string) => { store[k] = v },
  removeItem: (k: string) => { delete store[k] },
})

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k]
  vi.restoreAllMocks()
})

describe('authToken', () => {
  it('round-trips through localStorage and clears', () => {
    expect(authToken()).toBeNull()
    setAuthToken('abc')
    expect(authToken()).toBe('abc')
    setAuthToken(null)
    expect(authToken()).toBeNull()
  })
})

describe('api', () => {
  it('attaches the bearer token and parses json', async () => {
    setAuthToken('tok')
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ ok: 1 }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    expect(await api('/api/me')).toEqual({ ok: 1 })
    const headers = new Headers(fetchMock.mock.calls[0][1]!.headers)
    expect(headers.get('authorization')).toBe('Bearer tok')
  })

  it('throws the server error code', async () => {
    vi.stubGlobal('fetch', async () =>
      new Response(JSON.stringify({ error: 'NAME_LENGTH' }), { status: 400 }))
    await expect(api('/api/me')).rejects.toThrow('NAME_LENGTH')
  })

  it('drops the session when the server says the token is dead', async () => {
    setAuthToken('stale')
    vi.stubGlobal('fetch', async () =>
      new Response(JSON.stringify({ error: 'NOT_AUTHED' }), { status: 401 }))
    await expect(api('/api/me')).rejects.toThrow('NOT_AUTHED')
    expect(authToken()).toBeNull()
  })
})

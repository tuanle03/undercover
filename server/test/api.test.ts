import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import type { AddressInfo } from 'node:net'
import { createApp } from '../src/index'

const { http } = createApp()
let base = ''
beforeAll(async () => {
  await new Promise<void>((r) => http.listen(0, r))
  base = `http://localhost:${(http.address() as AddressInfo).port}`
})
afterAll(() => http.close())

const post = (path: string, body: unknown, token?: string) =>
  fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  })

const get = (path: string, token?: string) =>
  fetch(base + path, { headers: token ? { authorization: `Bearer ${token}` } : {} })

const login = async (name: string) => {
  const r = await post('/auth/dev', { displayName: name })
  return (await r.json()) as { token: string; user: { id: string; displayName: string } }
}

describe('auth routes', () => {
  it('mints a dev session', async () => {
    const { token, user } = await login('Tuấn')
    expect(token).toHaveLength(64)
    expect(user.displayName).toBe('Tuấn')
  })

  it('returns the profile behind the bearer token', async () => {
    const { token, user } = await login('Bảo')
    const me = await (await get('/api/me', token)).json()
    expect(me.id).toBe(user.id)
    expect(me.coins).toBe(0)
  })

  it('rejects an unauthenticated or bogus request', async () => {
    expect((await get('/api/me')).status).toBe(401)
    expect((await get('/api/me', 'garbage')).status).toBe(401)
  })

  it('edits the profile and validates the input', async () => {
    const { token } = await login('Cũ')
    const ok = await fetch(base + '/api/me', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ displayName: 'Tên Mới', avatarIdx: 5 }),
    })
    expect((await ok.json()).displayName).toBe('Tên Mới')
    const bad = await fetch(base + '/api/me', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ displayName: 'x' }),
    })
    expect(bad.status).toBe(400)
    expect((await bad.json()).error).toBe('NAME_LENGTH')
  })

  it('logs out so the token stops working', async () => {
    const { token } = await login('Đi')
    expect((await post('/auth/logout', {}, token)).status).toBe(200)
    expect((await get('/api/me', token)).status).toBe(401)
  })
})

describe('data routes', () => {
  it('serves empty stats, history and a leaderboard for a new user', async () => {
    const { token, user } = await login('Mới')
    const stats = await (await get('/api/me/stats', token)).json()
    expect(stats).toMatchObject({ played: 0, won: 0, coins: 0, streak: 0 })
    expect(stats.byRole).toHaveLength(3)
    expect(await (await get('/api/me/matches', token)).json()).toEqual([])
    const board = await (await get('/api/leaderboard')).json()
    expect(board.rows.some((r: any) => r.userId === user.id)).toBe(true)
  })

  it('hides a match summary from a non-participant', async () => {
    const { token } = await login('Ngoài')
    expect((await get('/api/matches/does-not-exist', token)).status).toBe(404)
  })
})

describe('auth mode and leaderboard rank', () => {
  it('lets a guest sign in under google mode too', async () => {
    process.env.AUTH_MODE = 'google'
    const res = await post('/auth/guest', { displayName: 'Khách' })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.user.displayName).toBe('Khách')
    expect(typeof body.token).toBe('string')
  })

  it('still refuses a google login under guest mode', async () => {
    process.env.AUTH_MODE = 'guest'
    expect((await post('/auth/google', { idToken: 'x' })).status).toBe(404)
  })

  it('puts createdAt on the user payload so the profile can show a join date', async () => {
    const { token } = await login('Ai đó')
    const me = await (await get('/api/me', token)).json()
    expect(typeof me.createdAt).toBe('number')
    expect(me.createdAt).toBeGreaterThan(0)
  })

  it('returns the leaderboard as rows plus my own row', async () => {
    const { token } = await login('Tôi')
    const board = await (await get('/api/leaderboard', token)).json()
    expect(Array.isArray(board.rows)).toBe(true)
    expect(board.me?.rank).toBe(1) // only player, so rank 1
  })

  it('omits me for an unauthenticated request', async () => {
    const board = await (await get('/api/leaderboard')).json()
    expect(board.me).toBeUndefined()
  })
})

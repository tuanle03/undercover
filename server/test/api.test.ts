import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import type { AddressInfo } from 'node:net'
import { createApp } from '../src/index'
import { addCoins, createDevUser, recordMatch, type MatchRecord } from '../src/store'
import { DEFAULT_SETTINGS } from '../../shared/types'

const { http, db } = createApp()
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

describe('replay view', () => {
  const matchId = 'replay-match'
  let token = '', tokenA = '', tokenB = ''

  beforeAll(async () => {
    const a = await login('Người A')
    const b = await login('Người B')
    token = tokenA = a.token
    tokenB = b.token
    const seats = [
      { userId: a.user.id, nickname: 'Người A', avatarIdx: 0, role: 'civilian' as const, word: 'phở', survived: true },
      { userId: b.user.id, nickname: 'Người B', avatarIdx: 1, role: 'undercover' as const, word: 'bún', survived: false },
    ]
    recordMatch(db, {
      id: matchId, roomCode: 'ABCD', startedAt: 0, endedAt: 5_000,
      winner: 'civilian', winReason: 'exposed', rounds: 1, settings: DEFAULT_SETTINGS,
      summary: {
        players: seats,
        rounds: [{
          round: 1, clues: [{ userId: a.user.id, text: 'nóng' }],
          votes: [{ voterId: a.user.id, target: b.user.id }],
          counts: { [b.user.id]: 1 }, eliminatedId: b.user.id, revealedRole: 'undercover',
        }],
      },
      players: [
        { ...seats[0], won: true, coins: 12 },
        { ...seats[1], won: false, coins: 0 },
      ],
    })
  })

  it('returns the header facts a replay needs, not just the summary', async () => {
    const view = await (await get(`/api/matches/${matchId}`, token)).json()
    expect(view.roomCode).toBe('ABCD')
    expect(view.winner).toBe('civilian')
    expect(view.me.won).toBe(true)
    expect(typeof view.me.coins).toBe('number')
    expect(view.summary.rounds.length).toBeGreaterThan(0)
  })

  it('still refuses a match the requester did not play', async () => {
    const other = await login('Somebody Else')
    expect((await get(`/api/matches/${matchId}`, other.token)).status).toBe(404)
  })

  it('gives each player their own seat in me', async () => {
    // two players in one match: each sees their own role, word, won and coins
    const a = await (await get(`/api/matches/${matchId}`, tokenA)).json()
    const b = await (await get(`/api/matches/${matchId}`, tokenB)).json()
    expect(a.me.role).not.toBe(b.me.role)
    expect(a.me.won).not.toBe(b.me.won)
    expect(a.me.word).toBe('phở')
    expect(b.me.word).toBe('bún')
    expect(a.me.coins).toBe(12)
    expect(b.me.coins).toBe(0)
  })

  it('carries the reason the match ended', async () => {
    const view = await (await get(`/api/matches/${matchId}`, token)).json()
    expect(view.winReason).toBe('exposed')
  })
})

describe('auth mode and leaderboard rank', () => {
  it('lets a guest sign in under google mode too', async () => {
    const savedMode = process.env.AUTH_MODE
    process.env.AUTH_MODE = 'google'
    try {
      const res = await post('/auth/guest', { displayName: 'Khách' })
      expect(res.status).toBe(200)
      const body = await res.json()
      expect(body.user.displayName).toBe('Khách')
      expect(typeof body.token).toBe('string')
    } finally {
      process.env.AUTH_MODE = savedMode
    }
  })

  it('still refuses a google login under guest mode', async () => {
    const savedMode = process.env.AUTH_MODE
    process.env.AUTH_MODE = 'guest'
    try {
      expect((await post('/auth/google', { idToken: 'x' })).status).toBe(404)
    } finally {
      process.env.AUTH_MODE = savedMode
    }
  })

  it('puts createdAt on the user payload so the profile can show a join date', async () => {
    const { token } = await login('Ai đó')
    const me = await (await get('/api/me', token)).json()
    expect(typeof me.createdAt).toBe('number')
    expect(me.createdAt).toBeGreaterThan(0)
  })

  it('returns the leaderboard as rows plus my own row', async () => {
    const { token, user } = await login('Tôi')
    const board = await (await get('/api/leaderboard', token)).json()
    expect(Array.isArray(board.rows)).toBe(true)
    // The shared test db already has other zero-coin accounts, so rank 1
    // isn't guaranteed — assert it agrees with the list position instead.
    const idx = board.rows.findIndex((r: any) => r.userId === user.id)
    expect(idx).toBeGreaterThanOrEqual(0)
    expect(board.me?.rank).toBe(idx + 1)
  })

  it('omits me for an unauthenticated request', async () => {
    const board = await (await get('/api/leaderboard')).json()
    expect(board.me).toBeUndefined()
  })

  it('reports real totals for the pinned row when the player is outside the top 50', async () => {
    const { token, user } = await login('Ẩn')
    const rec: MatchRecord = {
      id: 'hidden-row-match', roomCode: 'ABCD', startedAt: 0, endedAt: 1,
      winner: 'civilian', rounds: 1, settings: DEFAULT_SETTINGS,
      summary: {
        players: [{ userId: user.id, nickname: 'Ẩn', avatarIdx: 0, role: 'civilian', word: 'phở', survived: true }],
        rounds: [],
      },
      players: [{ userId: user.id, nickname: 'Ẩn', avatarIdx: 0, role: 'civilian', word: 'phở', survived: true, won: true, coins: 10 }],
    }
    recordMatch(db, rec)
    // 50 richer accounts fill the visible list and push this one out of it.
    for (let i = 0; i < 50; i++) addCoins(db, createDevUser(db, `Rich${i}`).id, 999)

    const board = await (await get('/api/leaderboard', token)).json()
    expect(board.rows.some((r: any) => r.userId === user.id)).toBe(false)
    expect(board.me.played).toBe(1)
    expect(board.me.wins).toBe(1)
  })
})

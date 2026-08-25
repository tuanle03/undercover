import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { io as connect, type Socket } from 'socket.io-client'
import type { AddressInfo } from 'node:net'
import { createApp } from '../src/index'
import { getUserMatches, getUserStats } from '../src/store'
import type { ClientRoomState } from '../../shared/types'

const { http, db } = createApp()
let base = ''
beforeAll(async () => {
  await new Promise<void>((r) => http.listen(0, r))
  base = `http://localhost:${(http.address() as AddressInfo).port}`
})
afterAll(() => http.close())

const login = async (name: string) => {
  const r = await fetch(base + '/auth/dev', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ displayName: name }),
  })
  return (await r.json()) as { token: string; user: { id: string; displayName: string } }
}

const open = (session?: string): Promise<Socket> =>
  new Promise((res) => {
    const s = connect(base, { auth: session ? { session } : {} })
    s.on('connect', () => res(s))
  })

const ask = <T = any>(s: Socket, ev: string, p: unknown = {}): Promise<T> =>
  new Promise((res) => s.emit(ev, p, res))

describe('socket sessions', () => {
  it('seats a player under the name on their account, not the payload', async () => {
    const { token } = await login('Tên Thật')
    const s = await open(token)
    const state = new Promise<ClientRoomState>((r) => s.on('room:state', r))
    const ack = await ask(s, 'room:create', { nickname: 'Tên Giả', avatarIdx: 0 })
    expect(ack.ok).toBe(true)
    expect((await state).players[0].nickname).toBe('Tên Thật')
    s.close()
  })

  it('refuses a second seat for the same account in one room', async () => {
    const { token } = await login('Nhân Bản')
    const a = await open(token)
    const created = await ask(a, 'room:create', { nickname: 'x', avatarIdx: 0 })
    const b = await open(token)
    const joined = await ask(b, 'room:join', { code: created.code, nickname: 'x', avatarIdx: 1 })
    expect(joined).toEqual({ ok: false, error: 'ALREADY_IN_ROOM' })
    a.close()
    b.close()
  })
})

describe('recording a finished match', () => {
  it('stores the match and pays coins to every account', async () => {
    // 2+ char names: single letters normalize to the shared 'Player' fallback
    // (store.ts normalizeName) and would collide on the room's nickname check.
    const users = await Promise.all(['Ann', 'Ben', 'Cam', 'Dee'].map((n) => login(n)))
    const socks = await Promise.all(users.map((u) => open(u.token)))
    const states = socks.map(() => ({ last: null as ClientRoomState | null }))
    socks.forEach((s, i) => s.on('room:state', (st: ClientRoomState) => (states[i].last = st)))

    const created = await ask(socks[0], 'room:create', { nickname: 'A', avatarIdx: 0 })
    for (const s of socks.slice(1)) {
      expect((await ask(s, 'room:join', { code: created.code, nickname: 'x', avatarIdx: 0 })).ok).toBe(true)
    }
    await ask(socks[0], 'lobby:updateSettings', {
      undercovers: 1, mrWhites: 0, revealSecs: 3, describeSecs: 10,
      discussionSecs: 30, votingSecs: 15, resultSecs: 5,
    })
    for (const s of socks) await ask(s, 'lobby:ready', { ready: true })
    expect((await ask(socks[0], 'lobby:start')).ok).toBe(true)

    // play: describe, force the vote, everyone votes the undercover out
    const until = async (fn: () => boolean) => {
      for (let i = 0; i < 200 && !fn(); i++) await new Promise((r) => setTimeout(r, 50))
      expect(fn()).toBe(true)
    }
    await until(() => states[0].last?.phase === 'describing')
    while (states[0].last?.phase === 'describing') {
      const st = states[0].last!
      const turnId = st.turnOrder![st.turnIndex!]
      const idx = states.findIndex((x) => x.last?.you.id === turnId)
      await ask(socks[idx], 'describe:submit', { text: 'gợi ý' })
      await new Promise((r) => setTimeout(r, 30))
    }
    await until(() => states[0].last?.phase === 'discussion')
    await ask(socks[0], 'game:forceVoting')
    await until(() => states[0].last?.phase === 'voting')
    // own role is hidden while alive (only word is visible) — the undercover is
    // whoever holds the minority word among the four
    const words = states.map((s) => s.last!.you.word!)
    const counts = new Map<string, number>()
    for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1)
    const badWord = [...counts.entries()].find(([, n]) => n === 1)![0]
    const badIdx = words.findIndex((w) => w === badWord)
    const badId = states[badIdx].last!.you.id
    // the accused can't vote for themself (NO_SELF_VOTE), so they skip while
    // the rest vote them out — otherwise the round would need the full
    // votingSecs timer instead of completing as soon as everyone has voted
    for (let i = 0; i < socks.length; i++) {
      await ask(socks[i], 'vote:cast', { target: i === badIdx ? 'skip' : badId })
    }
    await until(() => states[0].last?.phase === 'game_over')

    const goodIdx = badIdx === 0 ? 1 : 0
    await until(() => getUserMatches(db, users[goodIdx].user.id).length === 1)
    const rows = getUserMatches(db, users[goodIdx].user.id)
    expect(rows[0].won).toBe(true)
    expect(rows[0].coins).toBeGreaterThanOrEqual(30)
    const stats = getUserStats(db, users[goodIdx].user.id)
    expect(stats.played).toBe(1)
    expect(stats.coins).toBe(rows[0].coins)
    for (const s of socks) s.close()
  }, 30_000)
})

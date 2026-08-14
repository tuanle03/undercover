import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { io as connect, type Socket } from 'socket.io-client'
import type { AddressInfo } from 'node:net'
import { createApp } from '../src/index'

let http: ReturnType<typeof createApp>['http']
let url: string
const sockets: Socket[] = []

beforeAll(async () => {
  const parts = createApp()
  http = parts.http
  await new Promise<void>((r) => http.listen(0, r))
  url = `http://localhost:${(http.address() as AddressInfo).port}`
})
afterAll(() => {
  sockets.forEach((s) => s.close())
  http.close()
})

const client = (): Socket => {
  const s = connect(url, { forceNew: true })
  sockets.push(s)
  return s
}
const emit = <T>(s: Socket, event: string, payload: object): Promise<T & { ok: boolean; error?: string }> =>
  new Promise((resolve, reject) =>
    s.timeout(3000).emit(event, payload, (err: unknown, res: any) => (err ? reject(err) : resolve(res))),
  )
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe('chat:react', () => {
  it('toggles reactions, broadcasts, whitelists emoji, 🍅 throws a tomato', async () => {
    const host = client()
    const created = await emit<{ code: string; playerId: string }>(host, 'room:create', {
      nickname: 'Host',
      avatarIdx: 0,
    })
    const others = [1, 2, 3].map(() => client())
    const joins: { playerId: string }[] = []
    for (const [i, s] of others.entries()) {
      joins.push(await emit<{ playerId: string }>(s, 'room:join', { code: created.code, nickname: `P${i}`, avatarIdx: i }))
    }
    for (const s of [host, ...others]) await emit(s, 'lobby:ready', { ready: true })
    await emit(host, 'lobby:updateSettings', { mrWhites: 0, revealSecs: 3, describeSecs: 10, discussionSecs: 60 })

    // get past describing quickly: everyone submits on their turn
    let phase = ''
    host.on('room:state', (st: any) => (phase = st.phase))
    const states = new Map<Socket, any>()
    for (const s of [host, ...others]) s.on('room:state', (st: any) => states.set(s, st))
    await emit(host, 'lobby:start', {})
    await wait(3300) // reveal -> describing
    for (let turn = 0; turn < 4; turn++) {
      for (const s of [host, ...others]) {
        const st = states.get(s)
        if (st?.phase === 'describing' && st.turnOrder?.[st.turnIndex] === st.you.id) {
          await emit(s, 'describe:submit', { text: `clue ${turn}` })
          await wait(300)
        }
      }
      await wait(150)
    }
    await wait(300)
    expect(phase).toBe('discussion')

    // host sends a message, P0 reacts
    const gotMsg = new Promise<any>((r) => host.once('chat:message', r))
    await emit(host, 'chat:send', { text: 'hello agents' })
    const msg = await gotMsg

    const reactSeen = Promise.all(
      [host, ...others].map((s) => new Promise<any>((r) => s.once('chat:react', r))),
    )
    const ok = await emit(others[0], 'chat:react', { messageId: msg.id, emoji: '😂' })
    expect(ok.ok).toBe(true)
    for (const e of await reactSeen) {
      expect(e).toEqual({ messageId: msg.id, emoji: '😂', playerId: joins[0].playerId, on: true })
    }

    // toggle off (after the 400ms react throttle)
    await wait(450)
    const offSeen = new Promise<any>((r) => host.once('chat:react', r))
    const off = await emit(others[0], 'chat:react', { messageId: msg.id, emoji: '😂' })
    expect(off.ok).toBe(true)
    expect((await offSeen).on).toBe(false)

    // whitelist: unknown emoji rejected
    const bad = await emit(others[1], 'chat:react', { messageId: msg.id, emoji: '💣' })
    expect(bad.ok).toBe(false)
    expect(bad.error).toBe('INVALID_ITEM')

    // rate limit: back-to-back reaction from same socket rejected
    await emit(others[2], 'chat:react', { messageId: msg.id, emoji: '🔥' })
    const spam = await emit(others[2], 'chat:react', { messageId: msg.id, emoji: '❤️' })
    expect(spam.ok).toBe(false)
    expect(spam.error).toBe('RATE_LIMIT')

    // 🍅 also arcs a tomato at the author
    await wait(450)
    const throwSeen = new Promise<any>((r) => host.once('throw:event', r))
    const tomato = await emit(others[1], 'chat:react', { messageId: msg.id, emoji: '🍅' })
    expect(tomato.ok).toBe(true)
    const tev = await throwSeen
    expect(tev).toEqual({ fromId: joins[1].playerId, targetId: created.playerId, item: 'tomato' })

    // unknown message rejected
    await wait(450)
    const ghost = await emit(others[0], 'chat:react', { messageId: 'nope', emoji: '😂' })
    expect(ghost.ok).toBe(false)
    expect(ghost.error).toBe('INVALID_TARGET')
  }, 30000)
})

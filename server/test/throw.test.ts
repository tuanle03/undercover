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

describe('throw:item', () => {
  it('works in the lobby, broadcasts in game, cooldown blocks spam, self-throw rejected', async () => {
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

    // the lobby is a living room: comedy is allowed there too. Fired from a
    // spare socket so it cannot eat the host's cooldown for the in-game case.
    const lobbyThrow = await emit(others[2], 'throw:item', { targetId: joins[0].playerId, item: 'egg' })
    expect(lobbyThrow.ok).toBe(true)
    // ...but the item whitelist still holds there
    const lobbyJunk = await emit(others[1], 'throw:item', { targetId: joins[0].playerId, item: 'rock' })
    expect(lobbyJunk.ok).toBe(false)

    for (const s of [host, ...others]) await emit(s, 'lobby:ready', { ready: true })
    await emit(host, 'lobby:updateSettings', { mrWhites: 0, revealSecs: 3 })
    await emit(host, 'lobby:start', {})
    await new Promise((r) => setTimeout(r, 300)) // in reveal phase now; also clears the 250ms throw:item:any floor

    // everyone (incl. sender) receives the event
    const received = Promise.all(
      [host, ...others].map(
        (s) => new Promise<any>((r) => s.once('throw:event', r)),
      ),
    )
    const ok = await emit(host, 'throw:item', { targetId: joins[0].playerId, item: 'tomato' })
    expect(ok.ok).toBe(true)
    const events = await received
    for (const e of events) {
      expect(e).toEqual({ fromId: created.playerId, targetId: joins[0].playerId, item: 'tomato' })
    }

    // cooldown: immediate second throw rejected
    const spam = await emit(host, 'throw:item', { targetId: joins[0].playerId, item: 'rock' })
    expect(spam.ok).toBe(false)

    // self-throw rejected (different socket, no cooldown interference)
    const self = await emit(others[0], 'throw:item', { targetId: joins[0].playerId, item: 'egg' })
    expect(self.ok).toBe(false)

    // bad item rejected
    const bad = await emit(others[1], 'throw:item', { targetId: created.playerId, item: 'chair' })
    expect(bad.ok).toBe(false)
  }, 20000)

  it('rate-limits back-to-back malformed spam even before validation', async () => {
    const host = client()
    const created = await emit<{ code: string; playerId: string }>(host, 'room:create', {
      nickname: 'Host',
      avatarIdx: 0,
    })
    const other = client()
    const joined = await emit<{ playerId: string }>(other, 'room:join', { code: created.code, nickname: 'P1', avatarIdx: 1 })

    for (const s of [host, other]) await emit(s, 'lobby:ready', { ready: true })
    await emit(host, 'lobby:updateSettings', { mrWhites: 0, revealSecs: 3 })
    await emit(host, 'lobby:start', {})
    await new Promise((r) => setTimeout(r, 100)) // in reveal phase now

    const first = await emit(host, 'throw:item', { targetId: joined.playerId, item: 'chair' })
    expect(first.ok).toBe(false)
    const second = await emit(host, 'throw:item', { targetId: joined.playerId, item: 'chair' })
    expect(second.ok).toBe(false)
    expect(second.error).toBe('RATE_LIMIT')
  }, 20000)
})

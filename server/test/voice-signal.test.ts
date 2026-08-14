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

describe('voice signalling', () => {
  it('relays to the named peer only, and mic state reaches snapshots', async () => {
    const a = client()
    const created = await emit<{ code: string; playerId: string }>(a, 'room:create', {
      nickname: 'A',
      avatarIdx: 0,
    })
    const b = client()
    const bJoin = await emit<{ playerId: string }>(b, 'room:join', {
      code: created.code,
      nickname: 'B',
      avatarIdx: 1,
    })
    const c = client()
    await emit(c, 'room:join', { code: created.code, nickname: 'C', avatarIdx: 2 })

    // B receives; C must not
    const bGot = new Promise<any>((r) => b.once('voice:signal', r))
    let cGot = false
    c.once('voice:signal', () => (cGot = true))
    a.emit('voice:signal', { to: bJoin.playerId, kind: 'offer', data: { sdp: 'x' } })
    const payload = await bGot
    expect(payload).toEqual({ from: created.playerId, kind: 'offer', data: { sdp: 'x' } })
    await new Promise((r) => setTimeout(r, 100))
    expect(cGot).toBe(false)

    // unknown recipient and self-send are dropped silently (no crash, nothing delivered)
    let aGot = false
    a.once('voice:signal', () => (aGot = true))
    a.emit('voice:signal', { to: 'nobody', kind: 'ice', data: {} })
    a.emit('voice:signal', { to: created.playerId, kind: 'ice', data: {} })
    await new Promise((r) => setTimeout(r, 100))
    expect(aGot).toBe(false)

    // mic state flows into the snapshot
    const micSeen = new Promise<any>((r) =>
      b.on('room:state', (st: any) => {
        if (st.players.find((p: any) => p.id === created.playerId)?.micOn) r(st)
      }),
    )
    const ack = await emit(a, 'voice:mic', { on: true })
    expect(ack.ok).toBe(true)
    await micSeen
  }, 20000)

  it('lets a normal ICE burst through and drops only beyond the ceiling', async () => {
    const a = client()
    const created = await emit<{ code: string; playerId: string }>(a, 'room:create', {
      nickname: 'A2',
      avatarIdx: 0,
    })
    const b = client()
    const bJoin = await emit<{ playerId: string }>(b, 'room:join', {
      code: created.code,
      nickname: 'B2',
      avatarIdx: 1,
    })

    let received = 0
    b.on('voice:signal', () => received++)
    for (let i = 0; i < 30; i++) {
      a.emit('voice:signal', { to: bJoin.playerId, kind: 'ice', data: { i } })
    }
    await new Promise((r) => setTimeout(r, 300))
    expect(received).toBe(30) // a normal burst is never shaped

    for (let i = 0; i < 400; i++) {
      a.emit('voice:signal', { to: bJoin.playerId, kind: 'ice', data: { i } })
    }
    await new Promise((r) => setTimeout(r, 300))
    expect(received).toBeLessThan(430) // the ceiling clamped the flood
    expect(received).toBeGreaterThanOrEqual(200) // but it is generous
  }, 20000)
})

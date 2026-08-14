import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { io as connect, type Socket } from 'socket.io-client'
import type { AddressInfo } from 'node:net'
import { createApp } from '../src/index'
import type { ClientRoomState } from '../../shared/types'

let http: ReturnType<typeof createApp>['http']
let rooms: ReturnType<typeof createApp>['rooms']
let url: string
const sockets: Socket[] = []

beforeAll(async () => {
  const parts = createApp()
  http = parts.http
  rooms = parts.rooms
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
const nextState = (s: Socket, pred: (st: ClientRoomState) => boolean): Promise<ClientRoomState> =>
  new Promise((resolve) => {
    const h = (st: ClientRoomState) => {
      if (pred(st)) {
        s.off('room:state', h)
        resolve(st)
      }
    }
    s.on('room:state', h)
  })

describe('describe:submit over sockets', () => {
  it('accepts the current player and rejects everyone else', async () => {
    const host = client()
    const created = await emit<{ code: string; playerId: string }>(host, 'room:create', {
      nickname: 'Host',
      avatarIdx: 0,
    })
    const others = [1, 2, 3].map(() => client())
    const joins: { playerId: string }[] = []
    for (const [i, s] of others.entries()) {
      joins.push(
        await emit<{ playerId: string }>(s, 'room:join', {
          code: created.code,
          nickname: `P${i}`,
          avatarIdx: i + 1,
        }),
      )
    }
    for (const s of [host, ...others]) await emit(s, 'lobby:ready', { ready: true })
    await emit(host, 'lobby:updateSettings', { mrWhites: 0, revealSecs: 3, describeSecs: 60 })

    const describing = nextState(host, (st) => st.phase === 'describing')
    await emit(host, 'lobby:start', {})
    const st = await describing
    expect(st.turnOrder).toHaveLength(4)
    expect(st.turnIndex).toBe(0)

    const all = [
      { socket: host, id: created.playerId },
      ...others.map((s, i) => ({ socket: s, id: joins[i].playerId })),
    ]
    const currentId = st.turnOrder![0]
    const wrong = all.find((p) => p.id !== currentId)!
    const wrongAck = await emit(wrong.socket, 'describe:submit', { text: 'chen ngang' })
    expect(wrongAck.ok).toBe(false)
    expect(wrongAck.error).toBe('NOT_YOUR_TURN')
    expect(rooms.get(created.code)!.turnIndex).toBe(0)

    const right = all.find((p) => p.id === currentId)!
    const advanced = nextState(host, (s2) => s2.turnIndex === 1)
    const okAck = await emit(right.socket, 'describe:submit', { text: 'Nó ăn được' })
    expect(okAck.ok).toBe(true)
    const after = await advanced
    expect(after.descriptions?.[currentId]).toBe('Nó ăn được')
  }, 25000)
})

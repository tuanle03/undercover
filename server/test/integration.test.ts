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
  const appParts = createApp()
  http = appParts.http
  rooms = appParts.rooms
  await new Promise<void>((r) => http.listen(0, r))
  url = `http://localhost:${(http.address() as AddressInfo).port}`
})
afterAll(() => {
  sockets.forEach((s) => s.close())
  http.close()
})

function client(auth: object = {}): Socket {
  const s = connect(url, { auth, forceNew: true })
  sockets.push(s)
  return s
}
const emit = <T>(s: Socket, event: string, payload: object): Promise<T> =>
  new Promise((resolve, reject) =>
    s.timeout(3000).emit(event, payload, (err: unknown, res: any) =>
      err || !res?.ok ? reject(new Error(res?.error ?? String(err))) : resolve(res),
    ),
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

describe('full game over sockets', () => {
  it('create, join, start, chat, vote, reconnect', async () => {
    const host = client()
    const created = await emit<{ code: string; playerId: string }>(host, 'room:create', {
      nickname: 'Host',
      avatarIdx: 0,
    })
    expect(created.code).toMatch(/^[A-Z]{4}$/)

    const others = [1, 2, 3, 4].map(() => client())
    const joins = await Promise.all(
      others.map((s, i) =>
        emit<{ playerId: string }>(s, 'room:join', { code: created.code, nickname: `P${i}`, avatarIdx: i }),
      ),
    )

    await Promise.all([host, ...others].map((s) => emit(s, 'lobby:ready', { ready: true })))
    await emit(host, 'lobby:updateSettings', { revealSecs: 3, votingSecs: 15, resultSecs: 5 })

    const revealSeen = nextState(host, (st) => st.phase === 'reveal')
    await emit(host, 'lobby:start', {})
    const reveal = await revealSeen
    expect(reveal.you.word !== undefined || reveal.you.role === 'mrwhite').toBe(true)
    expect(JSON.stringify(reveal.players)).not.toMatch(/role|word/)

    // reveal -> describing once revealSecs elapses server-side (real timer)
    const describingSeen = nextState(host, (st) => st.phase === 'describing')
    await describingSeen

    // walk the shuffled turn order directly on the server-side Room (the
    // describe:submit socket handler exists and is covered by
    // describe-socket.test.ts; driving the room directly here just avoids a
    // socket round trip per turn) then wait for discussion once every living
    // player has described
    const discussionSeen = nextState(host, (st) => st.phase === 'discussion')
    const room = rooms.get(created.code)!
    for (let i = 0; i < 20 && room.phase === 'describing'; i++) {
      room.submitDescription(room.turnOrder[room.turnIndex], 'x')
    }
    await discussionSeen

    // chat broadcast + spectator/typing paths
    const chatSeen = new Promise<void>((r) =>
      others[0].on('chat:message', (m) => m.text === 'hello' && r()),
    )
    await emit(host, 'chat:send', { text: 'hello' })
    await chatSeen

    // host forces voting; everyone votes skip -> result -> next round discussion
    const votingSeen = nextState(host, (st) => st.phase === 'voting')
    await emit(host, 'game:forceVoting', {})
    await votingSeen
    const resultSeen = nextState(host, (st) => st.phase === 'result')
    await Promise.all([host, ...others].map((s) => emit(s, 'vote:cast', { target: 'skip' })))
    const result = await resultSeen
    expect(result.lastResult!.eliminatedId).toBeNull()

    // reconnect: drop P0's socket, resume with auth, expect snapshot + chat history
    others[0].close()
    const resumed = client({ playerId: joins[0].playerId, roomCode: created.code })
    const statePromise = new Promise<ClientRoomState>((r) => resumed.once('room:state', r))
    const historyPromise = new Promise<any[]>((r) => resumed.once('chat:history', r))
    const st = await statePromise
    expect(st.you.id).toBe(joins[0].playerId)
    const history = await historyPromise
    expect(history.some((m) => m.text === 'hello')).toBe(true)
  }, 30000)

  it('ignores a belated disconnect from a stale (already-replaced) socket', async () => {
    const host = client()
    const created = await emit<{ code: string; playerId: string }>(host, 'room:create', {
      nickname: 'H2',
      avatarIdx: 0,
    })
    const oldSocket = client()
    const joined = await emit<{ playerId: string }>(oldSocket, 'room:join', {
      code: created.code,
      nickname: 'P1b',
      avatarIdx: 1,
    })

    // resume the same player on a NEW socket WITHOUT closing the old one first
    const resumed = client({ playerId: joined.playerId, roomCode: created.code })
    await new Promise<ClientRoomState>((r) => resumed.once('room:state', r))

    // observe from host (stays connected throughout, so it sees every broadcast —
    // a disconnected player is skipped by broadcastState entirely, so watching the
    // resumed socket for its own state would just hang instead of failing cleanly)
    const nextOnHost = new Promise<ClientRoomState>((r) => host.once('room:state', r))
    oldSocket.close() // the now-stale socket dies after the session already resumed
    await emit(host, 'lobby:ready', { ready: true }) // forces a fresh broadcast to inspect
    const st = await nextOnHost
    const me = st.players.find((p) => p.id === joined.playerId)
    expect(me?.connected).toBe(true)
  }, 10000)

  it('joiner receives an initial room:state snapshot without any further action', async () => {
    const host = client()
    const created = await emit<{ code: string; playerId: string }>(host, 'room:create', {
      nickname: 'H3',
      avatarIdx: 0,
    })

    const joiner = client()
    // attach before emitting room:join so we can't miss a synchronous broadcast
    const statePromise = new Promise<ClientRoomState>((r) => joiner.once('room:state', r))
    const joined = await emit<{ playerId: string }>(joiner, 'room:join', {
      code: created.code,
      nickname: 'J1',
      avatarIdx: 1,
    })
    const st = await statePromise
    expect(st.players.some((p) => p.id === joined.playerId)).toBe(true)
  }, 5000)
})

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { Room, LOBBY_GRACE_MS, GAME_GRACE_MS } from '../src/room'

let sent: { playerId: string; event: string; payload: any }[]
let room: Room
let ids: string[]

function setup(n = 5, start = false) {
  sent = []
  room = new Room('ABCD', (playerId, event, payload) => sent.push({ playerId, event, payload }))
  ids = []
  for (let i = 0; i < n; i++) {
    const r = room.addPlayer(`P${i}`, i)
    if ('error' in r) throw new Error(r.error)
    ids.push(r.id)
    room.setReady(r.id, true)
  }
  if (start) {
    room.start(ids[0])
    vi.advanceTimersByTime(room.settings.revealSecs * 1000)
  }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('chat', () => {
  it('appends, broadcasts, caps at 200, rejects >300 chars and dead players', () => {
    setup(5, true)
    for (let i = 0; i < 20 && room.phase === 'describing'; i++) {
      room.submitDescription(room.turnOrder[room.turnIndex], 'x')
    }
    expect(room.phase).toBe('discussion')
    sent = []
    expect(room.addChat(ids[0], 'xin chào')).toBeNull()
    expect(room.chat.at(-1)!.text).toBe('xin chào')
    expect(sent.filter((s) => s.event === 'chat:message')).toHaveLength(5)
    expect(room.addChat(ids[0], 'x'.repeat(301))).toBeTruthy()
    expect(room.addChat(ids[0], '  ')).toBeTruthy()
    for (let i = 0; i < 250; i++) room.addChat(ids[i % 5], `m${i}`)
    expect(room.chat.length).toBeLessThanOrEqual(200)
  })

  it('spectators cannot chat', () => {
    setup(5, true)
    const p = room.players.get(ids[1])!
    p.alive = false
    expect(room.addChat(ids[1], 'hù')).toBeTruthy()
  })

  it('rejects chat during the describing phase', () => {
    setup(5, true)
    expect(room.phase).toBe('describing')
    expect(room.addChat(ids[0], 'hint mid-turn')).toBeTruthy()
  })
})

describe('disconnect grace', () => {
  it('lobby: removed after 30s, host migrates', () => {
    setup(3)
    room.disconnect(ids[0])
    expect(room.players.get(ids[0])!.connected).toBe(false)
    vi.advanceTimersByTime(LOBBY_GRACE_MS)
    expect(room.players.has(ids[0])).toBe(false)
    expect(room.players.get(ids[1])!.isHost).toBe(true)
  })

  it('reconnect within grace cancels removal', () => {
    setup(3)
    room.disconnect(ids[0])
    vi.advanceTimersByTime(LOBBY_GRACE_MS - 1000)
    expect(room.reconnect(ids[0])).toBe(true)
    vi.advanceTimersByTime(LOBBY_GRACE_MS)
    expect(room.players.has(ids[0])).toBe(true)
  })

  it('in-game: eliminated after 2min, stays in room as spectator, win check runs', () => {
    setup(5, true)
    room.disconnect(ids[1])
    vi.advanceTimersByTime(GAME_GRACE_MS)
    const p = room.players.get(ids[1])!
    expect(p.alive).toBe(false)
    expect(room.players.has(ids[1])).toBe(true)
    expect(room.chat.some((m) => m.playerId === 'system')).toBe(true)
  })

  it('mid-vote elimination clears votes targeting the player', () => {
    setup(5, true)
    for (let i = 0; i < 20 && room.phase === 'describing'; i++) {
      room.submitDescription(room.turnOrder[room.turnIndex], 'x')
    }
    room.forceVoting(ids[0])
    room.castVote(ids[0], ids[1])
    room.disconnect(ids[1])
    vi.advanceTimersByTime(GAME_GRACE_MS)
    expect(room.players.get(ids[0])!.vote).toBeNull()
  })

  it('disconnected alive player does not block early exit and is tallied as skip', () => {
    setup(5, true)
    for (let i = 0; i < 20 && room.phase === 'describing'; i++) {
      room.submitDescription(room.turnOrder[room.turnIndex], 'x')
    }
    room.forceVoting(ids[0])
    room.disconnect(ids[1])
    for (const id of [ids[0], ids[2], ids[3], ids[4]]) room.castVote(id, 'skip')
    // 4 of 5 connected alive voted; disconnected P1 never votes but doesn't block
    // the early exit -> phase leaves 'voting' immediately, no timer advance needed
    expect(room.phase).toBe('result')
    expect(room.lastResult!.votes.find((v) => v.voterId === ids[1])?.target).toBe('skip')
  })
})

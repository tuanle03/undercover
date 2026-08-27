import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { Room } from '../src/room'

let room: Room
let ids: string[]

function setup(n = 5) {
  room = new Room('ABCD', () => {})
  ids = []
  for (let i = 0; i < n; i++) {
    const r = room.addPlayer(`P${i}`, i)
    if ('error' in r) throw new Error(r.error)
    ids.push(r.id)
    room.setReady(r.id, true)
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  setup()
})

afterEach(() => vi.useRealTimers())

describe('player scores', () => {
  it('awards the winning side and keeps accumulating across play again matches', () => {
    room.start(ids[0])
    const byId = new Map([...room.players.values()].map((p) => [p.id, p]))
    const winner = 'undercover'
    ;(room as any).gameOver(winner)

    expect(room.phase).toBe('game_over')
    expect(
      [...room.players.values()]
        .filter((player) => player.score === 1)
        .map((player) => player.role)
        .sort(),
    ).toEqual(['mrwhite', 'undercover'])
    expect([...room.players.values()].filter((player) => player.score === 0).every((player) => player.role === 'civilian')).toBe(true)

    expect(room.playAgain(ids[0])).toBeNull()
    const lobbySnapshot = room.snapshotFor(ids[1])
    for (const publicPlayer of lobbySnapshot.players) {
      expect(publicPlayer.score).toBe(byId.get(publicPlayer.id)?.score)
    }

    for (const id of ids) room.setReady(id, true)
    room.start(ids[0])
    // scores from the previous match carry into the next one — the scoreboard is per-room, not per-match
    for (const player of room.players.values()) {
      expect(player.score).toBe(byId.get(player.id)?.score)
    }

    const before = new Map([...room.players.values()].map((p) => [p.id, p.score]))
    ;(room as any).gameOver('undercover')
    for (const player of room.players.values()) {
      const wonAgain = player.role === 'undercover' || player.role === 'mrwhite'
      expect(player.score).toBe(before.get(player.id)! + (wonAgain ? 1 : 0))
    }
  })

  it('lets the host start without toggling ready themselves', () => {
    const guests = ids.slice(1)
    for (const id of guests) room.setReady(id, false)
    room.setReady(ids[0], false)
    expect(room.start(ids[0])).toBe('NOT_ALL_READY')

    for (const id of guests) room.setReady(id, true)
    expect(room.start(ids[0])).toBeNull()
  })
})

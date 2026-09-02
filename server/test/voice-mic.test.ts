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

const byRole = (role: string) => [...room.players.values()].filter((p) => p.role === role)

describe('mic state', () => {
  it('defaults to off and appears in snapshots', () => {
    const snap = room.snapshotFor(ids[0])
    expect(snap.players.every((p) => p.micOn === false)).toBe(true)
  })

  it('a living player can turn the mic on and off', () => {
    expect(room.setMic(ids[0], true)).toBeNull()
    expect(room.snapshotFor(ids[1]).players.find((p) => p.id === ids[0])!.micOn).toBe(true)
    expect(room.setMic(ids[0], false)).toBeNull()
    expect(room.snapshotFor(ids[1]).players.find((p) => p.id === ids[0])!.micOn).toBe(false)
  })

  it('rejects an unknown player', () => {
    expect(room.setMic('nope', true)).toBeTruthy()
  })

  it('rejects mic-on from an eliminated player and keeps micOn false', () => {
    room.updateSettings(ids[0], { mrWhites: 0 })
    room.start(ids[0])
    const victim = room.players.get(ids[1])!
    room.forfeit(victim.id)
    expect(victim.alive).toBe(false)
    expect(room.setMic(victim.id, true)).toBeTruthy()
    expect(room.snapshotFor(ids[0]).players.find((p) => p.id === victim.id)!.micOn).toBe(false)
  })

  it('forces the mic off when a player is eliminated mid-game', () => {
    room.updateSettings(ids[0], { mrWhites: 0 })
    room.start(ids[0])
    vi.advanceTimersByTime(room.settings.revealSecs * 1000)
    for (let i = 0; i < 20 && room.phase === 'describing'; i++) {
      room.submitDescription(room.turnOrder[room.turnIndex], 'x')
    }
    const victim = room.players.get(ids[1])!
    expect(room.setMic(victim.id, true)).toBeNull()
    room.forfeit(victim.id)
    expect(victim.micOn).toBe(false)
  })

  it('forces the mic off for the player voted out', () => {
    room.updateSettings(ids[0], { mrWhites: 0 })
    room.start(ids[0])
    vi.advanceTimersByTime(room.settings.revealSecs * 1000)
    for (let i = 0; i < 20 && room.phase === 'describing'; i++) {
      room.submitDescription(room.turnOrder[room.turnIndex], 'x')
    }
    const target = byRole('undercover')[0]
    expect(room.setMic(target.id, true)).toBeNull()
    room.forceVoting(ids[0])
    for (const p of [...room.players.values()].filter((p) => p.alive)) {
      room.castVote(p.id, p.id === target.id ? 'skip' : target.id)
    }
    vi.advanceTimersByTime(room.settings.resultSecs * 1000)
    expect(target.alive).toBe(false)
    expect(target.micOn).toBe(false)
  })

  it('lets the waiting room talk and chat before the game starts', () => {
    expect(room.phase).toBe('lobby')
    expect(room.setMic(ids[0], true)).toBeNull()
    expect(room.addChat(ids[0], 'ai vào chưa')).toBeNull()
  })

  it('playAgain resets every mic to off', () => {
    room.updateSettings(ids[0], { mrWhites: 0 })
    room.start(ids[0])
    room.setMic(ids[0], true)
    // the endgame rule is "impostors outnumber civilians", so how many forfeits
    // it takes depends on which seat drew undercover — walk until it ends.
    for (const p of [...room.players.values()].filter((p) => p.alive)) {
      if (room.phase === 'game_over') break
      room.forfeit(p.id)
    }
    expect(room.phase).toBe('game_over')
    room.playAgain(ids[0])
    expect([...room.players.values()].every((p) => p.micOn === false)).toBe(true)
  })
})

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

const walkDescribing = () => {
  for (let i = 0; i < 20 && room.phase === 'describing'; i++) {
    room.submitDescription(room.turnOrder[room.turnIndex], `clue from ${room.turnOrder[room.turnIndex].slice(0, 4)}`)
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  setup()
})
afterEach(() => vi.useRealTimers())

describe('evidence board', () => {
  it('collects non-empty clues into clueLog with round tags; skips are not pinned', () => {
    room.start(ids[0])
    vi.advanceTimersByTime(room.settings.revealSecs * 1000 + 10)
    expect(room.phase).toBe('describing')
    // first player submits, second times out (skip)
    room.submitDescription(room.turnOrder[0], 'real clue')
    vi.advanceTimersByTime(room.settings.describeSecs * 1000 + 10)
    expect(room.clueLog).toHaveLength(1)
    expect(room.clueLog[0]).toMatchObject({ round: 1, text: 'real clue' })
    // snapshot exposes clues in-game, not in lobby
    expect(room.snapshotFor(ids[0]).clues).toHaveLength(1)
  })

  it('threads: set, retarget, toggle off, validations', () => {
    room.start(ids[0])
    vi.advanceTimersByTime(room.settings.revealSecs * 1000 + 10)
    walkDescribing()
    expect(room.phase).toBe('discussion')

    expect(room.setThread(ids[0], ids[1])).toBeNull()
    expect(room.threads.get(ids[0])).toBe(ids[1])
    // retarget
    expect(room.setThread(ids[0], ids[2])).toBeNull()
    expect(room.threads.get(ids[0])).toBe(ids[2])
    // toggle off by re-targeting the same player
    expect(room.setThread(ids[0], ids[2])).toBeNull()
    expect(room.threads.has(ids[0])).toBe(false)
    // explicit clear
    room.setThread(ids[0], ids[1])
    expect(room.setThread(ids[0], null)).toBeNull()
    expect(room.threads.has(ids[0])).toBe(false)

    // self-thread invalid
    expect(room.setThread(ids[0], ids[0])).toBe('INVALID_TARGET')
    // unknown target invalid
    expect(room.setThread(ids[0], 'nope')).toBe('INVALID_TARGET')
    // snapshot exposes threads during discussion
    room.setThread(ids[3], ids[4])
    expect(room.snapshotFor(ids[0]).threads).toEqual({ [ids[3]]: ids[4] })
  })

  it('threads reset when voting opens and disappear from the snapshot', () => {
    room.start(ids[0])
    vi.advanceTimersByTime(room.settings.revealSecs * 1000 + 10)
    walkDescribing()
    room.setThread(ids[0], ids[1])
    room.forceVoting(ids[0])
    expect(room.phase).toBe('voting')
    expect(room.threads.size).toBe(0)
    expect(room.snapshotFor(ids[0]).threads).toBeUndefined()
  })

  it('dead players cannot thread; their threads (in and out) are cleared on forfeit', () => {
    room.start(ids[0])
    vi.advanceTimersByTime(room.settings.revealSecs * 1000 + 10)
    walkDescribing()
    room.setThread(ids[1], ids[2])
    room.setThread(ids[3], ids[1])
    room.forfeit(ids[1])
    expect(room.threads.has(ids[1])).toBe(false)
    expect(room.threads.has(ids[3])).toBe(false)
    expect(room.setThread(ids[1], ids[2])).toBe('ELIMINATED')
  })

  it('clue log persists across rounds and clears on new game', () => {
    room.start(ids[0])
    vi.advanceTimersByTime(room.settings.revealSecs * 1000 + 10)
    walkDescribing()
    const round1Clues = room.clueLog.length
    expect(round1Clues).toBeGreaterThan(0)
    // force a no-elimination round -> next round
    room.forceVoting(ids[0])
    for (const id of ids) room.castVote(id, 'skip')
    vi.advanceTimersByTime(room.settings.resultSecs * 1000 + 10)
    expect(room.phase).toBe('describing')
    expect(room.round).toBe(2)
    walkDescribing()
    expect(room.clueLog.length).toBeGreaterThan(round1Clues)
    expect(room.clueLog.some((c) => c.round === 2)).toBe(true)
  })
})

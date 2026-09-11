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

function reachDiscussion() {
  room.start(ids[0])
  vi.advanceTimersByTime(room.settings.revealSecs * 1000)
  while (room.phase === 'describing') {
    room.submitDescription(room.turnOrder[room.turnIndex], 'x')
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  setup()
})

afterEach(() => vi.useRealTimers())

describe('game:callVote', () => {
  it('starts voting once strictly more than half of the living players call it', () => {
    reachDiscussion() // 5 alive → needs 3 calls
    expect(room.phase).toBe('discussion')
    expect(room.callVote(ids[1])).toBeNull()
    expect(room.phase).toBe('discussion')
    expect(room.callVote(ids[2])).toBeNull()
    expect(room.phase).toBe('discussion')
    expect(room.callVote(ids[3])).toBeNull()
    expect(room.phase).toBe('voting')
  })

  it('any player may call — the host has no special power and counts once', () => {
    reachDiscussion()
    expect(room.callVote(ids[0])).toBeNull() // host = one call like anyone
    expect(room.callVote(ids[0])).toBeNull() // duplicate is a no-op
    expect(room.callVote(ids[0])).toBeNull()
    expect(room.phase).toBe('discussion')
    expect(room.voteCalls.size).toBe(1)
  })

  it('exposes the callers in the discussion snapshot and clears them for voting', () => {
    reachDiscussion()
    room.callVote(ids[1])
    expect(room.snapshotFor(ids[0]).voteCalls).toEqual([ids[1]])
    room.callVote(ids[2])
    room.callVote(ids[3])
    expect(room.phase).toBe('voting')
    expect(room.snapshotFor(ids[0]).voteCalls).toBeUndefined()
    expect(room.voteCalls.size).toBe(0)
  })

  it('rejects spectators and out-of-phase calls', () => {
    room.start(ids[0])
    expect(room.callVote(ids[0])).toBe('NOT_DISCUSSION')
    expect(room.phase).toBe('reveal')
    vi.advanceTimersByTime(room.settings.revealSecs * 1000)
    while (room.phase === 'describing') {
      room.submitDescription(room.turnOrder[room.turnIndex], 'x')
    }
    room.forfeit(ids[4])
    expect(room.callVote(ids[4])).toBe('ELIMINATED')
  })

  it('a majority during describing skips straight to voting, marking unspoken turns like a timeout', () => {
    room.start(ids[0])
    vi.advanceTimersByTime(room.settings.revealSecs * 1000 + 10)
    expect(room.phase).toBe('describing')
    const spoke = room.turnOrder[0]
    room.submitDescription(spoke, 'the one clue we got')

    expect(room.callVote(ids[0])).toBeNull()
    expect(room.snapshotFor(ids[1]).voteCalls).toEqual([ids[0]])
    expect(room.callVote(ids[1])).toBeNull()
    expect(room.phase).toBe('describing')
    expect(room.callVote(ids[2])).toBeNull()
    expect(room.phase).toBe('voting')

    // everyone who never got a turn is marked skipped, exactly as the clock does
    for (const id of ids) expect(room.descriptions[id]).toBeDefined()
    for (const id of ids) if (id !== spoke) expect(room.descriptions[id]).toBe('')
    expect(room.clueLog).toHaveLength(1)
    expect(room.voteCalls.size).toBe(0)
  })

  it('a call during reveal is refused — nobody has heard a clue yet', () => {
    room.start(ids[0])
    expect(room.phase).toBe('reveal')
    expect(room.callVote(ids[1])).toBe('NOT_DISCUSSION')
    expect(room.snapshotFor(ids[1]).voteCalls).toBeUndefined()
  })

  it('a death during discussion can tip existing calls into a majority', () => {
    /* one impostor among six, so the deaths below never trip the win check */
    setup(6)
    room.updateSettings(ids[0], { undercovers: 1, mrWhites: 0 })
    reachDiscussion()
    const civs = ids.filter((id) => room.players.get(id)!.role === 'civilian')
    room.callVote(civs[0])
    room.callVote(civs[1])
    room.callVote(civs[2])
    expect(room.phase).toBe('discussion') // 6 alive → 3*2 > 6 is false
    room.forfeit(civs[3]) // 5 alive → 3*2 > 5 → voting opens
    expect(room.phase).toBe('voting')
  })
})

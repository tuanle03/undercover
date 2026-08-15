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
  it('host can end discussion early and move straight to voting', () => {
    reachDiscussion()
    expect(room.phase).toBe('discussion')
    expect(room.callVote(ids[0])).toBeNull()
    expect(room.phase).toBe('voting')
  })

  it('rejects non-host callers without changing the phase', () => {
    reachDiscussion()
    expect(room.callVote(ids[1])).toBe('ONLY_HOST')
    expect(room.phase).toBe('discussion')
  })

  it('rejects the host outside discussion without changing the phase', () => {
    room.start(ids[0])
    expect(room.callVote(ids[0])).toBe('NOT_DISCUSSION')
    expect(room.phase).toBe('reveal')
  })
})

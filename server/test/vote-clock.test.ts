import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { Room, VOTE_CLOCK_FLOOR } from '../src/room'

let room: Room
let ids: string[]

function reachVoting(n: number, votingSecs = 60) {
  room = new Room('CLCK', () => {})
  ids = []
  for (let i = 0; i < n; i++) {
    const r = room.addPlayer(`P${i}`, i)
    if ('error' in r) throw new Error(r.error)
    ids.push(r.id)
    room.setReady(r.id, true)
  }
  room.updateSettings(ids[0], { votingSecs })
  room.start(ids[0])
  vi.advanceTimersByTime(room.settings.revealSecs * 1000)
  while (room.phase === 'describing') room.submitDescription(room.turnOrder[room.turnIndex], 'x')
  room.forceVoting(ids[0])
}

/** Seconds left on the phase clock, rounded. */
const left = () => Math.round(((room.phaseEndsAt ?? 0) - Date.now()) / 1000)

/** Vote for anyone else who is still alive. */
function voteSomeoneElse(voterId: string) {
  const target = room.turnOrder.find((id) => id !== voterId && room.players.get(id)!.alive)!
  const err = room.castVote(voterId, target)
  if (err) throw new Error(err)
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('adaptive vote clock', () => {
  it('pulls the deadline in proportionally as ballots land', () => {
    reachVoting(6)
    expect(left()).toBe(60)
    vi.advanceTimersByTime(5000)
    expect(left()).toBe(55)

    for (let i = 0; i < 3; i++) voteSomeoneElse(ids[i])
    expect(left()).toBe(30) // 3 of 6 pending -> 60 * 3/6

    voteSomeoneElse(ids[3])
    expect(left()).toBe(20)
    voteSomeoneElse(ids[4])
    expect(left()).toBe(10) // 1 of 6 pending -> 60 * 1/6
  })

  it('never extends a clock that is already shorter', () => {
    reachVoting(6)
    vi.advanceTimersByTime(50_000)
    expect(left()).toBe(10)
    voteSomeoneElse(ids[0]) // cap would be 50s — must not push the deadline out
    expect(left()).toBe(10)
  })

  it('holds the floor and still ends the vote when it runs out', () => {
    reachVoting(10)
    for (let i = 0; i < 9; i++) voteSomeoneElse(ids[i])
    expect(left()).toBe(6) // 60 * 1/10
    vi.advanceTimersByTime(6000)
    expect(room.phase).toBe('result')
  })

  it('never shaves the clock below the floor', () => {
    reachVoting(10, 15)
    for (let i = 0; i < 9; i++) voteSomeoneElse(ids[i])
    expect(left()).toBe(VOTE_CLOCK_FLOOR) // 15 * 1/10 = 1.5 -> floored at 5
  })
})

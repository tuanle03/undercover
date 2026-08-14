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
    room.submitDescription(room.turnOrder[room.turnIndex], 'x')
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  setup()
})
afterEach(() => vi.useRealTimers())

describe('start', () => {
  it('rejects non-host and invalid settings', () => {
    expect(room.start(ids[1])).toBeTruthy()
    room.updateSettings(ids[0], {}) // defaults 1 UC + 1 MrW valid for 5
    expect(room.start(ids[0])).toBeNull()
  })

  it('assigns roles and words; mr white gets no word', () => {
    room.start(ids[0])
    const players = [...room.players.values()]
    expect(players.filter((p) => p.role === 'undercover')).toHaveLength(1)
    expect(players.filter((p) => p.role === 'mrwhite')).toHaveLength(1)
    const mrwhite = players.find((p) => p.role === 'mrwhite')!
    expect(mrwhite.word).toBeUndefined()
    const civ = players.find((p) => p.role === 'civilian')!
    const uc = players.find((p) => p.role === 'undercover')!
    expect(civ.word).toBeTruthy()
    expect(uc.word).toBeTruthy()
    expect(civ.word).not.toBe(uc.word)
    expect(room.phase).toBe('reveal')
    expect(room.round).toBe(1)
  })

  it('reveal auto-advances to discussion, then voting', () => {
    room.start(ids[0])
    vi.advanceTimersByTime(room.settings.revealSecs * 1000)
    expect(room.phase).toBe('describing')
    walkDescribing()
    expect(room.phase).toBe('discussion')
    vi.advanceTimersByTime(room.settings.discussionSecs * 1000)
    expect(room.phase).toBe('voting')
  })

  it('host can force voting during discussion', () => {
    room.start(ids[0])
    vi.advanceTimersByTime(room.settings.revealSecs * 1000)
    walkDescribing()
    expect(room.forceVoting(ids[1])).toBeTruthy()
    expect(room.forceVoting(ids[0])).toBeNull()
    expect(room.phase).toBe('voting')
  })
})

describe('voting', () => {
  beforeEach(() => {
    room.start(ids[0])
    vi.advanceTimersByTime(room.settings.revealSecs * 1000)
    walkDescribing()
    room.forceVoting(ids[0])
  })

  it('validates voter and target', () => {
    expect(room.castVote(ids[0], ids[0])).toBeTruthy() // self-vote
    expect(room.castVote(ids[0], 'nope')).toBeTruthy() // unknown target
    expect(room.castVote(ids[0], 'skip')).toBeNull()
    expect(room.castVote(ids[0], ids[1])).toBeNull() // change allowed
  })

  it('ends early when all alive have voted', () => {
    for (const id of ids) room.castVote(id, 'skip')
    expect(room.phase).not.toBe('voting')
  })

  it('fills non-voters with skip on timeout', () => {
    room.castVote(ids[0], ids[1])
    vi.advanceTimersByTime(room.settings.votingSecs * 1000)
    expect(room.phase).toBe('result')
    expect(room.lastResult!.votes).toHaveLength(5)
    expect(room.lastResult!.votes.filter((v) => v.target === 'skip')).toHaveLength(4)
  })
})

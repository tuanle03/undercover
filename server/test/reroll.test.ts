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

const wordsOf = () =>
  new Map([...room.players.values()].map((p) => [p.id, { role: p.role, word: p.word }]))

beforeEach(() => {
  vi.useFakeTimers()
  setup()
  room.start(ids[0])
})
afterEach(() => vi.useRealTimers())

describe('game:rerollWord', () => {
  it('host redraw keeps roles, changes words consistently, restarts the reveal timer', () => {
    const before = wordsOf()
    const endsBefore = room.phaseEndsAt!
    vi.advanceTimersByTime(2000)
    expect(room.rerollWord(ids[0])).toBeNull()
    expect(room.phase).toBe('reveal')
    expect(room.phaseEndsAt!).toBeGreaterThan(endsBefore)
    const after = wordsOf()
    for (const [id, b] of before) {
      const a = after.get(id)!
      expect(a.role).toBe(b.role) // roles untouched
      if (b.role === 'mrwhite') expect(a.word).toBeUndefined()
      else expect(a.word).toBeDefined()
    }
    // all civilians share one word, all undercovers the other, and they differ
    const civWords = new Set([...after.values()].filter((x) => x.role === 'civilian').map((x) => x.word))
    const ucWords = new Set([...after.values()].filter((x) => x.role === 'undercover').map((x) => x.word))
    expect(civWords.size).toBe(1)
    expect(ucWords.size).toBe(1)
    expect([...civWords][0]).not.toBe([...ucWords][0])
  })

  it('non-host rejected, wrong phase rejected', () => {
    expect(room.rerollWord(ids[1])).toBe('ONLY_HOST')
    vi.advanceTimersByTime(room.settings.revealSecs * 1000 + 10)
    expect(room.phase).toBe('describing')
    expect(room.rerollWord(ids[0])).toBe('NOT_REVEAL')
  })

  it('limited to two redraws per game; play again refills', () => {
    expect(room.rerollWord(ids[0])).toBeNull()
    expect(room.rerollWord(ids[0])).toBeNull()
    expect(room.rerollWord(ids[0])).toBe('NO_REROLLS')
    expect(room.snapshotFor(ids[0]).rerollsLeft).toBe(0)
    // finish the game and restart: budget refills on start
    ;(room as any).gameOver('civilian')
    room.playAgain(ids[0])
    for (const id of ids) room.setReady(id, true)
    room.start(ids[0])
    expect(room.snapshotFor(ids[0]).rerollsLeft).toBe(2)
  })

  it('snapshot exposes rerollsLeft only during reveal', () => {
    expect(room.snapshotFor(ids[0]).rerollsLeft).toBe(2)
    vi.advanceTimersByTime(room.settings.revealSecs * 1000 + 10)
    expect(room.snapshotFor(ids[0]).rerollsLeft).toBeUndefined()
  })
})

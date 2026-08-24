import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { Room } from '../src/room'
import { shuffleOrder } from '../src/rules'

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
  room.updateSettings(ids[0], { mrWhites: 0 })
  room.start(ids[0])
  vi.advanceTimersByTime(room.settings.revealSecs * 1000)
}

const current = () => room.turnOrder[room.turnIndex]

beforeEach(() => {
  vi.useFakeTimers()
  setup()
})
afterEach(() => vi.useRealTimers())

describe('shuffleOrder', () => {
  it('keeps every id exactly once', () => {
    const out = shuffleOrder(['a', 'b', 'c', 'd'], () => 0.5)
    expect([...out].sort()).toEqual(['a', 'b', 'c', 'd'])
  })

  it('is deterministic for a fixed rand and does not mutate the input', () => {
    const input = ['a', 'b', 'c', 'd']
    const a = shuffleOrder(input, () => 0.42)
    const b = shuffleOrder(input, () => 0.42)
    expect(a).toEqual(b)
    expect(input).toEqual(['a', 'b', 'c', 'd'])
  })
})

describe('describing phase', () => {
  it('follows reveal and lists every living player once', () => {
    expect(room.phase).toBe('describing')
    expect([...room.turnOrder].sort()).toEqual([...ids].sort())
    expect(room.turnIndex).toBe(0)
    expect(room.descriptions).toEqual({})
  })

  it('forces every mic off on entry and rejects turning one on', () => {
    expect([...room.players.values()].every((p) => p.micOn === false)).toBe(true)
    expect(room.setMic(ids[0], true)).toBeTruthy()
    expect(room.players.get(ids[0])!.micOn).toBe(false)
  })

  it('accepts a submission only from the player whose turn it is', () => {
    const other = ids.find((id) => id !== current())!
    expect(room.submitDescription(other, 'sai lượt')).toBeTruthy()
    expect(room.submitDescription(current(), '  Nó màu xanh  ')).toBeNull()
    expect(room.descriptions[room.turnOrder[0]]).toBe('Nó màu xanh')
    expect(room.turnIndex).toBe(1)
  })

  it('rejects empty and over-long text', () => {
    expect(room.submitDescription(current(), '   ')).toBeTruthy()
    expect(room.submitDescription(current(), 'x'.repeat(121))).toBeTruthy()
    expect(room.turnIndex).toBe(0)
  })

  it('rejects a second submission from the same player in one round', () => {
    const first = current()
    expect(room.submitDescription(first, 'lần một')).toBeNull()
    expect(room.submitDescription(first, 'lần hai')).toBeTruthy()
  })

  it('skips a turn that runs out of time', () => {
    const first = current()
    vi.advanceTimersByTime(room.settings.describeSecs * 1000)
    expect(room.descriptions[first]).toBe('')
    expect(room.turnIndex).toBe(1)
    expect(room.phase).toBe('describing')
  })

  it('enters discussion once the last player has described', () => {
    for (let i = 0; i < ids.length; i++) room.submitDescription(current(), `mô tả ${i}`)
    expect(room.phase).toBe('discussion')
    expect(Object.keys(room.descriptions)).toHaveLength(ids.length)
  })

  it('keeps descriptions readable through discussion and voting', () => {
    for (let i = 0; i < ids.length; i++) room.submitDescription(current(), `mô tả ${i}`)
    room.forceVoting(ids[0])
    expect(room.phase).toBe('voting')
    const snap = room.snapshotFor(ids[1])
    expect(Object.keys(snap.descriptions ?? {})).toHaveLength(ids.length)
  })

  it('allows the mic again in discussion', () => {
    for (let i = 0; i < ids.length; i++) room.submitDescription(current(), `mô tả ${i}`)
    expect(room.setMic(ids[0], true)).toBeNull()
    expect(room.players.get(ids[0])!.micOn).toBe(true)
  })

  it('skips the turn immediately when the current player forfeits', () => {
    // Guard against the ~1/5 case where the shuffled turn order happens to
    // start on the sole undercover: forfeiting the last bad player ends the
    // game via checkWin *before* the turn-skip branch runs (win check is
    // deliberately ahead of the turn-skip), which would make this
    // turn-skip assertion flaky. Advance past that one player if needed.
    while (room.players.get(current())!.role !== 'civilian') {
      room.submitDescription(current(), 'x')
    }
    const first = current()
    room.forfeit(first)
    expect(room.descriptions[first]).toBe('')
    expect(room.turnOrder[room.turnIndex]).not.toBe(first)
  })

  it('a player who forfeits before their turn never becomes the current turn', () => {
    const victim = room.turnOrder.find((id) => room.players.get(id)!.role === 'civilian' && id !== current())!
    room.forfeit(victim)
    for (let i = 0; i < ids.length && room.phase === 'describing'; i++) {
      expect(current()).not.toBe(victim)
      room.submitDescription(current(), `x${i}`)
    }
    expect(room.descriptions[victim]).toBe('')
  })

  it('forfeiting the current-turn player that also ends the game reaches game_over without continuing to describe', () => {
    // Deterministic instead of relying on a random pick: advance turns until
    // the sole undercover is up, then forfeit them — that always ends the
    // game via checkWin (all bad players dead -> civilians win) before the
    // turn-skip branch in forfeit() would run.
    while (room.players.get(current())!.role !== 'undercover') {
      room.submitDescription(current(), 'x')
    }
    const uc = current()
    room.forfeit(uc)
    expect(room.phase).toBe('game_over')
    expect(room.winner).toBe('civilian')
  })

  it('reshuffles and resets descriptions on the next round, excluding the dead', () => {
    for (let i = 0; i < ids.length; i++) room.submitDescription(current(), `mô tả ${i}`)
    room.forceVoting(ids[0])
    // must be a civilian: voting out the sole undercover ends the game
    // (civilians win) instead of starting round 2 in 'describing'
    const victim = room.turnOrder.find((id) => room.players.get(id)!.role === 'civilian')
    expect(victim).toBeTruthy()
    for (const p of [...room.players.values()].filter((p) => p.alive)) {
      room.castVote(p.id, p.id === victim ? 'skip' : victim!)
    }
    vi.advanceTimersByTime(room.settings.resultSecs * 1000)
    expect(room.phase).toBe('describing')
    expect(room.round).toBe(2)
    expect(room.descriptions).toEqual({})
    expect(room.turnOrder).not.toContain(victim)
    expect(room.turnOrder).toHaveLength(ids.length - 1)
  })

  it('exposes turn state in snapshots', () => {
    const snap = room.snapshotFor(ids[0])
    expect(snap.turnOrder).toHaveLength(ids.length)
    expect(snap.turnIndex).toBe(0)
    expect(snap.descriptions).toEqual({})
  })
})

describe('whiteNeverFirst', () => {
  /** Fresh 5-player room with one Mr. White; returns the role of the lead speaker. */
  function leadRole(whiteNeverFirst: boolean): string | undefined {
    const r = new Room('ZZZZ', () => {})
    const pids: string[] = []
    for (let i = 0; i < 5; i++) {
      const res = r.addPlayer(`W${i}`, i)
      if ('error' in res) throw new Error(res.error)
      pids.push(res.id)
      r.setReady(res.id, true)
    }
    r.updateSettings(pids[0], { undercovers: 1, mrWhites: 1, whiteNeverFirst })
    r.start(pids[0])
    vi.advanceTimersByTime(r.settings.revealSecs * 1000)
    const role = r.players.get(r.turnOrder[0])?.role
    vi.clearAllTimers()
    return role
  }

  it('keeps Mr. White off the lead seat when on', () => {
    for (let i = 0; i < 40; i++) expect(leadRole(true)).not.toBe('mrwhite')
  })

  it('lets Mr. White lead when off', () => {
    expect(Array.from({ length: 40 }, () => leadRole(false))).toContain('mrwhite')
  })
})

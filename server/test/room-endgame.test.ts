import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { Room, type ServerPlayer } from '../src/room'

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
  room.start(ids[0])
  vi.advanceTimersByTime(room.settings.revealSecs * 1000)
  walkDescribing()
}

const walkDescribing = () => {
  for (let i = 0; i < 20 && room.phase === 'describing'; i++) {
    room.submitDescription(room.turnOrder[room.turnIndex], 'x')
  }
}

const byRole = (role: string) => [...room.players.values()].filter((p) => p.role === role)
const voteAllFor = (target: ServerPlayer) => {
  room.forceVoting(ids[0])
  for (const p of [...room.players.values()].filter((p) => p.alive)) {
    room.castVote(p.id, p.id === target.id ? 'skip' : target.id)
  }
  vi.advanceTimersByTime(room.settings.resultSecs * 1000) // pass result phase
}

beforeEach(() => {
  vi.useFakeTimers()
  setup()
})
afterEach(() => vi.useRealTimers())

describe('elimination & win', () => {
  it('eliminating a civilian reveals role and continues to next round', () => {
    const civ = byRole('civilian')[0]
    voteAllFor(civ)
    expect(civ.alive).toBe(false)
    expect(room.lastResult!.revealedRole).toBe('civilian')
    expect(room.phase).toBe('describing')
    expect(room.round).toBe(2)
  })

  it('snapshot reveals eliminatedId role during the result phase itself, not only after it resolves', () => {
    const civ = byRole('civilian')[0]
    room.forceVoting(ids[0])
    for (const p of [...room.players.values()].filter((x) => x.alive)) {
      room.castVote(p.id, p.id === civ.id ? 'skip' : civ.id)
    }
    // all alive voted -> early exit lands us in 'result' with no timer advance
    expect(room.phase).toBe('result')
    const snap = room.snapshotFor(ids[1])
    expect(snap.lastResult?.revealedRole).toBe('civilian')
  })

  it('eliminating all bad players -> civilians win', () => {
    voteAllFor(byRole('undercover')[0])
    walkDescribing()
    const mrwhite = byRole('mrwhite')[0]
    voteAllFor(mrwhite)
    // mr white gets a guess phase first; let it time out with wrong guess
    expect(room.phase).toBe('mrwhite_guess')
    vi.advanceTimersByTime(room.settings.guessSecs * 1000)
    expect(room.phase).toBe('game_over')
    expect(room.winner).toBe('civilian')
    expect(room.revealAll).toHaveLength(5)
  })

  it("a surviving civilian's own role/revealAll stay hidden mid-game and reveal at game over", () => {
    const civ = byRole('civilian')[0]
    let snap = room.snapshotFor(civ.id)
    expect(snap.you.role).toBeUndefined()
    expect(snap.revealAll).toBeUndefined()

    voteAllFor(byRole('undercover')[0])
    walkDescribing()
    voteAllFor(byRole('mrwhite')[0])
    vi.advanceTimersByTime(room.settings.guessSecs * 1000)
    expect(room.phase).toBe('game_over')

    snap = room.snapshotFor(civ.id)
    expect(snap.you.role).toBe('civilian')
    expect(snap.revealAll).toHaveLength(5)
  })

  it('undercover survives to final 2 -> undercover wins', () => {
    const civs = byRole('civilian')
    voteAllFor(civs[0])
    walkDescribing()
    voteAllFor(civs[1])
    walkDescribing()
    voteAllFor(byRole('mrwhite')[0])
    vi.advanceTimersByTime(room.settings.guessSecs * 1000)
    expect(room.phase).toBe('game_over')
    expect(room.winner).toBe('undercover')
  })

  it('tie -> nobody eliminated, next round', () => {
    room.forceVoting(ids[0])
    const alive = [...room.players.values()].filter((p) => p.alive)
    room.castVote(alive[0].id, alive[1].id)
    room.castVote(alive[1].id, alive[0].id)
    for (const p of alive.slice(2)) room.castVote(p.id, 'skip')
    expect(room.lastResult!.eliminatedId).toBeNull()
    vi.advanceTimersByTime(room.settings.resultSecs * 1000)
    expect(room.phase).toBe('describing')
    expect([...room.players.values()].every((p) => p.alive)).toBe(true)
  })
})

describe('mr white guess', () => {
  it('correct guess wins instantly', () => {
    const mrwhite = byRole('mrwhite')[0]
    const civWord = byRole('civilian')[0].word!
    voteAllFor(mrwhite)
    expect(room.phase).toBe('mrwhite_guess')
    expect(room.guess(byRole('civilian')[0].id, civWord)).toBeTruthy() // only mr white may guess
    expect(room.guess(mrwhite.id, `  ${civWord.toUpperCase()} `)).toBeNull()
    expect(room.phase).toBe('game_over')
    expect(room.winner).toBe('mrwhite')
  })

  it('wrong guess continues the game', () => {
    voteAllFor(byRole('mrwhite')[0])
    const mrwhite = byRole('mrwhite')[0]
    room.guess(mrwhite.id, 'sai bét')
    expect(room.phase).toBe('describing')
    expect(room.winner).toBeUndefined()
  })
})

describe('play again', () => {
  it('host resets to lobby keeping players and settings', () => {
    voteAllFor(byRole('undercover')[0])
    walkDescribing()
    voteAllFor(byRole('mrwhite')[0])
    vi.advanceTimersByTime(room.settings.guessSecs * 1000)
    expect(room.phase).toBe('game_over')
    expect(room.playAgain(ids[1])).toBeTruthy()
    expect(room.playAgain(ids[0])).toBeNull()
    expect(room.phase).toBe('lobby')
    expect(room.players.size).toBe(5)
    const all = [...room.players.values()]
    expect(all.every((p) => p.alive && !p.ready && p.role === undefined && p.word === undefined)).toBe(true)
  })
})

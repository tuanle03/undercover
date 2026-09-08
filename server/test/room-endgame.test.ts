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
    expect(room.snapshotFor(ids[0]).guesserId).toBe(mrwhite.id) // the eliminated Mr. White is the guesser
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

describe('deadlocked table', () => {
  it('hands a tied vote to the impostors once they match the civilians', () => {
    room = new Room('TIE0', () => {})
    ids = []
    for (let i = 0; i < 5; i++) {
      const r = room.addPlayer(`P${i}`, i)
      if ('error' in r) throw new Error(r.error)
      ids.push(r.id)
      room.setReady(r.id, true)
    }
    room.updateSettings(ids[0], { undercovers: 2, mrWhites: 0 })
    room.start(ids[0])
    vi.advanceTimersByTime(room.settings.revealSecs * 1000)
    walkDescribing()

    /* the impostor cap forbids an even split at the table, so one civilian
       walks out to bring the sides level */
    room.forfeit(byRole('civilian')[2].id)
    const civs = byRole('civilian').filter((p) => p.alive)
    const unds = byRole('undercover')
    expect(civs).toHaveLength(2)
    expect(unds).toHaveLength(2)

    room.forceVoting(ids[0])
    room.castVote(civs[0].id, unds[0].id)
    room.castVote(civs[1].id, unds[0].id)
    room.castVote(unds[0].id, civs[0].id)
    room.castVote(unds[1].id, civs[0].id)
    expect(room.lastResult?.eliminatedId).toBeNull() // 2–2, nobody goes home
    vi.advanceTimersByTime(room.settings.resultSecs * 1000)

    expect(room.phase).toBe('game_over')
    expect(room.winner).toBe('undercover')
  })

  it('gives the deadlock to the civilians when the ballots found the impostors', () => {
    room = new Room('TIE1', () => {})
    ids = []
    for (let i = 0; i < 7; i++) {
      const r = room.addPlayer(`P${i}`, i)
      if ('error' in r) throw new Error(r.error)
      ids.push(r.id)
      room.setReady(r.id, true)
    }
    room.updateSettings(ids[0], { undercovers: 3, mrWhites: 0 })
    room.start(ids[0])
    vi.advanceTimersByTime(room.settings.revealSecs * 1000)
    walkDescribing()

    room.forfeit(byRole('civilian')[3].id) /* level the sides — see TIE0 */
    const [c1, c2, c3] = byRole('civilian').filter((p) => p.alive)
    const [b1, b2, b3] = byRole('undercover')
    room.forceVoting(ids[0])
    for (const [voter, target] of [[c1, b1], [c2, b1], [c3, b2], [b1, b2], [b2, c1], [b3, c1]] as const) {
      const err = room.castVote(voter.id, target.id)
      if (err) throw new Error(err)
    }
    expect(room.lastResult?.eliminatedId).toBeNull() // b1, b2, c1 all tied at 2
    vi.advanceTimersByTime(room.settings.resultSecs * 1000)

    expect(room.phase).toBe('game_over')
    expect(room.winner).toBe('civilian') // 4 ballots at impostors, 2 at civilians
  })
})

describe('mr white last stand', () => {
  it('wrong guess at 2 players hands it to the other survivor, no loop back into mrwhite_guess', () => {
    room = new Room('LAST', () => {})
    ids = []
    for (let i = 0; i < 4; i++) {
      const r = room.addPlayer(`P${i}`, i)
      if ('error' in r) throw new Error(r.error)
      ids.push(r.id)
      room.setReady(r.id, true)
    }
    room.start(ids[0])
    vi.advanceTimersByTime(room.settings.revealSecs * 1000)
    walkDescribing()

    const civs = byRole('civilian')
    voteAllFor(civs[0])
    walkDescribing()
    voteAllFor(civs[1]) // both civilians gone: 1 undercover + Mr. White left -> last stand

    expect(room.phase).toBe('mrwhite_guess')
    const mrwhite = byRole('mrwhite')[0]
    expect(mrwhite.alive).toBe(true)
    expect(room.snapshotFor(mrwhite.id).guesserId).toBe(mrwhite.id) // the surviving Mr. White is the guesser
    expect(room.guess(mrwhite.id, 'definitely wrong')).toBeNull()
    expect(room.phase).toBe('game_over')
    expect(room.winner).toBe('undercover') // the surviving undercover takes it
    expect(room.snapshotFor(mrwhite.id).guesserId).toBeUndefined() // gone once the phase leaves mrwhite_guess

    // no loop back into another guess phase
    expect(room.guess(mrwhite.id, 'anything')).toBe('NOT_GUESSING')
  })

  /* the spent-guess guard has to be per-player: one Mr. White guessing wrong
     early must not swallow the other one's last stand — that used to leave a
     1-civilian-vs-1-Mr.-White table with no winner and no way to reach one. */
  it('still owes the second Mr. White a guess after the first one spent theirs', () => {
    room = new Room('LST2', () => {})
    ids = []
    for (let i = 0; i < 6; i++) {
      const r = room.addPlayer(`P${i}`, i)
      if ('error' in r) throw new Error(r.error)
      ids.push(r.id)
      room.setReady(r.id, true)
    }
    room.updateSettings(ids[0], { undercovers: 1, mrWhites: 2 })
    expect(room.start(ids[0])).toBeNull()
    vi.advanceTimersByTime(room.settings.revealSecs * 1000)
    walkDescribing()

    const [w1, w2] = byRole('mrwhite')
    voteAllFor(w1)
    expect(room.phase).toBe('mrwhite_guess')
    expect(room.guess(w1.id, 'wrong on purpose')).toBeNull()
    expect(room.phase).not.toBe('game_over') // 1 undercover + 3 civilians + w2 play on

    /* thin the table down to w2 against a single civilian */
    room.forfeit(byRole('undercover')[0].id)
    const civs = byRole('civilian')
    room.forfeit(civs[0].id)
    room.forfeit(civs[1].id)

    expect(room.phase).toBe('mrwhite_guess')
    expect(room.snapshotFor(w2.id).guesserId).toBe(w2.id)
    expect(room.guess(w2.id, 'wrong again')).toBeNull()
    expect(room.phase).toBe('game_over')
    expect(room.winner).toBe('civilian') // the last civilian outlasted them
  })
})

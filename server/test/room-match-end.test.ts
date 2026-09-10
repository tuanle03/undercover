import { describe, it, expect, vi } from 'vitest'
import { Room, type MatchEndRecord } from '../src/room'
import { DEFAULT_SETTINGS, type CoinLine } from '../../shared/types'
import { buildMatchRecord, buildMatchSummary, isRecordable } from '../src/match'
import { awardCoins } from '../src/coins'
import { openDb } from '../src/db'
import { createDevUser, getReplay, recordMatch } from '../src/store'

type Payouts = Record<string, { lines: CoinLine[]; balance: number }>

/** Drives a room to game over by having civilians vote the undercover out. */
function playToEnd(onEnd: (r: MatchEndRecord) => Payouts | void) {
  vi.useFakeTimers()
  const room = new Room('ABCD', () => {}, (r) => onEnd(r) ?? {})
  const ids = ['A', 'B', 'C', 'D'].map((n, i) => {
    const r = room.addPlayer(n, i, `user-${n}`)
    if ('error' in r) throw new Error(r.error)
    return r.id
  })
  room.updateSettings(ids[0], { undercovers: 1, mrWhites: 0 })
  for (const id of ids) room.setReady(id, true)
  expect(room.start(ids[0])).toBeNull()
  vi.runOnlyPendingTimers() // reveal -> describing
  // describing is turn-based: only the player whose turn it is may submit
  while (room.phase === 'describing') {
    room.submitDescription(room.turnOrder[room.turnIndex], 'clue')
  }
  vi.runOnlyPendingTimers() // discussion -> voting
  const bad = ids.find((id) => room.players.get(id)!.role === 'undercover')!
  for (const id of ids) room.castVote(id, bad)
  vi.runOnlyPendingTimers() // voting -> result
  vi.runOnlyPendingTimers() // result -> game over
  vi.useRealTimers()
  return { room, ids, bad }
}

describe('match end hook', () => {
  it('reports the seats, the roles and who survived', () => {
    const seen: MatchEndRecord[] = []
    const { bad } = playToEnd((r) => { seen.push(r); return {} })
    expect(seen).toHaveLength(1)
    const rec = seen[0]
    expect(rec.code).toBe('ABCD')
    expect(rec.winner).toBe('civilian')
    expect(rec.startedSeats).toBe(4)
    expect(rec.players).toHaveLength(4)
    expect(rec.players.every((p) => p.userId?.startsWith('user-'))).toBe(true)
    expect(rec.players.find((p) => p.playerId === bad)!.survived).toBe(false)
    expect(rec.startedAt).toBeLessThanOrEqual(rec.endedAt)
    expect(rec.settings.undercovers).toBe(DEFAULT_SETTINGS.undercovers)
  })

  it('keeps a per-round history of clues and votes', () => {
    const seen: MatchEndRecord[] = []
    const { bad } = playToEnd((r) => { seen.push(r); return {} })
    const round = seen[0].history[0]
    expect(round.round).toBe(1)
    expect(round.clues).toHaveLength(4)
    expect(round.votes).toHaveLength(4)
    expect(round.eliminatedId).toBe(bad)
    expect(round.revealedRole).toBe('undercover')
  })

  it('does not fire the hook when no callback was given', () => {
    expect(() => playToEnd(() => {})).not.toThrow()
    const room = new Room('EFGH', () => {})
    expect(room.players.size).toBe(0)
  })

  it('keeps the final round in the history when a forfeit ends the match', () => {
    const seen: MatchEndRecord[] = []
    vi.useFakeTimers()
    const room = new Room('IJKL', () => {}, (r) => { seen.push(r); return {} })
    const ids = ['A', 'B', 'C', 'D'].map((n, i) => {
      const r = room.addPlayer(n, i)
      if ('error' in r) throw new Error(r.error)
      return r.id
    })
    room.updateSettings(ids[0], { undercovers: 1, mrWhites: 0 })
    for (const id of ids) room.setReady(id, true)
    expect(room.start(ids[0])).toBeNull()
    vi.runOnlyPendingTimers() // reveal -> describing
    while (room.phase === 'describing') {
      room.submitDescription(room.turnOrder[room.turnIndex], 'clue')
    }
    // now in discussion, before any vote — forfeit the undercover so checkWin
    // ends the match mid-round instead of going through endVoting
    const bad = ids.find((id) => room.players.get(id)!.role === 'undercover')!
    room.removePlayer(bad)
    vi.useRealTimers()

    expect(seen).toHaveLength(1)
    const rec = seen[0]
    expect(rec.winner).toBe('civilian')
    expect(rec.history.map((r) => r.round)).toContain(rec.rounds)
    const last = rec.history.find((r) => r.round === rec.rounds)!
    expect(last.votes).toEqual([])
    expect(last.eliminatedId).toBeNull()
    expect(last.clues.length).toBeGreaterThan(0)
    // an unrecordable match (no accounts here) still reaches game over cleanly
    // when the hook returns {} — no payout, no throw
    expect(room.snapshotFor(ids[0]).payout).toBeUndefined()
  })

  /* merge guard: the living-world start rule (host need not ready up) must not
     cost the match record its anti-farm seat count. */
  it('records a match the host started without readying up', () => {
    const seen: MatchEndRecord[] = []
    vi.useFakeTimers()
    const room = new Room('MNOP', () => {}, (r) => { seen.push(r); return {} })
    const ids = ['A', 'B', 'C', 'D'].map((n, i) => {
      const r = room.addPlayer(n, i, `user-${n}`)
      if ('error' in r) throw new Error(r.error)
      return r.id
    })
    room.updateSettings(ids[0], { undercovers: 1, mrWhites: 0 })
    for (const id of ids.slice(1)) room.setReady(id, true) // host stays un-ready
    expect(room.players.get(ids[0])!.ready).toBe(false)
    expect(room.start(ids[0])).toBeNull()
    expect(room.startedSeats).toBe(4)
    vi.runOnlyPendingTimers()
    while (room.phase === 'describing') {
      room.submitDescription(room.turnOrder[room.turnIndex], 'clue')
    }
    vi.runOnlyPendingTimers()
    const bad = ids.find((id) => room.players.get(id)!.role === 'undercover')!
    for (const id of ids) room.castVote(id, bad)
    vi.runOnlyPendingTimers()
    vi.runOnlyPendingTimers()
    vi.useRealTimers()

    expect(seen).toHaveLength(1)
    expect(seen[0].startedSeats).toBe(4)
    expect(isRecordable(seen[0])).toBe(true)
  })

  /* merge guard: a match decided by deadlockWinner never passes through an
     elimination, so the deciding ballot has to reach the record anyway. */
  it('records the deciding ballot when a deadlock ends the match', () => {
    const seen: MatchEndRecord[] = []
    vi.useFakeTimers()
    const room = new Room('QRST', () => {}, (r) => { seen.push(r); return {} })
    const ids = ['A', 'B', 'C', 'D', 'E'].map((n, i) => {
      const r = room.addPlayer(n, i, `user-${n}`)
      if ('error' in r) throw new Error(r.error)
      return r.id
    })
    room.updateSettings(ids[0], { undercovers: 2, mrWhites: 0 })
    for (const id of ids) room.setReady(id, true)
    expect(room.start(ids[0])).toBeNull()
    vi.runOnlyPendingTimers()
    while (room.phase === 'describing') {
      room.submitDescription(room.turnOrder[room.turnIndex], 'clue')
    }
    vi.runOnlyPendingTimers() // discussion -> voting
    /* the impostor cap forbids an even split at the table, so one civilian
       walks out to bring the sides level */
    room.forfeit(ids.filter((id) => room.players.get(id)!.role === 'civilian')[2])
    const civs = ids.filter((id) => {
      const p = room.players.get(id)!
      return p.role === 'civilian' && p.alive
    })
    const bads = ids.filter((id) => room.players.get(id)!.role !== 'civilian')
    room.castVote(civs[0], bads[0])
    room.castVote(civs[1], bads[0])
    room.castVote(bads[0], civs[0])
    room.castVote(bads[1], civs[0])
    vi.runOnlyPendingTimers() // result -> deadlock game over
    vi.useRealTimers()

    expect(room.winner).toBe('undercover')
    expect(seen).toHaveLength(1)
    const rec = seen[0]
    expect(rec.winner).toBe('undercover')
    const last = rec.history.find((r) => r.round === rec.rounds)!
    expect(last.eliminatedId).toBeNull()
    expect(last.votes).toHaveLength(4) // the ballot that decided it is in the record
    expect(isRecordable(rec)).toBe(true)
  })

  /* a civilian win through deadlockWinner never eliminates anyone — the
     sheet must not tell the table an impostor was exposed when nobody was */
  it('gives a deadlock-decided civilian win the "deadlock" reason, not "exposed"', () => {
    vi.useFakeTimers()
    const room = new Room('DEAD', () => {})
    const ids = ['A', 'B', 'C', 'D', 'E'].map((n, i) => {
      const r = room.addPlayer(n, i, `user-${n}`)
      if ('error' in r) throw new Error(r.error)
      return r.id
    })
    room.updateSettings(ids[0], { undercovers: 2, mrWhites: 0 })
    for (const id of ids) room.setReady(id, true)
    expect(room.start(ids[0])).toBeNull()
    vi.runOnlyPendingTimers()
    while (room.phase === 'describing') {
      room.submitDescription(room.turnOrder[room.turnIndex], 'clue')
    }
    vi.runOnlyPendingTimers() // discussion -> voting
    room.forfeit(ids.filter((id) => room.players.get(id)!.role === 'civilian')[2])
    const civs = ids.filter((id) => {
      const p = room.players.get(id)!
      return p.role === 'civilian' && p.alive
    })
    const bads = ids.filter((id) => room.players.get(id)!.role !== 'civilian')
    // a 3-way tie (bads[0], bads[1], civs[0] each get one vote, plus a skip)
    // with more total votes cast against the bad side than the civilian side
    room.castVote(civs[0], bads[0])
    room.castVote(civs[1], bads[1])
    room.castVote(bads[0], civs[0])
    room.castVote(bads[1], 'skip')
    vi.runOnlyPendingTimers() // result -> deadlock game over
    vi.useRealTimers()

    expect(room.winner).toBe('civilian')
    expect(room.snapshotFor(ids[0]).winReason).toBe('deadlock')
  })

  /* a civilian win reached without a single concluded round (forfeit mid-round,
     before any vote ever tallied) has no vote to call a deadlock either —
     the sheet must say nothing rather than invent a false "deadlock" */
  it('leaves the win reason undefined for a civilian win with no concluded round', () => {
    vi.useFakeTimers()
    const room = new Room('NOVT', () => {})
    const ids = ['A', 'B', 'C', 'D'].map((n, i) => {
      const r = room.addPlayer(n, i, `user-${n}`)
      if ('error' in r) throw new Error(r.error)
      return r.id
    })
    room.updateSettings(ids[0], { undercovers: 1, mrWhites: 0 })
    for (const id of ids) room.setReady(id, true)
    expect(room.start(ids[0])).toBeNull()
    vi.runOnlyPendingTimers() // reveal -> describing
    while (room.phase === 'describing') {
      room.submitDescription(room.turnOrder[room.turnIndex], 'clue')
    }
    // in discussion, before any vote — forfeit the undercover so checkWin ends
    // the match without a single tallyVotes call ever having run
    const bad = ids.find((id) => room.players.get(id)!.role === 'undercover')!
    room.removePlayer(bad)
    vi.useRealTimers()

    expect(room.winner).toBe('civilian')
    expect(room.snapshotFor(ids[0]).winReason).toBeUndefined()
  })

  /* lastResult is written once per concluded vote and never cleared between
     rounds. A round-1 vote that wrongly eliminates a civilian must not leak
     into a round-2 win reached by forfeit before round 2's own vote — that
     stale result would falsely claim round 2 "exposed" someone. */
  it('leaves the win reason undefined when the match ends by forfeit after a stale round from an earlier round', () => {
    vi.useFakeTimers()
    const room = new Room('STAL', () => {})
    const ids = ['A', 'B', 'C', 'D', 'E', 'F'].map((n, i) => {
      const r = room.addPlayer(n, i, `user-${n}`)
      if ('error' in r) throw new Error(r.error)
      return r.id
    })
    room.updateSettings(ids[0], { undercovers: 1, mrWhites: 0 })
    for (const id of ids) room.setReady(id, true)
    expect(room.start(ids[0])).toBeNull()
    vi.runOnlyPendingTimers() // reveal -> describing (round 1)
    while (room.phase === 'describing') {
      room.submitDescription(room.turnOrder[room.turnIndex], 'clue')
    }
    vi.runOnlyPendingTimers() // discussion -> voting
    // round 1's vote goes wrong: the table votes out a civilian, not the
    // undercover — checkWin doesn't end the match (4 civ vs 1 undercover left)
    const ucId = ids.find((id) => room.players.get(id)!.role === 'undercover')!
    const victim = ids.find((id) => room.players.get(id)!.role === 'civilian')!
    for (const id of ids) room.castVote(id, id === victim ? 'skip' : victim)
    expect(room.phase).toBe('result')
    vi.runOnlyPendingTimers() // result -> resolveResult: no win yet, round 2 begins
    expect(room.round).toBe(2)
    expect(room.phase).toBe('describing')
    // before round 2's vote ever tallies, the undercover leaves — checkWin
    // ends the match on a forfeit, with round 1's lastResult still sitting there
    room.removePlayer(ucId)
    vi.useRealTimers()

    expect(room.winner).toBe('civilian')
    expect(room.round).toBe(2)
    expect(room.snapshotFor(ids[0]).winReason).toBeUndefined()
  })

  it('does not duplicate a round that the vote already recorded', () => {
    const seen: MatchEndRecord[] = []
    playToEnd((r) => { seen.push(r); return {} })
    const rounds = seen[0].history.map((r) => r.round)
    expect(new Set(rounds).size).toBe(rounds.length)
  })

  it('gives each player their own payout at game over, and nobody else\'s', () => {
    const onEnd = (r: MatchEndRecord): Payouts => {
      const out: Payouts = {}
      r.players.forEach((p, i) => {
        out[p.playerId] = { lines: [{ key: 'finish', n: 10 + i }], balance: 100 + i }
      })
      return out
    }
    const { room, ids } = playToEnd(onEnd)
    const [playerA, playerB] = ids
    const a = room.snapshotFor(playerA)
    const b = room.snapshotFor(playerB)
    expect(a.payout).toBeDefined()
    expect(b.payout).toBeDefined()
    expect(a.payout).not.toEqual(b.payout) // keyed by playerId — each seat sees only its own line
    expect(a.payout!.lines.reduce((s, l) => s + l.n, 0)).toBeGreaterThan(0)
    expect(a.payout!.balance).toBeGreaterThanOrEqual(a.payout!.lines.reduce((s, l) => s + l.n, 0))
  })

  it('has no payout before game over', () => {
    const room = new Room('WXYZ', () => {})
    const r = room.addPlayer('Solo', 0)
    if ('error' in r) throw new Error(r.error)
    expect(room.snapshotFor(r.id).payout).toBeUndefined()
  })

  it('records a win reason at game over', () => {
    const { room, ids } = playToEnd(() => ({}))
    expect(room.snapshotFor(ids[0]).winReason).toBe('exposed')
  })

  it('clears the payout and win reason on rematch', () => {
    const onEnd = (r: MatchEndRecord): Payouts => {
      const out: Payouts = {}
      for (const p of r.players) out[p.playerId] = { lines: [{ key: 'finish', n: 10 }], balance: 10 }
      return out
    }
    const { room, ids } = playToEnd(onEnd)
    expect(room.playAgain(ids[0])).toBeNull()
    const snap = room.snapshotFor(ids[0])
    expect(snap.payout).toBeUndefined()
    expect(snap.winReason).toBeUndefined()
  })
})

function walkDescribing(room: Room) {
  while (room.phase === 'describing') {
    room.submitDescription(room.turnOrder[room.turnIndex], 'clue')
  }
}

/** Casts a vote from every currently-alive seat, aimed at `target` (who skips). */
function voteOut(room: Room, ids: string[], target: string) {
  for (const id of ids) {
    const p = room.players.get(id)!
    if (!p.alive) continue
    room.castVote(id, id === target ? 'skip' : target)
  }
}

/* Fix: a living last-stand Mr. White who guesses wrong — or times out — was
   never voted out. The old derivation fell through to `winner === 'civilian'`
   and found that round's own eliminatedId (the vote that triggered the last
   stand) truthy, so it always reported 'exposed' with a living impostor still
   shown in the reveal grid. */
describe('mr white last stand win reason', () => {
  function toLastStand(room: Room, ids: string[]) {
    for (const id of ids) room.setReady(id, true)
    expect(room.start(ids[0])).toBeNull()
    vi.runOnlyPendingTimers() // reveal -> describing
    walkDescribing(room)
    vi.runOnlyPendingTimers() // discussion -> voting
    const civs = ids.filter((id) => room.players.get(id)!.role === 'civilian')
    voteOut(room, ids.filter((id) => room.players.get(id)!.alive), civs[0])
    vi.runOnlyPendingTimers() // result -> round 2
    walkDescribing(room)
    vi.runOnlyPendingTimers() // discussion -> voting
    voteOut(room, ids.filter((id) => room.players.get(id)!.alive), civs[1]) // last civilian gone -> last stand
    vi.runOnlyPendingTimers() // result -> mrwhite_guess
    expect(room.phase).toBe('mrwhite_guess')
    const mrwhite = ids.find((id) => room.players.get(id)!.role === 'mrwhite')!
    return mrwhite
  }

  it('gives a last-stand wrong guess the "misguessed" reason, not "exposed"', () => {
    vi.useFakeTimers()
    const room = new Room('MISG', () => {})
    const ids = ['A', 'B', 'C', 'D'].map((n, i) => {
      const r = room.addPlayer(n, i, `user-${n}`)
      if ('error' in r) throw new Error(r.error)
      return r.id
    })
    const mrwhite = toLastStand(room, ids)
    expect(room.guess(mrwhite, 'definitely wrong')).toBeNull()
    vi.useRealTimers()

    expect(room.phase).toBe('game_over')
    expect(room.snapshotFor(ids[0]).winReason).toBe('misguessed')
  })

  it('gives a last-stand timeout the "misguessed" reason too', () => {
    vi.useFakeTimers()
    const room = new Room('MISG2', () => {})
    const ids = ['A', 'B', 'C', 'D'].map((n, i) => {
      const r = room.addPlayer(n, i, `user-${n}`)
      if ('error' in r) throw new Error(r.error)
      return r.id
    })
    toLastStand(room, ids)
    vi.advanceTimersByTime(room.settings.guessSecs * 1000) // guess clock runs out
    vi.useRealTimers()

    expect(room.phase).toBe('game_over')
    expect(room.snapshotFor(ids[0]).winReason).toBe('misguessed')
  })

  it('still calls an eliminated Mr. White\'s wrong guess "exposed" when the match ends as an ordinary civilian win', () => {
    vi.useFakeTimers()
    const room = new Room('EXPD', () => {})
    const ids = ['A', 'B', 'C', 'D', 'E'].map((n, i) => {
      const r = room.addPlayer(n, i, `user-${n}`)
      if ('error' in r) throw new Error(r.error)
      return r.id
    })
    for (const id of ids) room.setReady(id, true)
    expect(room.start(ids[0])).toBeNull()
    vi.runOnlyPendingTimers() // reveal -> describing
    walkDescribing(room)
    vi.runOnlyPendingTimers() // discussion -> voting
    const undercover = ids.find((id) => room.players.get(id)!.role === 'undercover')!
    voteOut(room, ids, undercover)
    vi.runOnlyPendingTimers() // result -> round 2 (3 civilians + mr white left)
    expect(room.phase).toBe('describing')
    walkDescribing(room)
    vi.runOnlyPendingTimers() // discussion -> voting
    const mrwhite = ids.find((id) => room.players.get(id)!.role === 'mrwhite')!
    voteOut(room, ids.filter((id) => room.players.get(id)!.alive), mrwhite)
    vi.runOnlyPendingTimers() // result -> mrwhite_guess
    expect(room.phase).toBe('mrwhite_guess')
    expect(room.players.get(mrwhite)!.alive).toBe(false) // eliminated, not the last-stand guesser
    expect(room.guess(mrwhite, 'definitely wrong')).toBeNull()
    vi.useRealTimers()

    expect(room.phase).toBe('game_over')
    expect(room.winner).toBe('civilian')
    expect(room.snapshotFor(ids[0]).winReason).toBe('exposed')
  })

  /* the Critical case: civilians win the last stand. Pre-fix this is the
     pairing that actually said "the impostors were all voted out by round N"
     while a living Mr. White sat in the reveal grid two lines below — the
     undercover-side pairing above only ever fell through to 'outnumbered'. */
  it('gives a civilian-side last-stand wrong guess "misguessed", not "exposed"', () => {
    vi.useFakeTimers()
    const room = new Room('MISG3', () => {})
    const ids = ['A', 'B', 'C', 'D'].map((n, i) => {
      const r = room.addPlayer(n, i, `user-${n}`)
      if ('error' in r) throw new Error(r.error)
      return r.id
    })
    for (const id of ids) room.setReady(id, true)
    expect(room.start(ids[0])).toBeNull()
    vi.runOnlyPendingTimers() // reveal -> describing
    walkDescribing(room)
    vi.runOnlyPendingTimers() // discussion -> voting
    const undercover = ids.find((id) => room.players.get(id)!.role === 'undercover')!
    voteOut(room, ids, undercover)
    vi.runOnlyPendingTimers() // result -> round 2 (2 civilians + mr white left)
    walkDescribing(room)
    vi.runOnlyPendingTimers() // discussion -> voting
    const civs = ids.filter((id) => room.players.get(id)!.role === 'civilian')
    voteOut(room, ids.filter((id) => room.players.get(id)!.alive), civs[0]) // 1 civilian left with mr white -> last stand
    vi.runOnlyPendingTimers() // result -> mrwhite_guess
    expect(room.phase).toBe('mrwhite_guess')
    const mrwhite = ids.find((id) => room.players.get(id)!.role === 'mrwhite')!
    expect(room.players.get(mrwhite)!.alive).toBe(true) // the last-stand guesser, not eliminated
    expect(room.guess(mrwhite, 'definitely wrong')).toBeNull()
    vi.useRealTimers()

    expect(room.phase).toBe('game_over')
    expect(room.winner).toBe('civilian')
    expect(room.snapshotFor(ids[0]).winReason).toBe('misguessed')
  })

  /* a third way out of the last stand: Mr. White just leaves instead of
     guessing. removePlayer -> forfeit sets p.alive = false and calls
     settleOrContinue(), which by then sees mw === 0 and skips the last-stand
     branch entirely — the flag has to already be set from when the last
     stand began, not from a guess/timeout exit that never runs here. */
  it('gives an abandoned last-stand guess (Mr. White leaves) "misguessed" too', () => {
    vi.useFakeTimers()
    const room = new Room('MISG4', () => {})
    const ids = ['A', 'B', 'C', 'D'].map((n, i) => {
      const r = room.addPlayer(n, i, `user-${n}`)
      if ('error' in r) throw new Error(r.error)
      return r.id
    })
    for (const id of ids) room.setReady(id, true)
    expect(room.start(ids[0])).toBeNull()
    vi.runOnlyPendingTimers() // reveal -> describing
    walkDescribing(room)
    vi.runOnlyPendingTimers() // discussion -> voting
    const undercover = ids.find((id) => room.players.get(id)!.role === 'undercover')!
    voteOut(room, ids, undercover)
    vi.runOnlyPendingTimers() // result -> round 2 (2 civilians + mr white left)
    walkDescribing(room)
    vi.runOnlyPendingTimers() // discussion -> voting
    const civs = ids.filter((id) => room.players.get(id)!.role === 'civilian')
    voteOut(room, ids.filter((id) => room.players.get(id)!.alive), civs[0]) // 1 civilian left with mr white -> last stand
    vi.runOnlyPendingTimers() // result -> mrwhite_guess
    expect(room.phase).toBe('mrwhite_guess')
    const mrwhite = ids.find((id) => room.players.get(id)!.role === 'mrwhite')!
    room.removePlayer(mrwhite) // leaves instead of guessing
    vi.useRealTimers()

    expect(room.phase).toBe('game_over')
    expect(room.winner).toBe('civilian')
    expect(room.snapshotFor(ids[0]).winReason).toBe('misguessed')
  })

  /* the entry-set flag is true for the whole mrwhite_guess phase, including
     endings that have nothing to do with the guess: the OTHER last-stand
     survivor can quit instead. That resolves via checkWin's uc===0&&civ===0
     'mrwhite' case, a win Mr. White never guessed for and never failed at —
     the stale flag must not override it into 'misguessed'. */
  it('calls it "outnumbered", not "misguessed", when the other last-stand survivor leaves', () => {
    vi.useFakeTimers()
    const room = new Room('QUIT', () => {})
    const ids = ['A', 'B', 'C', 'D'].map((n, i) => {
      const r = room.addPlayer(n, i, `user-${n}`)
      if ('error' in r) throw new Error(r.error)
      return r.id
    })
    const mrwhite = toLastStand(room, ids)
    const other = ids.filter((id) => room.players.get(id)!.alive && id !== mrwhite)[0]
    room.removePlayer(other) // the survivor beside Mr. White quits instead of Mr. White guessing
    vi.useRealTimers()

    expect(room.phase).toBe('game_over')
    expect(room.winner).toBe('mrwhite')
    expect(room.snapshotFor(ids[0]).winReason).toBe('outnumbered')
  })
})

/* Fix: checkWin awards the undercover a win at uc > civ — outnumbered civilians
   with survivors still at the table, the common case — but the reason used
   the total-wipeout proxy instead, so an ordinary majority win reported the
   vague "the undercover survived". */
describe('undercover win reason: outnumbered vs survived', () => {
  it('calls an undercover majority win "outnumbered" while civilians are still alive', () => {
    vi.useFakeTimers()
    const room = new Room('OUTN', () => {})
    const ids = ['A', 'B', 'C', 'D', 'E'].map((n, i) => {
      const r = room.addPlayer(n, i, `user-${n}`)
      if ('error' in r) throw new Error(r.error)
      return r.id
    })
    room.updateSettings(ids[0], { undercovers: 2, mrWhites: 0 })
    for (const id of ids) room.setReady(id, true)
    expect(room.start(ids[0])).toBeNull()
    vi.runOnlyPendingTimers() // reveal -> describing
    walkDescribing(room)
    vi.runOnlyPendingTimers() // discussion -> voting
    const civs = ids.filter((id) => room.players.get(id)!.role === 'civilian')
    voteOut(room, ids, civs[0])
    vi.runOnlyPendingTimers() // result -> round 2
    walkDescribing(room)
    vi.runOnlyPendingTimers() // discussion -> voting
    voteOut(room, ids.filter((id) => room.players.get(id)!.alive), civs[1]) // 2 undercovers now outnumber the 1 remaining civilian
    vi.runOnlyPendingTimers() // result -> game over
    vi.useRealTimers()

    expect(room.phase).toBe('game_over')
    expect(room.winner).toBe('undercover')
    expect(room.snapshotFor(ids[0]).winReason).toBe('outnumbered')
  })

  it('still calls the unplayable 1-v-1 stalemate "survived"', () => {
    vi.useFakeTimers()
    const room = new Room('SURV', () => {})
    const ids = ['A', 'B', 'C', 'D'].map((n, i) => {
      const r = room.addPlayer(n, i, `user-${n}`)
      if ('error' in r) throw new Error(r.error)
      return r.id
    })
    room.updateSettings(ids[0], { undercovers: 1, mrWhites: 0 })
    for (const id of ids) room.setReady(id, true)
    expect(room.start(ids[0])).toBeNull()
    vi.runOnlyPendingTimers() // reveal -> describing
    walkDescribing(room)
    vi.runOnlyPendingTimers() // discussion -> voting
    const civs = ids.filter((id) => room.players.get(id)!.role === 'civilian')
    voteOut(room, ids, civs[0])
    vi.runOnlyPendingTimers() // result -> round 2 (1 undercover vs 2 civilians)
    walkDescribing(room)
    vi.runOnlyPendingTimers() // discussion -> voting
    voteOut(room, ids.filter((id) => room.players.get(id)!.alive), civs[1]) // down to 1 undercover vs 1 civilian
    vi.runOnlyPendingTimers() // result -> game over
    vi.useRealTimers()

    expect(room.phase).toBe('game_over')
    expect(room.winner).toBe('undercover')
    expect(room.snapshotFor(ids[0]).winReason).toBe('survived')
  })
})

/* A player voted out mid-match, who then closes the tab, still played the whole
   match: the record, the round verdict, the civilian bonus and their own replay
   all key off their seat. Deleting it lost every one of those — and keeping it
   is what puts a departed player in reach of migrateHost, so the host handoff
   is part of the same fixture. */
describe('a dead player who leaves keeps their seat', () => {
  /** Round 1 votes Mr. White out; they are then made host and leave; round 2
      votes the undercover out and the civilians win. */
  function playWithDeadLeaver(userIds: string[]) {
    let rec: MatchEndRecord | undefined
    vi.useFakeTimers()
    const room = new Room('LEAV', () => {}, (r) => { rec = r; return {} })
    const ids = userIds.map((u, i) => {
      const r = room.addPlayer(`P${i}`, i, u)
      if ('error' in r) throw new Error(r.error)
      return r.id
    })
    room.updateSettings(ids[0], { undercovers: 1, mrWhites: 1 })
    for (const id of ids) room.setReady(id, true)
    expect(room.start(ids[0])).toBeNull()
    vi.runOnlyPendingTimers() // reveal -> describing
    walkDescribing(room)
    vi.runOnlyPendingTimers() // discussion -> voting
    const leaver = ids.find((id) => room.players.get(id)!.role === 'mrwhite')!
    const leaverUser = room.players.get(leaver)!.userId!
    voteOut(room, ids, leaver)
    vi.runOnlyPendingTimers() // result -> mrwhite_guess
    expect(room.phase).toBe('mrwhite_guess')
    vi.runOnlyPendingTimers() // guess times out -> round 2
    expect(room.round).toBe(2)
    // the departing seat is the host: migrateHost must not re-elect them
    for (const p of room.players.values()) p.isHost = p.id === leaver
    room.removePlayer(leaver)
    walkDescribing(room)
    vi.runOnlyPendingTimers() // discussion -> voting
    // `?.` not `!`: before the fix the leaver's seat is gone from the map, and
    // this fixture must reach its assertions rather than die on a TypeError
    const uc = ids.find((id) => room.players.get(id)?.role === 'undercover')!
    voteOut(room, ids.filter((id) => room.players.get(id)?.alive), uc)
    vi.runOnlyPendingTimers() // result -> game over
    vi.useRealTimers()
    expect(room.phase).toBe('game_over')
    expect(room.winner).toBe('civilian')
    return { room, ids, leaver, leaverUser, rec: rec! }
  }

  const users = ['u0', 'u1', 'u2', 'u3', 'u4']

  it('records the seat of a player voted out who then left', () => {
    const { rec, leaver } = playWithDeadLeaver(users)
    expect(rec.players).toHaveLength(5)
    expect(rec.players.find((p) => p.playerId === leaver)).toBeDefined()
    expect(rec.players.find((p) => p.playerId === leaver)!.survived).toBe(false)
  })

  it('names them in the round that eliminated them', () => {
    const { rec, leaverUser } = playWithDeadLeaver(users)
    const summary = buildMatchSummary(rec)
    expect(summary.rounds[0].eliminatedId).toBe(leaverUser)
    expect(summary.rounds[0].revealedRole).toBe('mrwhite')
  })

  it('pays the civilians the correct-vote bonus for that round', () => {
    const { rec } = playWithDeadLeaver(users)
    const summary = buildMatchSummary(rec)
    const awards = awardCoins({
      winner: rec.winner,
      players: rec.players.map((p) => ({ userId: p.userId!, role: p.role, survived: p.survived })),
      rounds: summary.rounds.map((r) => ({
        votes: r.votes, eliminatedId: r.eliminatedId, revealedRole: r.revealedRole,
      })),
    })
    // finish 10 + win 20 + two correct votes (Mr. White in round 1, the
    // undercover in round 2) at 5 each
    for (const p of rec.players.filter((x) => x.role === 'civilian')) {
      expect(awards[p.userId!]).toBe(40)
    }
  })

  it('gives the leaver a match_players row they can open', () => {
    const db = openDb(':memory:')
    const accounts = ['P0', 'P1', 'P2', 'P3', 'P4'].map((n) => createDevUser(db, n).id)
    const { rec, leaverUser } = playWithDeadLeaver(accounts)
    recordMatch(db, buildMatchRecord(rec, {}, 'm-leaver'))
    expect(getReplay(db, 'm-leaver', leaverUser)).not.toBeNull()
  })

  it('hands the host to a seat that is still at the table', () => {
    const { room, leaver } = playWithDeadLeaver(users)
    expect(room.players.has(leaver)).toBe(true)
    expect(room.players.get(leaver)!.isHost).toBe(false)
    const hosts = [...room.players.values()].filter((p) => p.isHost)
    expect(hosts).toHaveLength(1)
    expect(hosts[0].connected).toBe(true)
    // the point of the handoff: the room can still start the next match
    expect(room.playAgain(hosts[0].id)).toBeNull()
  })
})

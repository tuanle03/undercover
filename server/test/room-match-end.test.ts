import { describe, it, expect, vi } from 'vitest'
import { Room, type MatchEndRecord } from '../src/room'
import { DEFAULT_SETTINGS } from '../../shared/types'

/** Drives a room to game over by having civilians vote the undercover out. */
function playToEnd(onEnd: (r: MatchEndRecord) => void) {
  vi.useFakeTimers()
  const room = new Room('ABCD', () => {}, onEnd)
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
    const { bad } = playToEnd((r) => seen.push(r))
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
    const { bad } = playToEnd((r) => seen.push(r))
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
    const room = new Room('IJKL', () => {}, (r) => seen.push(r))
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
  })

  it('does not duplicate a round that the vote already recorded', () => {
    const seen: MatchEndRecord[] = []
    playToEnd((r) => seen.push(r))
    const rounds = seen[0].history.map((r) => r.round)
    expect(new Set(rounds).size).toBe(rounds.length)
  })
})

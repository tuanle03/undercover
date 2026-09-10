import { describe, it, expect } from 'vitest'
import { buildMatchRecord, isRecordable } from '../src/match'
import { DEFAULT_SETTINGS, type Winner } from '../../shared/types'
import type { MatchEndRecord } from '../src/room'

const end = (over: Partial<MatchEndRecord> = {}): MatchEndRecord => ({
  code: 'ABCD',
  startedAt: 1_000,
  endedAt: 2_000,
  winner: 'civilian' as Winner,
  rounds: 1,
  startedSeats: 4,
  settings: DEFAULT_SETTINGS,
  players: [
    { playerId: 'p1', userId: 'u1', nickname: 'A', avatarIdx: 0, role: 'undercover', word: 'bún', survived: false },
    { playerId: 'p2', userId: 'u2', nickname: 'B', avatarIdx: 1, role: 'civilian', word: 'phở', survived: true },
    { playerId: 'p3', userId: 'u3', nickname: 'C', avatarIdx: 2, role: 'civilian', word: 'phở', survived: true },
    { playerId: 'p4', userId: 'u4', nickname: 'D', avatarIdx: 3, role: 'civilian', word: 'phở', survived: true },
  ],
  history: [{
    round: 1,
    clues: [{ playerId: 'p2', text: 'nóng' }],
    votes: [{ voterId: 'p2', target: 'p1' }, { voterId: 'p3', target: 'skip' }],
    counts: { p1: 1, skip: 1 },
    eliminatedId: 'p1',
    revealedRole: 'undercover',
  }],
  ...over,
})

describe('isRecordable', () => {
  it('accepts a normal four-player match', () => {
    expect(isRecordable(end())).toBe(true)
  })

  it('rejects a match that started below the minimum seat count', () => {
    expect(isRecordable(end({ startedSeats: 3 }))).toBe(false)
  })

  it('rejects a match where a seat has no account', () => {
    const e = end()
    e.players[0].userId = null
    expect(isRecordable(e)).toBe(false)
  })
})

describe('buildMatchRecord', () => {
  it('rewrites every player id into a user id', () => {
    const rec = buildMatchRecord(end(), { u1: 10, u2: 30, u3: 30, u4: 30 }, 'm1')
    expect(rec.id).toBe('m1')
    expect(rec.summary.players.map((p) => p.userId)).toEqual(['u1', 'u2', 'u3', 'u4'])
    const round = rec.summary.rounds[0]
    expect(round.clues[0].userId).toBe('u2')
    expect(round.votes).toEqual([{ voterId: 'u2', target: 'u1' }, { voterId: 'u3', target: 'skip' }])
    expect(round.counts).toEqual({ u1: 1, skip: 1 })
    expect(round.eliminatedId).toBe('u1')
  })

  it('marks the winning side and carries the awarded coins', () => {
    const rec = buildMatchRecord(end(), { u1: 10, u2: 30, u3: 30, u4: 30 }, 'm1')
    expect(rec.players.find((p) => p.userId === 'u1')).toMatchObject({ won: false, coins: 10, survived: false })
    expect(rec.players.find((p) => p.userId === 'u2')).toMatchObject({ won: true, coins: 30, role: 'civilian' })
  })

  it('an undercover win does not carry Mr. White along — its own faction now', () => {
    const e = end({ winner: 'undercover' })
    e.players[3] = { ...e.players[3], role: 'mrwhite', word: undefined }
    const rec = buildMatchRecord(e, {}, 'm1')
    expect(rec.players.find((p) => p.userId === 'u1')!.won).toBe(true)   // undercover
    expect(rec.players.find((p) => p.userId === 'u4')!.won).toBe(false)  // mrwhite, own faction
    expect(rec.players.find((p) => p.userId === 'u2')!.won).toBe(false)  // civilian
  })

  it('counts a Mr. White solo win for nobody else', () => {
    const e = end({ winner: 'mrwhite' })
    e.players[3] = { ...e.players[3], role: 'mrwhite', word: undefined }
    const rec = buildMatchRecord(e, {}, 'm1')
    expect(rec.players.find((p) => p.userId === 'u4')!.won).toBe(true)   // mrwhite
    expect(rec.players.find((p) => p.userId === 'u1')!.won).toBe(false)  // undercover
    expect(rec.players.find((p) => p.userId === 'u2')!.won).toBe(false)  // civilian
  })

  it('maps the Mr. White guess', () => {
    const rec = buildMatchRecord(
      end({ mrWhiteGuess: { playerId: 'p1', word: 'phở', correct: true } }), {}, 'm1',
    )
    expect(rec.summary.mrWhiteGuess).toEqual({ userId: 'u1', word: 'phở', correct: true })
  })

  it('refuses to build a record for a match that should never have been recorded', () => {
    const e = end()
    e.players[0] = { ...e.players[0], userId: null }
    expect(() => buildMatchRecord(e, {}, 'm1')).toThrow('MATCH_NOT_RECORDABLE')
  })
})

describe('buildMatchRecord win reason', () => {
  it('carries the reason the room decided on', () => {
    expect(buildMatchRecord(end({ winReason: 'exposed' }), {}, 'm1').winReason).toBe('exposed')
  })

  it('leaves it undefined when the room never established one', () => {
    expect(buildMatchRecord(end(), {}, 'm1').winReason).toBeUndefined()
  })
})

import { describe, it, expect } from 'vitest'
import { youWon, resultHeadline, resultReason, coinLineLabel, payoutTotal } from '../src/stage/result-format'

const t = (k: string, p?: Record<string, string | number>) =>
  p ? `${k}{${Object.entries(p).map(([a, b]) => `${a}=${b}`).join(',')}}` : k

const base = (over = {}) => ({
  code: 'ABCD', phase: 'game_over', round: 3, settings: {} as never,
  you: { id: 'me', alive: false, isHost: false, role: 'civilian' },
  players: [], winner: 'civilian', winReason: 'exposed',
  ...over,
}) as never

describe('youWon', () => {
  it('matches your role against the winning side', () => {
    expect(youWon(base())).toBe(true)
    expect(youWon(base({ you: { id: 'me', alive: false, isHost: false, role: 'undercover' } }))).toBe(false)
    expect(youWon(base({ winner: 'mrwhite', you: { id: 'me', alive: true, isHost: false, role: 'mrwhite' } }))).toBe(true)
  })
  it('is false when your role is unknown', () => {
    expect(youWon(base({ you: { id: 'me', alive: true, isHost: false } }))).toBe(false)
  })
})

describe('resultHeadline', () => {
  it('speaks to the player first', () => {
    expect(resultHeadline(base(), t)).toEqual({ text: 'res_you_won', won: true })
    expect(resultHeadline(base({ winner: 'undercover' }), t)).toEqual({ text: 'res_you_lost', won: false })
  })
})

describe('resultReason', () => {
  it('names the round the impostors were voted out', () => {
    expect(resultReason(base(), t)).toBe('res_side_won{side=side_civilian} — res_exposed{n=3}')
  })
  it('covers every reason', () => {
    expect(resultReason(base({ winner: 'undercover', winReason: 'survived' }), t)).toContain('res_survived')
    expect(resultReason(base({ winner: 'mrwhite', winReason: 'guessed' }), t)).toContain('res_guessed')
    expect(resultReason(base({ winner: 'undercover', winReason: 'misguessed' }), t)).toContain('res_misguessed')
    expect(resultReason(base({ winner: 'mrwhite', winReason: 'outnumbered' }), t)).toContain('res_outnumbered')
    expect(resultReason(base({ winReason: 'deadlock' }), t)).toContain('res_deadlock')
    // an unknown future reason must fall back to the bare side line, never borrow another reason's words
    expect(resultReason(base({ winReason: 'nonesuch' as never }), t)).toBe('res_side_won{side=side_civilian}')
  })
  it('falls back to the side alone when the server sent no reason', () => {
    expect(resultReason(base({ winReason: undefined }), t)).toBe('res_side_won{side=side_civilian}')
  })
  it('pins the new role-neutral res_exposed wording', () => {
    expect(resultReason(base(), t)).toContain('res_exposed{n=3}')
  })
})

describe('coinLineLabel', () => {
  it('prefixes the table key', () => {
    expect(coinLineLabel('daily', t)).toBe('coin_daily')
  })
})

describe('payoutTotal', () => {
  it('sums the lines and handles none', () => {
    expect(payoutTotal([{ key: 'finish', n: 10 }, { key: 'win', n: 20 }])).toBe(30)
    expect(payoutTotal([])).toBe(0)
  })
})

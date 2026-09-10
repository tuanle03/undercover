import { describe, it, expect } from 'vitest'
import { verdictLine, guessLine, replayHeadline, replayReason } from '../src/screens/replay-format'
import type { MatchSummary, ReplayView } from '../../shared/wire'

/* a fake t: returns the key with params inlined so assertions read the intent */
const t = (k: string, p?: Record<string, string | number>) =>
  p ? `${k}{${Object.entries(p).map(([a, b]) => `${a}=${b}`).join(',')}}` : k

const summary: MatchSummary = {
  players: [
    { userId: 'u1', nickname: 'Minh', avatarIdx: 0, role: 'undercover', word: 'trứng', survived: false },
    { userId: 'u2', nickname: 'Lan', avatarIdx: 1, role: 'mrwhite', survived: false },
  ],
  rounds: [],
}

describe('verdictLine', () => {
  it('names who went out and what they turned out to be', () => {
    const r = { round: 2, clues: [], votes: [], counts: {}, eliminatedId: 'u1', revealedRole: 'undercover' as const }
    expect(verdictLine(r, summary, t)).toBe('replay_out{name=Minh,role=role_undercover}')
  })

  it('says nobody went out on a tied vote', () => {
    const r = { round: 3, clues: [], votes: [], counts: {}, eliminatedId: null }
    expect(verdictLine(r, summary, t)).toBe('replay_nobody')
  })

  it('does not claim a role when the round recorded none', () => {
    // revealedRole is optional on the wire; an eliminated player with no
    // recorded role must not be reported as a Civilian
    const r = { round: 1, clues: [], votes: [], counts: {}, eliminatedId: 'u1' }
    expect(verdictLine(r, summary, t)).toBe('replay_out_norole{name=Minh}')
  })
})

describe('guessLine', () => {
  it('returns null when no Mr. White guessed', () => {
    expect(guessLine({ ...summary, mrWhiteGuess: undefined }, t)).toBeNull()
  })

  it('reads differently for a right and a wrong guess', () => {
    const right = guessLine({ ...summary, mrWhiteGuess: { userId: 'u2', word: 'trứng', correct: true } }, t)
    const wrong = guessLine({ ...summary, mrWhiteGuess: { userId: 'u2', word: 'trứng', correct: false } }, t)
    expect(right).not.toBe(wrong)
    expect(right).toContain('replay_guess_right')
    expect(wrong).toContain('replay_guess_wrong')
  })
})

const view: ReplayView = {
  id: 'm1', roomCode: 'ABCD', endedAt: 0, rounds: 3, winner: 'civilian', winReason: 'exposed',
  me: { role: 'civilian', word: 'gà', won: true, coins: 30 },
  summary,
}

describe('replayHeadline / replayReason', () => {
  it('speaks the same two sentences the live result sheet does', () => {
    expect(replayHeadline(view, t)).toEqual({ text: 'res_you_won', won: true })
    // {n} is the match's round count, not the number of recorded rounds
    expect(replayReason(view, t)).toBe('res_side_won{side=side_civilian} — res_exposed{n=3}')
  })

  it('reports the recorded result, not one re-derived from the role', () => {
    // me.role civilian + winner civilian would derive a win, but the record —
    // written with the payout in one pass — says otherwise. The record wins,
    // or the screen says "you won" beside a zero payout.
    const lost = { ...view, me: { ...view.me, won: false, coins: 0 } }
    expect(replayHeadline(lost, t)).toEqual({ text: 'res_you_lost', won: false })
  })
})

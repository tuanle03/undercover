import { describe, it, expect } from 'vitest'
import { COIN_TABLE, awardCoins, awardCoinLines, type CoinInput } from '../src/coins'

// userId values are deliberately shaped like the account-id space (prefixed
// "user-"), distinct from the raw room-player-id space used in the negative
// test below (Important 3's real bug: index.ts once passed round votes in
// player-id space straight to awardCoins, which only ever compares against
// userId space — see 'ignores a vote whose id space does not match userId').
const base = (over: Partial<CoinInput> = {}): CoinInput => ({
  winner: 'civilian',
  players: [
    { userId: 'user-u1', role: 'undercover', survived: false },
    { userId: 'user-c1', role: 'civilian', survived: true },
    { userId: 'user-c2', role: 'civilian', survived: true },
    { userId: 'user-c3', role: 'civilian', survived: true },
  ],
  rounds: [],
  ...over,
})

describe('awardCoins', () => {
  it('pays everyone for finishing and the winners on top', () => {
    const got = awardCoins(base())
    expect(got['user-u1']).toBe(COIN_TABLE.finish)
    expect(got['user-c1']).toBe(COIN_TABLE.finish + COIN_TABLE.win)
  })

  it('pays a civilian for each vote that removed a bad player, up to the cap', () => {
    const rounds = Array.from({ length: 4 }, () => ({
      votes: [{ voterId: 'user-c1', target: 'user-u1' }, { voterId: 'user-c2', target: 'skip' }],
      eliminatedId: 'user-u1',
      revealedRole: 'undercover' as const,
    }))
    const got = awardCoins(base({ rounds }))
    expect(got['user-c1']).toBe(COIN_TABLE.finish + COIN_TABLE.win + COIN_TABLE.civilianVoteCap)
    expect(got['user-c2']).toBe(COIN_TABLE.finish + COIN_TABLE.win)
  })

  it('pays nothing extra for voting out a fellow civilian', () => {
    const got = awardCoins(base({
      rounds: [{
        votes: [{ voterId: 'user-c1', target: 'user-c3' }],
        eliminatedId: 'user-c3',
        revealedRole: 'civilian',
      }],
    }))
    expect(got['user-c1']).toBe(COIN_TABLE.finish + COIN_TABLE.win)
  })

  it('ignores a vote whose id space does not match userId (guards Important 3: a caller must map votes into userId space before calling awardCoins)', () => {
    // Same scenario as the cap test above, but the votes carry raw room-player
    // ids instead of the mapped account ids — exactly what index.ts's onMatchEnd
    // used to pass straight from end.history[].votes before the Important 3 fix.
    const rounds = [{
      votes: [{ voterId: 'player-c1', target: 'player-u1' }],
      eliminatedId: 'player-u1',
      revealedRole: 'undercover' as const,
    }]
    const got = awardCoins(base({ rounds }))
    // no bonus: voterId/target never equal any userId, so nothing matches
    expect(got['user-c1']).toBe(COIN_TABLE.finish + COIN_TABLE.win)
  })

  it('pays the undercover extra for winning and for surviving', () => {
    const got = awardCoins(base({
      winner: 'undercover',
      players: [
        { userId: 'user-u1', role: 'undercover', survived: true },
        { userId: 'user-c1', role: 'civilian', survived: false },
        { userId: 'user-c2', role: 'civilian', survived: true },
        { userId: 'user-c3', role: 'civilian', survived: false },
      ],
    }))
    expect(got['user-u1']).toBe(
      COIN_TABLE.finish + COIN_TABLE.win + COIN_TABLE.undercoverWin + COIN_TABLE.undercoverSurvive,
    )
    expect(got['user-c1']).toBe(COIN_TABLE.finish)
  })

  it('pays Mr. White for guessing the word, and for reaching the endgame alive', () => {
    const got = awardCoins({
      winner: 'mrwhite',
      players: [
        { userId: 'user-w1', role: 'mrwhite', survived: true },
        { userId: 'user-c1', role: 'civilian', survived: true },
        { userId: 'user-c2', role: 'civilian', survived: true },
        { userId: 'user-c3', role: 'civilian', survived: false },
      ],
      rounds: [],
    })
    expect(got['user-w1']).toBe(
      COIN_TABLE.finish + COIN_TABLE.win + COIN_TABLE.mrWhiteWin + COIN_TABLE.mrWhiteEndgame,
    )
  })

  it('adds the daily bonus only for the listed players', () => {
    const got = awardCoins(base({ dailyBonusFor: ['user-c1'] }))
    expect(got['user-c1']).toBe(COIN_TABLE.finish + COIN_TABLE.win + COIN_TABLE.daily)
    expect(got['user-c2']).toBe(COIN_TABLE.finish + COIN_TABLE.win)
  })
})

describe('awardCoinLines', () => {
  it('keeps the totals the pre-refactor awardCoins produced', () => {
    const totals = awardCoins({
      winner: 'civilian',
      players: [
        { userId: 'u1', role: 'civilian', survived: true },
        { userId: 'u2', role: 'undercover', survived: false },
      ],
      rounds: [
        { votes: [{ voterId: 'u1', target: 'u2' }], eliminatedId: 'u2', revealedRole: 'undercover' },
      ],
      dailyBonusFor: ['u1'],
    })
    // finish + win + one correct vote + daily
    expect(totals.u1).toBe(COIN_TABLE.finish + COIN_TABLE.win + COIN_TABLE.civilianCorrectVote + COIN_TABLE.daily)
    // finish only: lost, did not survive, no daily
    expect(totals.u2).toBe(COIN_TABLE.finish)
  })

  it('names every line it awards', () => {
    const lines = awardCoinLines({
      winner: 'civilian',
      players: [{ userId: 'u1', role: 'civilian', survived: true }],
      rounds: [{ votes: [{ voterId: 'u1', target: 'x' }], eliminatedId: 'x', revealedRole: 'undercover' }],
      dailyBonusFor: ['u1'],
    })
    expect(lines.u1.map((l) => l.key)).toEqual(['finish', 'win', 'civilianCorrectVote', 'daily'])
    expect(lines.u1.find((l) => l.key === 'finish')!.n).toBe(COIN_TABLE.finish)
  })

  it('collapses the capped civilian bonus into a single line', () => {
    const rounds = [1, 2, 3, 4].map((i) => ({
      votes: [{ voterId: 'u1', target: `bad${i}` }],
      eliminatedId: `bad${i}`,
      revealedRole: 'undercover' as const,
    }))
    const lines = awardCoinLines({
      winner: 'civilian',
      players: [{ userId: 'u1', role: 'civilian', survived: true }],
      rounds,
    })
    const bonus = lines.u1.filter((l) => l.key === 'civilianCorrectVote')
    expect(bonus).toHaveLength(1)
    expect(bonus[0].n).toBe(COIN_TABLE.civilianVoteCap)
  })

  it('omits lines worth nothing', () => {
    const lines = awardCoinLines({
      winner: 'undercover',
      players: [{ userId: 'u1', role: 'civilian', survived: false }],
      rounds: [],
    })
    expect(lines.u1.map((l) => l.key)).toEqual(['finish'])
  })
})

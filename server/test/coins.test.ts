import { describe, it, expect } from 'vitest'
import { COIN_TABLE, awardCoins, type CoinInput } from '../src/coins'

const base = (over: Partial<CoinInput> = {}): CoinInput => ({
  winner: 'civilian',
  players: [
    { userId: 'u1', role: 'undercover', survived: false },
    { userId: 'c1', role: 'civilian', survived: true },
    { userId: 'c2', role: 'civilian', survived: true },
    { userId: 'c3', role: 'civilian', survived: true },
  ],
  rounds: [],
  ...over,
})

describe('awardCoins', () => {
  it('pays everyone for finishing and the winners on top', () => {
    const got = awardCoins(base())
    expect(got.u1).toBe(COIN_TABLE.finish)
    expect(got.c1).toBe(COIN_TABLE.finish + COIN_TABLE.win)
  })

  it('pays a civilian for each vote that removed a bad player, up to the cap', () => {
    const rounds = Array.from({ length: 4 }, () => ({
      votes: [{ voterId: 'c1', target: 'u1' }, { voterId: 'c2', target: 'skip' }],
      eliminatedId: 'u1',
      revealedRole: 'undercover' as const,
    }))
    const got = awardCoins(base({ rounds }))
    expect(got.c1).toBe(COIN_TABLE.finish + COIN_TABLE.win + COIN_TABLE.civilianVoteCap)
    expect(got.c2).toBe(COIN_TABLE.finish + COIN_TABLE.win)
  })

  it('pays nothing extra for voting out a fellow civilian', () => {
    const got = awardCoins(base({
      rounds: [{
        votes: [{ voterId: 'c1', target: 'c3' }],
        eliminatedId: 'c3',
        revealedRole: 'civilian',
      }],
    }))
    expect(got.c1).toBe(COIN_TABLE.finish + COIN_TABLE.win)
  })

  it('pays the undercover extra for winning and for surviving', () => {
    const got = awardCoins(base({
      winner: 'undercover',
      players: [
        { userId: 'u1', role: 'undercover', survived: true },
        { userId: 'c1', role: 'civilian', survived: false },
        { userId: 'c2', role: 'civilian', survived: true },
        { userId: 'c3', role: 'civilian', survived: false },
      ],
    }))
    expect(got.u1).toBe(
      COIN_TABLE.finish + COIN_TABLE.win + COIN_TABLE.undercoverWin + COIN_TABLE.undercoverSurvive,
    )
    expect(got.c1).toBe(COIN_TABLE.finish)
  })

  it('pays Mr. White for guessing the word, and for reaching the endgame alive', () => {
    const got = awardCoins({
      winner: 'mrwhite',
      players: [
        { userId: 'w1', role: 'mrwhite', survived: true },
        { userId: 'c1', role: 'civilian', survived: true },
        { userId: 'c2', role: 'civilian', survived: true },
        { userId: 'c3', role: 'civilian', survived: false },
      ],
      rounds: [],
    })
    expect(got.w1).toBe(
      COIN_TABLE.finish + COIN_TABLE.win + COIN_TABLE.mrWhiteWin + COIN_TABLE.mrWhiteEndgame,
    )
  })

  it('adds the daily bonus only for the listed players', () => {
    const got = awardCoins(base({ dailyBonusFor: ['c1'] }))
    expect(got.c1).toBe(COIN_TABLE.finish + COIN_TABLE.win + COIN_TABLE.daily)
    expect(got.c2).toBe(COIN_TABLE.finish + COIN_TABLE.win)
  })
})

import type { Role, Winner } from '../../shared/types'

/** Every number the economy is balanced with. Tuning happens here and nowhere else. */
export const COIN_TABLE = {
  finish: 10,
  win: 20,
  civilianCorrectVote: 5,
  civilianVoteCap: 15,
  undercoverWin: 10,
  undercoverSurvive: 5,
  mrWhiteWin: 25,
  mrWhiteEndgame: 5,
  daily: 25,
} as const

export type CoinRound = {
  votes: { voterId: string; target: string }[]
  eliminatedId: string | null
  revealedRole?: Role
}

export type CoinInput = {
  winner: Winner
  players: { userId: string; role: Role; survived: boolean }[]
  rounds: CoinRound[]
  /** users who have not been paid a daily bonus yet today */
  dailyBonusFor?: string[]
}

const isWinner = (winner: Winner, role: Role): boolean =>
  winner === 'civilian' ? role === 'civilian'
  : winner === 'undercover' ? role === 'undercover' || role === 'mrwhite'
  : role === 'mrwhite'

export function awardCoins(input: CoinInput): Record<string, number> {
  const daily = new Set(input.dailyBonusFor ?? [])
  const aliveAtEnd = input.players.filter((p) => p.survived).length
  const out: Record<string, number> = {}

  for (const p of input.players) {
    let n = COIN_TABLE.finish
    const won = isWinner(input.winner, p.role)
    if (won) n += COIN_TABLE.win

    if (p.role === 'civilian') {
      let bonus = 0
      for (const r of input.rounds) {
        const badWentOut = r.eliminatedId !== null
          && (r.revealedRole === 'undercover' || r.revealedRole === 'mrwhite')
        if (!badWentOut) continue
        if (r.votes.some((v) => v.voterId === p.userId && v.target === r.eliminatedId)) {
          bonus += COIN_TABLE.civilianCorrectVote
        }
      }
      n += Math.min(COIN_TABLE.civilianVoteCap, bonus)
    }

    if (p.role === 'undercover') {
      if (won) n += COIN_TABLE.undercoverWin
      if (p.survived) n += COIN_TABLE.undercoverSurvive
    }

    if (p.role === 'mrwhite') {
      if (input.winner === 'mrwhite') n += COIN_TABLE.mrWhiteWin
      if (p.survived && aliveAtEnd <= 3) n += COIN_TABLE.mrWhiteEndgame
    }

    if (daily.has(p.userId)) n += COIN_TABLE.daily
    out[p.userId] = n
  }
  return out
}

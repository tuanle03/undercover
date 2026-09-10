import type { Role, Winner, CoinLine } from '../../shared/types'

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
  : winner === 'undercover' ? role === 'undercover'
  : role === 'mrwhite'

export function awardCoinLines(input: CoinInput): Record<string, CoinLine[]> {
  const daily = new Set(input.dailyBonusFor ?? [])
  const aliveAtEnd = input.players.filter((p) => p.survived).length
  const out: Record<string, CoinLine[]> = {}

  for (const p of input.players) {
    const lines: CoinLine[] = [{ key: 'finish', n: COIN_TABLE.finish }]
    const won = isWinner(input.winner, p.role)
    if (won) lines.push({ key: 'win', n: COIN_TABLE.win })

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
      const capped = Math.min(COIN_TABLE.civilianVoteCap, bonus)
      if (capped > 0) lines.push({ key: 'civilianCorrectVote', n: capped })
    }

    if (p.role === 'undercover') {
      if (won) lines.push({ key: 'undercoverWin', n: COIN_TABLE.undercoverWin })
      if (p.survived) lines.push({ key: 'undercoverSurvive', n: COIN_TABLE.undercoverSurvive })
    }

    if (p.role === 'mrwhite') {
      if (input.winner === 'mrwhite') lines.push({ key: 'mrWhiteWin', n: COIN_TABLE.mrWhiteWin })
      if (p.survived && aliveAtEnd <= 3) lines.push({ key: 'mrWhiteEndgame', n: COIN_TABLE.mrWhiteEndgame })
    }

    if (daily.has(p.userId)) lines.push({ key: 'daily', n: COIN_TABLE.daily })
    out[p.userId] = lines
  }
  return out
}

export function awardCoins(input: CoinInput): Record<string, number> {
  const lines = awardCoinLines(input)
  const out: Record<string, number> = {}
  for (const id of Object.keys(lines)) out[id] = lines[id].reduce((s, l) => s + l.n, 0)
  return out
}

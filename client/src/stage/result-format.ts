import type { CoinLine, Role, Winner, WinReason } from '../../../shared/types'

type T = (key: string, params?: Record<string, string | number>) => string

/* These take only the fields they read, not the whole ClientRoomState, so a
   replay — which has no live room — can compose the same two sentences instead
   of growing a second copy that drifts. TypeScript is structural, so the live
   state still satisfies both. */
type WonInput = { winner?: Winner; you: { role?: Role } }
type ReasonInput = { winner?: Winner; winReason?: WinReason; round: number }

export const youWon = (st: WonInput): boolean =>
  !!st.you.role && !!st.winner &&
  (st.winner === 'mrwhite' ? st.you.role === 'mrwhite' : st.you.role === st.winner)

export function resultHeadline(st: WonInput, t: T): { text: string; won: boolean } {
  const won = youWon(st)
  return { text: t(won ? 'res_you_won' : 'res_you_lost'), won }
}

export function resultReason(st: ReasonInput, t: T): string {
  const side = t('res_side_won', { side: t(`side_${st.winner}`) })
  if (!st.winReason) return side
  const why =
    st.winReason === 'exposed' ? t('res_exposed', { n: st.round })
    : st.winReason === 'survived' ? t('res_survived')
    : st.winReason === 'guessed' ? t('res_guessed')
    : st.winReason === 'misguessed' ? t('res_misguessed')
    : st.winReason === 'outnumbered' ? t('res_outnumbered')
    : st.winReason === 'deadlock' ? t('res_deadlock')
    : ''
  return why ? `${side} — ${why}` : side
}

export const coinLineLabel = (key: string, t: T): string => t(`coin_${key}`)

export const payoutTotal = (lines: CoinLine[]): number => lines.reduce((s, l) => s + l.n, 0)

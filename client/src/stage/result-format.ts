import type { ClientRoomState, CoinLine } from '../../../shared/types'

type T = (key: string, params?: Record<string, string | number>) => string

export const youWon = (st: ClientRoomState): boolean =>
  !!st.you.role && !!st.winner &&
  (st.winner === 'mrwhite' ? st.you.role === 'mrwhite' : st.you.role === st.winner)

export function resultHeadline(st: ClientRoomState, t: T): { text: string; won: boolean } {
  const won = youWon(st)
  return { text: t(won ? 'res_you_won' : 'res_you_lost'), won }
}

export function resultReason(st: ClientRoomState, t: T): string {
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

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

/* Keyed, not a `? :` chain: `satisfies` makes a seventh WinReason a compile
   error here instead of a side line that silently drops its reason — the same
   guard the server's store.ts already has on the way in. */
const REASON_KEY = {
  exposed: 'res_exposed',
  survived: 'res_survived',
  guessed: 'res_guessed',
  misguessed: 'res_misguessed',
  outnumbered: 'res_outnumbered',
  deadlock: 'res_deadlock',
} satisfies Record<WinReason, string>

export function resultReason(st: ReasonInput, t: T): string {
  const side = t('res_side_won', { side: t(`side_${st.winner}`) })
  if (!st.winReason) return side
  /* the lookup can still miss at runtime — a live socket carries whatever the
     server sent — and an unknown reason must read as no reason, never as
     another reason's words. Only res_exposed reads {n}; the rest ignore it. */
  const key = REASON_KEY[st.winReason] as string | undefined
  return key ? `${side} — ${t(key, { n: st.round })}` : side
}

export const coinLineLabel = (key: string, t: T): string => t(`coin_${key}`)

export const payoutTotal = (lines: CoinLine[]): number => lines.reduce((s, l) => s + l.n, 0)

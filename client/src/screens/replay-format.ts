import type { MatchSummary, ReplayView } from '../../../shared/wire'
import { resultHeadline, resultReason } from '../stage/result-format'

type T = (key: string, params?: Record<string, string | number>) => string
type RoundSummary = MatchSummary['rounds'][number]

export const nameOf = (id: string, s: MatchSummary): string =>
  s.players.find((p) => p.userId === id)?.nickname ?? id

/** What a round ended in. `revealedRole` is optional on the wire, so a round
    that recorded no role says only that the player went out — reporting an
    absent role as "Civilian" would be stating a guess as fact. */
export function verdictLine(r: RoundSummary, s: MatchSummary, t: T): string {
  if (!r.eliminatedId) return t('replay_nobody')
  const name = nameOf(r.eliminatedId, s)
  return r.revealedRole
    ? t('replay_out', { name, role: t(`role_${r.revealedRole}`) })
    : t('replay_out_norole', { name })
}

/** Mr. White's final guess, or null if nobody guessed. Right and wrong are
    separate keys, not one sentence plus a ✅/❌ the reader has to decode. */
export function guessLine(s: MatchSummary, t: T): string | null {
  const g = s.mrWhiteGuess
  if (!g) return null
  return t(g.correct ? 'replay_guess_right' : 'replay_guess_wrong', { name: nameOf(g.userId, s), word: g.word })
}

export const replayHeadline = (v: ReplayView, t: T): { text: string; won: boolean } =>
  resultHeadline({ winner: v.winner, you: { role: v.me.role } }, t)

export const replayReason = (v: ReplayView, t: T): string =>
  // `round` feeds res_exposed's {n}: the round the impostors were voted out.
  // The live sheet passes state.round, the round the match ended in; the
  // replay's equivalent is v.rounds, the match's round count. They are the same
  // number only because a match ends in its last round — pass v.rounds, not
  // v.summary.rounds.length (rounds recorded) or anything else.
  resultReason({ winner: v.winner, winReason: v.winReason, round: v.rounds }, t)

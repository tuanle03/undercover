import type { MatchSummary, ReplayView } from '../../../shared/wire'
import { resultReason } from '../stage/result-format'

type T = (key: string, params?: Record<string, string | number>) => string
type RoundSummary = MatchSummary['rounds'][number]

/* MatchSummary is a JSON blob read back out of the database, not a live value,
   so a corrupt or future-schema row can name a userId that has no seat. A dash
   reads as "unknown"; the raw id would read as a broken sentence. */
export const nameOf = (id: string, s: MatchSummary): string =>
  s.players.find((p) => p.userId === id)?.nickname ?? '—'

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

/** `v.me.won` is not a second opinion about who won — it is the record, written
    alongside `coins` in one pass when the match ended. Re-deriving it from role
    and winner (as `youWon` does for the live sheet, which has no record yet)
    would be a second implementation nothing links to the first: an edit to the
    server's win rule would leave this one printing "you won" over a zero
    payout. The two key literals are duplicated on purpose — a literal shows up
    in any diff touching this file, a diverging boolean expression does not. */
export const replayHeadline = (v: ReplayView, t: T): { text: string; won: boolean } =>
  ({ text: t(v.me.won ? 'res_you_won' : 'res_you_lost'), won: v.me.won })

export const replayReason = (v: ReplayView, t: T): string =>
  // `round` feeds res_exposed's {n}: the round the impostors were voted out.
  // The live sheet passes state.round, the round the match ended in; the
  // replay's equivalent is v.rounds, the match's round count. They are the same
  // number only because a match ends in its last round — pass v.rounds, not
  // v.summary.rounds.length (rounds recorded) or anything else.
  resultReason({ winner: v.winner, winReason: v.winReason, round: v.rounds }, t)

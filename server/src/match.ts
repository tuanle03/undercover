import { MIN_PLAYERS, type Role, type Winner } from '../../shared/types'
import type { MatchEndRecord } from './room'
import type { MatchRecord, MatchSummary } from './store'

/** A match counts only when four real accounts played it to the end. */
export function isRecordable(end: MatchEndRecord): boolean {
  return end.startedSeats >= MIN_PLAYERS && end.players.every((p) => !!p.userId)
}

const won = (winner: Winner, role: Role): boolean =>
  winner === 'civilian' ? role === 'civilian'
  : winner === 'undercover' ? role === 'undercover'
  : role === 'mrwhite'

/**
 * Translates a match's round history from room-player ids into user ids —
 * the space every persisted record (and the coin table) is keyed in.
 * Exported on its own so callers that need round data BEFORE awards are known
 * (awardCoins needs vote ids in user-id space) don't hand-roll this map again.
 */
export function buildMatchSummary(end: MatchEndRecord): MatchSummary {
  const uid = new Map(end.players.map((p) => [p.playerId, p.userId!]))
  /** vote targets are a player id or the literal 'skip' */
  const target = (t: string): string => uid.get(t) ?? t

  return {
    players: end.players.map((p) => ({
      userId: p.userId!, nickname: p.nickname, avatarIdx: p.avatarIdx,
      role: p.role, word: p.word, survived: p.survived,
    })),
    rounds: end.history.map((r) => ({
      round: r.round,
      clues: r.clues.map((c) => ({ userId: uid.get(c.playerId)!, text: c.text })),
      votes: r.votes.map((v) => ({ voterId: uid.get(v.voterId)!, target: target(v.target) })),
      counts: Object.fromEntries(Object.entries(r.counts).map(([k, n]) => [target(k), n])),
      eliminatedId: r.eliminatedId ? uid.get(r.eliminatedId)! : null,
      revealedRole: r.revealedRole,
    })),
    mrWhiteGuess: end.mrWhiteGuess
      ? {
          userId: uid.get(end.mrWhiteGuess.playerId)!,
          word: end.mrWhiteGuess.word,
          correct: end.mrWhiteGuess.correct,
        }
      : undefined,
  }
}

export function buildMatchRecord(
  end: MatchEndRecord,
  awards: Record<string, number>,
  id: string,
): MatchRecord {
  // Callers gate on isRecordable(); this turns a missed gate into a loud failure
  // instead of a match record with null ids silently written to the database.
  if (!isRecordable(end)) throw new Error('MATCH_NOT_RECORDABLE')

  return {
    id,
    roomCode: end.code,
    startedAt: end.startedAt,
    endedAt: end.endedAt,
    winner: end.winner,
    winReason: end.winReason,
    rounds: end.rounds,
    settings: end.settings,
    summary: buildMatchSummary(end),
    players: end.players.map((p) => ({
      userId: p.userId!, nickname: p.nickname, avatarIdx: p.avatarIdx,
      role: p.role, word: p.word, survived: p.survived,
      won: won(end.winner, p.role), coins: awards[p.userId!] ?? 0,
    })),
  }
}

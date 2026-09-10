/** Shapes the HTTP API actually puts on the wire.
 *
 *  These were declared twice — once in server/src/store.ts's SQL mappers and
 *  again in each client screen that fetched them. They agreed, but nothing
 *  made them agree: a rename on the server compiled clean and rendered
 *  `undefined`. One declaration, imported by both sides, so it cannot.
 *
 *  Only shapes the client is meant to see belong here. */
import type { Role, Winner } from './types'

export type MatchListRow = {
  id: string; roomCode: string; endedAt: number; winner: Winner; rounds: number
  role: Role; word: string | null; survived: boolean; won: boolean; coins: number
}

export type RoleStat = { role: Role; played: number; won: number }

export type Stats = {
  played: number; won: number; coins: number
  byRole: RoleStat[]; streak: number; bestStreak: number
}

export type LeaderRow = {
  userId: string; displayName: string; avatarIdx: number
  coins: number; wins: number; played: number
}

/** `me` is a LeaderRow (userId), NOT the auth `Me` (id). Both halves live in
    one shape so they can never disagree about each other. */
export type LeaderboardResult = { rows: LeaderRow[]; me?: LeaderRow & { rank: number } }

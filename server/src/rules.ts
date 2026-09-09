import type { Role, RoomSettings, VoteRecord, Winner } from '../../shared/types'
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  PLACES,
  SETTINGS_LIMITS,
  WEATHER_THEMES,
  WORD_PACKS,
  maxUndercoversFor,
} from '../../shared/types'

export function clampSettings(patch: Partial<RoomSettings>, base: RoomSettings): RoomSettings {
  const out = { ...base }
  for (const key of Object.keys(SETTINGS_LIMITS) as (keyof typeof SETTINGS_LIMITS)[]) {
    const v = patch[key]
    if (typeof v !== 'number' || !Number.isFinite(v)) continue
    const [min, max] = SETTINGS_LIMITS[key]
    out[key] = Math.min(max, Math.max(min, Math.round(v)))
  }
  if (typeof patch.whiteNeverFirst === 'boolean') out.whiteNeverFirst = patch.whiteNeverFirst
  if (patch.wordPack !== undefined && (WORD_PACKS as readonly string[]).includes(patch.wordPack as string)) {
    out.wordPack = patch.wordPack as RoomSettings['wordPack']
  }
  if (patch.weather !== undefined) {
    out.weather =
      patch.weather === 'random' || (WEATHER_THEMES as readonly string[]).includes(patch.weather as string)
        ? (patch.weather as RoomSettings['weather'])
        : out.weather
  }
  if (patch.place !== undefined) {
    out.place =
      patch.place === 'random' || (PLACES as readonly string[]).includes(patch.place as string)
        ? (patch.place as RoomSettings['place'])
        : out.place
  }
  return out
}

export function validateStart(playerCount: number, s: RoomSettings): string | null {
  if (playerCount < MIN_PLAYERS) return 'NEED_MIN_PLAYERS'
  if (playerCount > MAX_PLAYERS) return 'TOO_MANY_PLAYERS'
  if (s.undercovers + s.mrWhites < 1) return 'NEED_ONE_BAD'
  if (
    s.undercovers > maxUndercoversFor(playerCount, s.mrWhites) ||
    playerCount - s.undercovers - s.mrWhites < 1
  ) {
    return 'TOO_MANY_BAD'
  }
  return null
}

export function assignRoles(
  ids: string[],
  s: RoomSettings,
  rand: () => number = Math.random,
): Map<string, Role> {
  const shuffled = [...ids]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }
  const roles = new Map<string, Role>()
  shuffled.forEach((id, i) => {
    roles.set(id, i < s.undercovers ? 'undercover' : i < s.undercovers + s.mrWhites ? 'mrwhite' : 'civilian')
  })
  return roles
}

/** Fisher-Yates on a copy; `rand` is injectable so tests can be deterministic. */
export function shuffleOrder(ids: string[], rand: () => number = Math.random): string[] {
  const out = [...ids]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export function tallyVotes(votes: VoteRecord[]): {
  eliminatedId: string | null
  counts: Record<string, number>
} {
  const counts: Record<string, number> = {}
  for (const v of votes) counts[v.target] = (counts[v.target] ?? 0) + 1
  const skip = counts['skip'] ?? 0
  let max = 0
  let leaders: string[] = []
  for (const [target, n] of Object.entries(counts)) {
    if (target === 'skip') continue
    if (n > max) {
      max = n
      leaders = [target]
    } else if (n === max) {
      leaders.push(target)
    }
  }
  if (max === 0 || leaders.length > 1 || skip >= max) return { eliminatedId: null, counts }
  return { eliminatedId: leaders[0], counts }
}

/** The three faction counts the win rules care about, alive only. */
export function aliveSides(players: { alive: boolean; role?: Role }[]): { uc: number; civ: number; mw: number } {
  const alive = players.filter((p) => p.alive)
  return {
    uc: alive.filter((p) => p.role === 'undercover').length,
    civ: alive.filter((p) => p.role === 'civilian').length,
    mw: alive.filter((p) => p.role === 'mrwhite').length,
  }
}

/**
 * Two players left and one of them is Mr. White: no vote can resolve that, so
 * Mr. White spends a final guess instead. Correct wins outright; wrong hands
 * the match to whichever faction the other survivor belongs to.
 */
export function mrWhiteLastStand(players: { alive: boolean; role?: Role }[]): boolean {
  const { uc, civ, mw } = aliveSides(players)
  return mw === 1 && uc + civ === 1
}

/** The faction that takes a last stand Mr. White got wrong. */
export function lastStandWinner(players: { alive: boolean; role?: Role }[]): 'civilian' | 'undercover' {
  return aliveSides(players).uc > 0 ? 'undercover' : 'civilian'
}

export function checkWin(players: { alive: boolean; role?: Role }[]): Winner | null {
  const { uc, civ, mw } = aliveSides(players)
  if (uc === 0 && mw === 0) return 'civilian' /* no impostor of any kind left */
  if (uc === 0 && civ === 0) return 'mrwhite' /* Mr. White outlived everyone */
  if (mrWhiteLastStand(players)) return null /* the final guess decides it */
  if (uc === 0 && mw > civ) return 'mrwhite' /* the Mr. Whites overran the table */
  if (uc > civ) return 'undercover' /* Mr. White counts for neither side */
  if (uc === 1 && civ === 1 && mw === 0) return 'undercover' /* unplayable 1-v-1 */
  return null
}

/**
 * A vote that sent nobody home, at a table where the undercovers already
 * match the civilians in number: the round can only repeat, so the ballots
 * themselves decide it. Every non-skip vote counts for the faction it was
 * aimed at — a ballot aimed at Mr. White still reads as the table spotting
 * the impostors, so it counts alongside undercover votes for attribution.
 * Returns null when the table still has the numbers to play another round.
 */
export function deadlockWinner(
  players: { id: string; alive: boolean; role?: Role }[],
  votes: VoteRecord[],
): 'civilian' | 'undercover' | null {
  const { uc, civ } = aliveSides(players)
  if (uc === 0 || uc < civ) return null
  const badIds = new Set(players.filter((p) => p.role === 'undercover' || p.role === 'mrwhite').map((p) => p.id))
  let vsBad = 0
  let vsCiv = 0
  for (const v of votes) {
    if (v.target === 'skip') continue
    if (badIds.has(v.target)) vsBad++
    else vsCiv++
  }
  return vsCiv >= vsBad ? 'undercover' : 'civilian'
}

export function normalizeGuess(s: string): string {
  return s.toLowerCase().trim().replace(/\s+/g, ' ')
}

export type Seat = { x: number; y: number; scale: number }

/**
 * Everyone sits around one table. You always take the near chair (270°); the rest
 * spread evenly across the far arc, so 4–10 players all read as a balanced ring.
 * Coordinates are percentages of the scene box; scale fakes depth (far = smaller).
 */
const NEAR_ANGLE = 270
const ARC_START = 212
const ARC_END = -32

const CX = 50
const CY = 63
const RX = 41
const RY = 19

export type SeatLayout = { seatOf: (playerId: string) => Seat }

/** Angles in degrees for a table of `count` players, `youIndex` taking the near chair. */
export function seatAngles(count: number, youIndex: number): number[] {
  const angles = new Array<number>(count)
  const guests = count - 1
  let g = 0
  for (let i = 0; i < count; i++) {
    if (i === youIndex) {
      angles[i] = NEAR_ANGLE
      continue
    }
    angles[i] = guests < 2 ? 90 : ARC_START + (ARC_END - ARC_START) * (g / (guests - 1))
    g++
  }
  return angles
}

/**
 * A seated character is ~12% of the scene wide on a phone, so the extreme
 * side chairs would hang past the room's edge and get clipped. Keep every seat
 * far enough in that the whole body and its nameplate stay inside.
 */
const X_MIN = 13
const X_MAX = 87

export function seatAt(angleDeg: number, isYou: boolean): Seat {
  const a = (angleDeg * Math.PI) / 180
  const sin = Math.sin(a)
  const x = Math.min(X_MAX, Math.max(X_MIN, CX + RX * Math.cos(a)))
  // far side sits a touch higher; the near chair drops so the table edge reads in front of you
  let y = CY - RY * sin - (sin > 0 ? 2 : 0)
  if (isYou) y += 5
  const depth = (sin + 1) / 2 // 1 = far side of the table
  return { x, y, scale: 1.02 - depth * 0.3 }
}

/** Seat lookup for a whole table at once. */
export function seatsFor(playerIds: string[], youId: string): Record<string, Seat> {
  const youIndex = Math.max(0, playerIds.indexOf(youId))
  const angles = seatAngles(playerIds.length, youIndex)
  const out: Record<string, Seat> = {}
  playerIds.forEach((id, i) => {
    out[id] = seatAt(angles[i], i === youIndex)
  })
  return out
}

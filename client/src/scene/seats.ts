export type Seat = { x: number; y: number; scale: number }

/** The measured room box the seats are laid out in. */
export type SceneBox = { w: number; h: number; phone: boolean }

/**
 * Everyone sits around one table. You always take the near chair (270°); the rest
 * spread evenly across the far arc, so 4–10 players all read as a balanced ring.
 *
 * The geometry is the approved mockup's, computed in pixels against the measured
 * room and then expressed as percentages: the ring radius is capped at 560px so
 * the chairs stay on the table's rim (the table itself caps at 1120px wide) no
 * matter how wide the screen gets.
 */
const NEAR_ANGLE = 270
const ARC_START = 212
const ARC_END = -32
const RIG_W = 110
const RIG_W_PHONE = 78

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

export function seatAt(angleDeg: number, isYou: boolean, box: SceneBox): Seat {
  const { w: W, h: H, phone } = box
  const cx = W * 0.5
  const cy = H * (phone ? 0.56 : 0.63)
  const rx = Math.min(W * (phone ? 0.44 : 0.46), 560)
  const ry = H * (phone ? 0.19 : 0.152) * 1.28

  const a = (angleDeg * Math.PI) / 180
  const sin = Math.sin(a)
  let x = cx + rx * Math.cos(a)
  // the far side sits a touch higher; the near chair drops so the table edge reads in front of you
  let y = cy - ry * sin - (sin > 0 ? H * 0.02 : 0)
  if (isYou) y += H * 0.052

  const depth = (sin + 1) / 2 // 1 = far side of the table
  const scale = 1.02 - depth * 0.3

  // keep the whole body and its nameplate inside the room on narrow screens
  const half = (phone ? RIG_W_PHONE : RIG_W) * scale * 0.55
  x = Math.min(W - half, Math.max(half, x))

  return { x: (x / W) * 100, y: (y / H) * 100, scale }
}

/** Seat lookup for a whole table at once. */
export function seatsFor(playerIds: string[], youId: string, box: SceneBox): Record<string, Seat> {
  const youIndex = Math.max(0, playerIds.indexOf(youId))
  const angles = seatAngles(playerIds.length, youIndex)
  const out: Record<string, Seat> = {}
  playerIds.forEach((id, i) => {
    out[id] = seatAt(angles[i], i === youIndex, box)
  })
  return out
}

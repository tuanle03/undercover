import { describe, it, expect } from 'vitest'
import { chipPositions, planRadial, ORDER, SELF_ORDER, type Box } from '../src/stage/interactions'
import { compose, seatSlots } from '../src/stage/world'

/* The approved design's hard promise: a character at the very edge of the
   screen keeps EVERY action. The radial may wrap into another ring and shrink
   its chips, but it must never truncate the set — and no chip may land under
   the notch or off-screen. */

const VIEWPORTS: [number, number, boolean][] = [
  [320, 568, true],
  [360, 640, true],
  [390, 844, true],
  [430, 932, true],
  [844, 390, true],
  [768, 1024, false],
  [1280, 800, false],
]
const ISLAND = { t: 59, r: 0, b: 34, l: 0 }
const FLAT = { t: 0, r: 0, b: 0, l: 0 }

const boxOf = (W: number, H: number, sa: typeof FLAT): Box => ({
  l: sa.l + 10,
  t: sa.t + 52,
  r: W - sa.r - 10,
  b: H - sa.b - 64,
})

/** every real seat position, at every viewport and player count */
const anchors = function* () {
  for (const [W, H, phone] of VIEWPORTS)
    for (const n of [4, 6, 8, 10])
      for (const sa of [FLAT, ISLAND]) {
        const c = compose(W, H, n, phone, sa)
        for (const s of seatSlots(c, n)) {
          const w = c.seatW * s.sc
          yield {
            W, H, phone, n, sa,
            box: boxOf(W, H, sa),
            anchor: { x: s.x, y: s.y - w * (s.self ? 0.62 : 0.66) },
            self: s.self,
            where: `${W}x${H} n=${n} sa=${sa.t} x=${Math.round(s.x)}`,
          }
        }
      }
}

describe('radial menu', () => {
  it('never drops an action, wherever the character sits', () => {
    for (const a of anchors()) {
      const count = a.self ? SELF_ORDER.length : ORDER.length
      const plan = planRadial(count, a.anchor, a.box, a.phone)
      const placed = plan.rows.reduce((s, r) => s + r.take, 0)
      expect(placed, `dropped an action at ${a.where}`).toBe(count)
    }
  })

  it('keeps every chip inside the safe box', () => {
    for (const a of anchors()) {
      const count = a.self ? SELF_ORDER.length : ORDER.length
      const plan = planRadial(count, a.anchor, a.box, a.phone)
      const half = plan.tsz / 2
      for (const c of chipPositions(plan, a.box)) {
        expect(c.x - half, `chip off left at ${a.where}`).toBeGreaterThanOrEqual(a.box.l - 1)
        expect(c.x + half, `chip off right at ${a.where}`).toBeLessThanOrEqual(a.box.r + 1)
        expect(c.y - half, `chip under the cutout at ${a.where}`).toBeGreaterThanOrEqual(a.box.t - 1)
        expect(c.y + half, `chip below the safe box at ${a.where}`).toBeLessThanOrEqual(a.box.b + 1)
      }
    }
  })

  it('never overlaps two chips', () => {
    for (const a of anchors()) {
      const count = a.self ? SELF_ORDER.length : ORDER.length
      const plan = planRadial(count, a.anchor, a.box, a.phone)
      const cs = chipPositions(plan, a.box)
      for (let i = 0; i < cs.length; i++)
        for (let j = i + 1; j < cs.length; j++)
          expect(Math.hypot(cs[i].x - cs[j].x, cs[i].y - cs[j].y), `chips ${i}/${j} overlap at ${a.where}`).toBeGreaterThan(
            plan.tsz * 0.92,
          )
    }
  })

  it('leaves the nameplate wedge below the character clear', () => {
    for (const a of anchors()) {
      const count = a.self ? SELF_ORDER.length : ORDER.length
      const plan = planRadial(count, a.anchor, a.box, a.phone)
      /* a head pinned against the cutout has no sky left; the design gives up
         the nameplate wedge there rather than lose an action */
      if (!plan.wedgeClear) continue
      for (const c of chipPositions(plan, a.box)) {
        const deg = (Math.atan2(plan.anchor.y - c.y, c.x - plan.anchor.x) * 180) / Math.PI
        const fromStraightDown = Math.abs(((deg + 360) % 360) - 270)
        expect(fromStraightDown, `chip sits on the nameplate at ${a.where}`).toBeGreaterThanOrEqual(54)
      }
    }
  })
})

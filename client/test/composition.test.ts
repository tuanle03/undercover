import { describe, it, expect } from 'vitest'
import { compose, seatSlots, NEAR_GAP, type Insets } from '../src/stage/world'

/* The three bugs this file exists to catch, all found in the prototypes:
   1. equal ANGLES bunch seats at the sides of a squashed ellipse
   2. a seat's half-width was ignored, so characters hung off narrow phones
   3. "you" must stay the nearest and largest figure at every size */

const VIEWPORTS: [number, number, boolean][] = [
  [320, 568, true],
  [360, 640, true],
  [390, 844, true],
  [430, 932, true],
  [844, 390, true], // landscape phone
  [768, 1024, false],
  [1280, 800, false],
  [1680, 1050, false],
]
const COUNTS = [4, 5, 6, 7, 8, 9, 10]
const ISLAND: Insets = { t: 59, r: 0, b: 34, l: 0 }
const FLAT: Insets = { t: 0, r: 0, b: 0, l: 0 }

const each = (fn: (W: number, H: number, n: number, sa: Insets, phone: boolean) => void) => {
  for (const [W, H, phone] of VIEWPORTS)
    for (const n of COUNTS) for (const sa of [FLAT, ISLAND]) fn(W, H, n, sa, phone)
}

describe('composition solver', () => {
  it('keeps every character inside the safe box', () => {
    each((W, H, n, sa, phone) => {
      const c = compose(W, H, n, phone, sa)
      for (const s of seatSlots(c, n)) {
        const half = (c.seatW * s.sc) / 2
        const where = `${W}x${H} n=${n} sa=${sa.t}`
        expect(s.x - half, `left ${where}`).toBeGreaterThanOrEqual(sa.l - 1)
        expect(s.x + half, `right ${where}`).toBeLessThanOrEqual(W - sa.r + 1)
        expect(s.y, `top ${where}`).toBeGreaterThanOrEqual(sa.t)
        expect(s.y, `bottom ${where}`).toBeLessThanOrEqual(H - sa.b)
      }
    })
  })

  it('seats you nearest the camera and largest in frame', () => {
    each((W, H, n, sa, phone) => {
      const slots = seatSlots(compose(W, H, n, phone, sa), n)
      const me = slots[0]
      expect(me.self).toBe(true)
      for (const s of slots.slice(1)) {
        expect(me.y).toBeGreaterThan(s.y)
        expect(me.sc).toBeGreaterThan(s.sc)
      }
    })
  })

  it('spaces guests by equal arc length, not equal angle', () => {
    /* walk the real ellipse between two seats — chords shorten over the sharply
       curved ends, so comparing chords would flag correct spacing as uneven */
    const arc = (c: { rx: number; ry: number }, t0: number, t1: number) => {
      let len = 0
      for (let i = 0; i < 64; i++) {
        const a = t0 + ((t1 - t0) * i) / 64, b = t0 + ((t1 - t0) * (i + 1)) / 64
        len += Math.hypot(c.rx * (Math.cos(b) - Math.cos(a)), c.ry * (Math.sin(b) - Math.sin(a)))
      }
      return len
    }
    each((W, H, n, sa, phone) => {
      const c = compose(W, H, n, phone, sa)
      const raw = seatSlots(c, n).slice(1).map((g) => Math.atan2((g.y - c.cy) / c.ry, (g.x - c.cx) / c.rx))
      if (raw.length < 3) return
      // the far arc crosses ±π; unwrap so neighbours stay adjacent
      const ts = raw.map((t, i) => t + 2 * Math.PI * raw.slice(0, i).filter((p, j) => raw[j + 1] < p).length)
      const gaps = ts.slice(1).map((t, i) => arc(c, ts[i], t))
      const spread = Math.max(...gaps) / Math.min(...gaps)
      expect(spread, `${W}x${H} n=${n}`).toBeLessThan(1.06)
    })
  })

  it('never overlaps two characters', () => {
    each((W, H, n, sa, phone) => {
      const c = compose(W, H, n, phone, sa)
      const slots = seatSlots(c, n)
      for (let i = 0; i < slots.length; i++)
        for (let j = i + 1; j < slots.length; j++) {
          const a = slots[i], b = slots[j]
          const need = ((c.seatW * a.sc) / 2 + (c.seatW * b.sc) / 2) * 0.62
          expect(Math.hypot(a.x - b.x, a.y - b.y), `${W}x${H} n=${n} ${i}/${j}`).toBeGreaterThan(need)
        }
    })
  })

  it('reserves the near arc for you alone', () => {
    const c = compose(390, 844, 8, true, ISLAND)
    for (const s of seatSlots(c, 8).slice(1)) {
      const deg = (Math.atan2(s.y - c.cy, s.x - c.cx) * 180) / Math.PI
      const fromNear = Math.abs(90 - deg)
      expect(fromNear).toBeGreaterThanOrEqual(NEAR_GAP - 1)
    }
  })
})

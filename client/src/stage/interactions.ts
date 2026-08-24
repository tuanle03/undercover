/* Character-first interactions, ported from the approved proto-v7 prototype.
   Tap a character and the actions bloom on a halo around THEM: five throwables
   for anyone else, six self-expressions for yourself. The radial never drops an
   action — it wraps into another ring and shrinks the chips instead — so an edge
   seat has exactly the same verbs as a centre one.

   Only the intent travels over the wire (see index.ts `throw:item` /
   `express:self`); every reaction below is re-derived locally on each client. */

import { handheld } from './world'
import type { Expression, ThrowItem } from '../../../shared/types'
import {
  chime,
  crack,
  gasp,
  laughS,
  pop,
  slosh,
  splat,
  squish,
  thud,
  water,
  whoosh,
} from './sound'

export type IxPlayer = { id: string; name: string; self: boolean; alive: boolean; _x: number; _y: number; _w: number }
export type IxHost = {
  stage: HTMLElement
  fx: HTMLElement
  W: () => number
  H: () => number
  insets: () => { t: number; r: number; b: number; l: number }
  players: () => IxPlayer[]
  byId: (id: string) => IxPlayer | undefined
  seatEl: (id: string) => HTMLElement | null
  /** attention/laughter weights, 0..1 — drives who reacts and how */
  persona: (id: string) => { a: number; l: number }
  centreX: () => number
  /** the phase register: which actions the current phase allows (proto-v4) */
  allowed: () => { throws: ThrowItem[]; self: Expression[] }
  /** fired when YOU pick an action: the caller sends it to the server */
  onThrow: (targetId: string, item: ThrowItem) => void
  onExpress: (key: Expression) => void
  label: (key: string) => string
}

const el = (tag: string, cls = '') => {
  const n = document.createElement(tag)
  if (cls) n.className = cls
  return n
}
const rnd = (n = 1) => Math.random() * n
const pick = <T,>(a: T[]): T | undefined => a[Math.floor(Math.random() * a.length)]
const RM = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/* ============ the five throwables ============ */
const ART: Record<string, string> = {
tomato:`<svg viewBox="0 0 26 26"><circle cx="13" cy="14" r="10" fill="#E23B3B"/><circle cx="10" cy="11" r="3" fill="rgba(255,255,255,.35)"/><path d="M13 4 l-4 2 l4 2 l4-2z" fill="#3B7A4E"/></svg>`,
 egg:`<svg viewBox="0 0 26 26"><ellipse cx="13" cy="14" rx="8" ry="10.5" fill="#FFF6E4"/><ellipse cx="10.5" cy="10" rx="2.6" ry="3.4" fill="rgba(255,255,255,.7)"/></svg>`,
 milktea:`<svg viewBox="0 0 26 30"><path d="M6 8 h14 l-1.6 18 a2 2 0 0 1-2 1.8h-6.8a2 2 0 0 1-2-1.8z" fill="#E8CBA8"/><path d="M6.6 14 h12.8 l-1 12 a2 2 0 0 1-2 1.8h-6.8a2 2 0 0 1-2-1.8z" fill="#C79A6B"/><rect x="5" y="5.4" width="16" height="3.4" rx="1.6" fill="#F2E7C9"/><circle cx="11" cy="23" r="1.7" fill="#3A2416"/><circle cx="15.6" cy="24.4" r="1.7" fill="#3A2416"/></svg>`,
 brick:`<svg viewBox="0 0 30 22"><rect x="1" y="3" width="28" height="16" rx="2" fill="#A34F3A"/><path d="M1 11 h28 M10 3 v8 M20 11 v8" stroke="rgba(0,0,0,.28)" stroke-width="2"/></svg>`,
 icecream:`<svg viewBox="0 0 26 30"><path d="M8 13 L13 29 L18 13z" fill="#D9A05B"/><circle cx="13" cy="10" r="7" fill="#FFE3EF"/><circle cx="10" cy="8" r="2.4" fill="rgba(255,255,255,.6)"/><circle cx="16" cy="6" r="2.2" fill="#FF9EC4"/></svg>`,
}
type ActDef = {
  labelKey: string; art: string; cd: number; dur: number; arc: number; spin: number
  sfx: () => void; res: string; shake: number; vic: Record<string, number>
}
const ACTS: Record<string, ActDef> = {
tomato:{labelKey:'act_tomato',art:'tomato',cd:2600,dur:540,arc:.9,spin:900,sfx:splat,res:'tomato',shake:0,vic:{duck:.35,wipe:.3,angry:.2,laugh:.15}},
 egg:{labelKey:'act_egg',art:'egg',cd:2600,dur:520,arc:.85,spin:520,sfx:crack,res:'egg',shake:0,vic:{freeze:.4,wipe:.3,shocked:.2}},
 milktea:{labelKey:'act_milktea',art:'milktea',cd:3000,dur:560,arc:.8,spin:420,sfx:slosh,res:'milktea',shake:0,vic:{freeze:.35,wipe:.35,shocked:.2}},
 brick:{labelKey:'act_brick',art:'brick',cd:4600,dur:400,arc:.4,spin:200,sfx:thud,res:'brick',shake:1,vic:{wobble:.6,shocked:.25,angry:.15}},
 icecream:{labelKey:'act_icecream',art:'icecream',cd:3200,dur:560,arc:.95,spin:300,sfx:squish,res:'icecream',shake:.2,vic:{freeze:.35,wipe:.3,shocked:.2,laugh:.15}},
}
export const ORDER: ThrowItem[] = ['tomato', 'egg', 'milktea', 'brick', 'icecream']

/* ============ self-expressions: what you do to yourself ============ */
type SelfDef = { labelKey: string; cls: string; ms: number; sfx: () => void; emote?: string; icon: string }
const SELF: Record<string, SelfDef> = {
wave:{labelKey:'ex_wave',cls:'ex-wave',ms:1300,sfx:pop,
  icon:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M7 13V6.5a1.5 1.5 0 0 1 3 0V12m0-1.5V5a1.5 1.5 0 0 1 3 0v6m0-1.5V7a1.5 1.5 0 0 1 3 0v7a6 6 0 0 1-12 0v-2"/><path d="M18 4c1.5 1 1.5 3 0 4"/></svg>`},
 laugh:{labelKey:'ex_laugh',cls:'rx-laugh',ms:1400,sfx:laughS,emote:'ha ha',
  icon:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M7 14c1.6 2.4 8.4 2.4 10 0"/><path d="M8 9.5 10.5 11 8 12.5M16 9.5 13.5 11 16 12.5"/></svg>`},
 clap:{labelKey:'ex_clap',cls:'ex-clap',ms:1200,sfx:pop,
  icon:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M9 14 5 10a1.6 1.6 0 0 1 2.3-2.3l3 3"/><path d="M15 14l4-4a1.6 1.6 0 0 0-2.3-2.3l-3 3"/><path d="M12 4v3M8 5l1 2M16 5l-1 2"/></svg>`},
 facepalm:{labelKey:'ex_facepalm',cls:'ex-facepalm',ms:1750,sfx:pop,
  icon:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M7 8c2 3 3 6 3 9"/><path d="M15 9v5M17.5 9.5v4"/></svg>`},
 shrug:{labelKey:'ex_shrug',cls:'ex-shrug',ms:1000,sfx:pop,emote:'¯\\_(ツ)_/¯',
  icon:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="7" r="3"/><path d="M5 19c0-3 1.5-5 3.5-6M19 19c0-3-1.5-5-3.5-6"/><path d="M4 11l-1.5-2M20 11l1.5-2"/></svg>`},
 drink:{labelKey:'ex_drink',cls:'ex-drink',ms:2050,sfx:water,
  icon:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M6 7h11l-1.4 12a2 2 0 0 1-2 1.8H9.4a2 2 0 0 1-2-1.8z"/><path d="M17 10h2.4a2.4 2.4 0 0 1 0 5H16.6"/></svg>`},
}
export const SELF_ORDER: Expression[] = ['wave', 'laugh', 'clap', 'facepalm', 'shrug', 'drink']

export type Box = { l: number; t: number; r: number; b: number }
export type Row = { rr: number; stepR: number; take: number; centre: number }

/** the widest run of directions from `a` that lands inside the safe box */
export function angleWindow(a: { x: number; y: number }, R: number, tsz: number, box: Box, keepWedge = true) {
  const pad = tsz * 0.62
  const ok: boolean[] = []
  for (let i = 0; i < 36; i++) {
    const ang = (i * 10 * Math.PI) / 180
    const x = a.x + R * Math.cos(ang), y = a.y - R * Math.sin(ang)
    /* the wedge under the character belongs to the nameplate */
    const clearOfPlate = !keepWedge || Math.abs(i * 10 - 270) >= 55
    ok.push(clearOfPlate && x > box.l + pad && x < box.r - pad && y > box.t + pad && y < box.b - pad)
  }
  if (ok.every(Boolean)) return { start: 0, span: 360, full: true, fits: true, wedgeClear: keepWedge }
  let best = { len: 0, start: 0 }
  for (let i = 0; i < 36; i++) {
    if (!ok[i]) continue
    let l = 0
    while (l < 36 && ok[(i + l) % 36]) l++
    if (l > best.len) best = { len: l, start: i }
    if (l >= 36) break
  }
  /* Nothing fits with the nameplate wedge reserved. Priorities, in order:
     never lose an action > stay inside the safe box > keep the plate clear.
     So give up the wedge before either of the other two. */
  if (!best.len) {
    if (keepWedge) return angleWindow(a, R, tsz, box, false)
    return { start: 60, span: 60, full: false, fits: false, wedgeClear: false }
  }
  return { start: best.start * 10, span: (best.len - 1) * 10, full: false, fits: true, wedgeClear: keepWedge }
}

/** Plan the rings. Each row is planned against its OWN radius — an inner ring
    needs more degrees per chip than an outer one — so a cramped edge seat
    spills outward into a second ring and the chips shrink, but the action set
    is never truncated. Returns the rows plus the chip size they assume. */
export function planRadial(count: number, anchor: { x: number; y: number }, box: Box, phone: boolean) {
  let tsz = phone ? 48 : 50
  let R = Math.min(phone ? 92 : 104, Math.min(box.r - box.l, box.b - box.t) * 0.3)
  /* keep shrinking until it fits: small chips beat a missing action */
  for (; tsz >= 30; tsz -= 4, R = Math.max(34, R - 7)) {
    /* pull the whole ring in until some direction is actually usable — a seat
       in a landscape phone's shallow band has very little sky above it */
    let R0 = R
    let at = anchor
    const fitAnchor = (rr: number) => {
      /* if the head is pinned against the cutout there is no room for a ring
         centred on it, so slide the ring down the body until it fits */
      const pad = rr + tsz * 0.62
      const lo = box.t + pad, hi = box.b - pad
      return lo > hi ? { x: anchor.x, y: (box.t + box.b) / 2 } : { x: anchor.x, y: Math.max(lo, Math.min(hi, anchor.y)) }
    }
    at = fitAnchor(R0)
    while (R0 > 30 && !angleWindow(at, R0, tsz, box).fits) {
      R0 -= 6
      at = fitAnchor(R0)
    }
    const rows: Row[] = []
    let left = count, row = 0, blocked = false, wedgeClear = true
    while (left > 0 && row < 4) {
      const rr = R0 + row * tsz * 1.18
      const win = angleWindow(at, rr, tsz, box)
      if (!win.fits) {
        blocked = true
        break
      }
      const span = win.full ? 250 : Math.min(win.span, 250)
      const stepR = Math.max(40, ((2 * Math.asin(Math.min(0.92, (tsz * 1.16) / (2 * rr)))) * 180) / Math.PI)
      const cap = Math.max(1, Math.floor(span / stepR) + 1)
      const take = Math.min(cap, left)
      rows.push({ rr, stepR, take, centre: win.full ? 90 : win.start + win.span / 2 })
      if (!win.wedgeClear) wedgeClear = false
      left -= take
      row++
    }
    if (!blocked && !left) return { rows, tsz, wedgeClear, anchor: at }
  }
  /* geometry this cramped shouldn't reach a real device; carry every action on
     one tight ring and let chipPositions() clamp it into the safe box */
  return { rows: [{ rr: 34, stepR: 360 / count, take: count, centre: 90 }], tsz: 30, wedgeClear: false, anchor }
}

/** Where the chips actually land. The clamp is the last guarantee that nothing
    ends up under a notch or off-screen, so render and tests share this. */
export function chipPositions(plan: { rows: Row[]; tsz: number; anchor: { x: number; y: number } }, box: Box) {
  const anchor = plan.anchor
  const half = plan.tsz / 2
  const out: { x: number; y: number }[] = []
  for (const row of plan.rows) {
    const total = row.stepR * (row.take - 1)
    for (let i = 0; i < row.take; i++) {
      const ang = ((row.centre - total / 2 + row.stepR * i) * Math.PI) / 180
      out.push({
        x: Math.max(box.l + half, Math.min(box.r - half, anchor.x + row.rr * Math.cos(ang))),
        y: Math.max(box.t + half, Math.min(box.b - half, anchor.y - row.rr * Math.sin(ang))),
      })
    }
  }
  return out
}

export class Interactions {
  private radial: { open: boolean; id: string | null; timer: number } = { open: false, id: null, timer: 0 }
  private busy = 0
  private cool: Record<string, number> = {}
  private idleBusy = 0
  private idleInt: number

  constructor(private h: IxHost) {
    this.idleInt = window.setInterval(() => this.idleTick(), 1300)
  }
  destroy() {
    clearInterval(this.idleInt)
    clearInterval(this.radial.timer)
  }

  private layer() {
    let l = this.h.stage.querySelector('#radial') as HTMLElement | null
    if (!l) {
      l = el('div')
      l.id = 'radial'
      this.h.stage.appendChild(l)
    }
    return l
  }

  /* ================= reactions ================= */
  cls(id: string, c: string, ms: number) {
    const e = this.h.seatEl(id)
    if (!e) return
    e.classList.remove(c)
    void e.offsetWidth
    e.classList.add(c)
    setTimeout(() => e.classList.remove(c), ms)
  }
  emote(id: string, text: string, kind = '') {
    const p = this.h.byId(id)
    if (!p) return
    const e = el('div', 'emote ' + kind)
    e.textContent = text
    e.style.cssText = `left:${p._x + p._w * 0.3}px;top:${p._y - p._w * 1.05}px`
    this.h.fx.appendChild(e)
    setTimeout(() => e.remove(), 1750)
  }
  stars(id: string) {
    const p = this.h.byId(id)
    if (!p) return
    for (let i = 0; i < 3; i++) {
      const s = el('div', 'emote')
      s.textContent = '✦'
      s.style.cssText = `left:${p._x - 14 + i * 14}px;top:${p._y - p._w * 1.1}px;background:none;box-shadow:none;color:#FFD98A;font-size:15px`
      this.h.fx.appendChild(s)
      setTimeout(() => s.remove(), 1300)
    }
  }
  react(id: string, kind: string) {
    switch (kind) {
      case 'duck':
        return this.cls(id, 'rx-duck', 600)
      case 'wipe':
        this.cls(id, 'rx-wipe', 1500)
        return this.cls(id, 'rx-angry', 1200)
      case 'angry':
        this.cls(id, 'rx-angry', 1200)
        return this.emote(id, '!!', 'hot')
      case 'laugh':
        this.cls(id, 'rx-laugh', 1400)
        this.emote(id, 'ha ha')
        if (rnd() < 0.5) laughS()
        return
      case 'gasp':
      case 'shocked':
        this.cls(id, 'rx-shocked', 600)
        this.emote(id, '!?', 'cold')
        if (kind === 'gasp' && rnd() < 0.4) gasp()
        return
      case 'freeze':
        this.cls(id, 'rx-freeze', 1400)
        setTimeout(() => this.emote(id, '…'), 700)
        return
      case 'wobble':
        this.cls(id, 'rx-wobble', 900)
        return this.stars(id)
      default:
        return this.cls(id, 'rx-look', 1700)
    }
  }
  /** personality tilts which reaction a victim picks */
  private weighted(map: Record<string, number>, p: IxPlayer) {
    const pr = this.h.persona(p.id)
    const entries = Object.entries(map).map(([k, w]) => {
      let s = w
      if (k === 'laugh') s *= 0.4 + pr.l
      if (k === 'freeze') s *= 0.5 + (1 - pr.a)
      return [k, Math.max(0.01, s)] as const
    })
    const total = entries.reduce((a, [, w]) => a + w, 0)
    let r = rnd(total)
    for (const [k, w] of entries) {
      r -= w
      if (r <= 0) return k
    }
    return entries[0][0]
  }

  /* ================= presence: gaze + idle ================= */
  gazeAt(id: string, tx: number) {
    const e = this.h.seatEl(id), p = this.h.byId(id)
    if (!e || !p) return
    const d = Math.max(-1, Math.min(1, (tx - p._x) / (this.h.W() * 0.34)))
    /* the eyes lead the head, or the look reads as a stiff turn */
    e.style.setProperty('--gz-head', (d * 13).toFixed(1) + 'deg')
    e.style.setProperty('--gz-eye', (d * 2.1).toFixed(1) + 'px')
  }
  gazeClear(id: string) {
    const e = this.h.seatEl(id)
    if (!e) return
    e.style.setProperty('--gz-head', '0deg')
    e.style.setProperty('--gz-eye', '0px')
  }
  /** everyone looks at whoever just did something, then drifts back */
  lookAtEveryone(tx: number, except?: string) {
    for (const p of this.h.players()) {
      if (except && p.id === except) continue
      if (rnd() > this.h.persona(p.id).a * 0.9) continue
      setTimeout(() => {
        this.gazeAt(p.id, tx)
        setTimeout(() => this.gazeClear(p.id), 1400 + rnd(900))
      }, 120 + rnd(320))
    }
  }
  private idleTick() {
    const cast = this.h.players()
    if (RM() || !cast.length || document.hidden || document.documentElement.classList.contains('calm')) return
    const now = performance.now()
    if (now < this.idleBusy) return
    const p = pick(cast)
    if (!p) return
    const e = this.h.seatEl(p.id)
    if (!e) return
    const pr = this.h.persona(p.id)
    let k = pick(IDLE)!
    if (pr.a < 0.4 && rnd() < 0.5) k = 'doze' /* the sleepy ones drift off */
    if (k === 'glance') {
      const o = pick(cast.filter((q) => q.id !== p.id))
      if (o) {
        this.gazeAt(p.id, o._x)
        setTimeout(() => this.gazeClear(p.id), 1600 + rnd(1200))
      }
    } else if (k === 'centre') {
      this.gazeAt(p.id, this.h.centreX())
      setTimeout(() => this.gazeClear(p.id), 1800)
    } else {
      const c = 'id-' + k
      e.classList.remove(c)
      void e.offsetWidth
      e.classList.add(c)
      setTimeout(() => e.classList.remove(c), 4200)
    }
    /* a budget, so the table breathes instead of twitching */
    this.idleBusy = now + 700 + rnd(900)
  }

  /* ================= self-expressions ================= */
  express(id: string, key: Expression) {
    const d = SELF[key]
    const e = this.h.seatEl(id)
    const me = this.h.byId(id)
    if (!d || !e || !me) return
    e.classList.remove(d.cls)
    void e.offsetWidth
    e.classList.add(d.cls)
    setTimeout(() => e.classList.remove(d.cls), d.ms)
    d.sfx()
    if (d.emote) this.emote(id, d.emote)
    this.lookAtEveryone(me._x, id) /* the table notices you */
    if (key === 'laugh' || key === 'clap') {
      /* laughter is contagious, weighted by personality */
      this.h
        .players()
        .filter((p) => p.id !== id)
        .slice(0, 3)
        .forEach((p, i) => {
          if (rnd() < this.h.persona(p.id).l) setTimeout(() => this.react(p.id, 'laugh'), 300 + i * 180)
        })
    }
  }

  /* ================= throwables ================= */
  /** true if the cooldown lets you fire right now */
  ready(key: string) {
    const now = performance.now()
    return now >= this.busy && now >= (this.cool[key] ?? 0)
  }
  private arm(key: string) {
    const now = performance.now()
    this.busy = now + 700
    this.cool[key] = now + (ACTS[key]?.cd ?? 2600)
  }
  /** play an incoming throw — called for every player once the server echoes it */
  land(fromId: string, toId: string, key: string) {
    const def = ACTS[key] ?? ACTS.tomato
    const a = this.h.byId(fromId), t = this.h.byId(toId), e = this.h.seatEl(fromId)
    if (!a || !t) return
    if (a.self) this.arm(key)
    const dir = t._x < a._x ? 'l' : 'r'
    if (e) {
      e.classList.add('act-throw-' + dir)
      setTimeout(() => e.classList.remove('act-throw-' + dir), 560)
    }
    setTimeout(
      () => {
        const from = { x: a._x + (dir === 'r' ? a._w * 0.3 : -a._w * 0.3), y: a._y - a._w * 0.62 }
        const to = { x: t._x, y: t._y - t._w * 0.62 }
        this.fly(from, to, def, () => {
          def.sfx()
          if (def.shake) {
            this.h.stage.classList.add('shake')
            setTimeout(() => this.h.stage.classList.remove('shake'), 420)
          }
          this.residue(def.res, toId)
          this.react(toId, this.weighted(def.vic, t))
          this.lookAtEveryone(t._x, toId)
          /* the nearest, most attentive bystanders find it funny */
          this.h
            .players()
            .filter((p) => p.id !== fromId && p.id !== toId)
            .map((p) => ({ p, s: (1 - Math.min(1, Math.abs(p._x - t._x) / this.h.W())) * 0.6 + this.h.persona(p.id).a * 0.4 + rnd(0.25) }))
            .sort((x, y) => y.s - x.s)
            .slice(0, RM() ? 1 : 3)
            .filter((o) => rnd() < 0.75 * this.h.persona(o.p.id).a)
            .forEach((o, i) => setTimeout(() => this.react(o.p.id, rnd() < this.h.persona(o.p.id).l ? 'laugh' : 'gasp'), 240 + i * 170))
        })
      },
      RM() ? 0 : 170,
    )
  }
  private fly(from: { x: number; y: number }, to: { x: number; y: number }, def: ActDef, done: () => void) {
    const e = el('div', 'proj')
    e.innerHTML = ART[def.art]
    const size = def.art === 'brick' ? 30 : 26
    e.style.cssText = `width:${size}px;height:${size * 1.15}px`
    this.h.fx.appendChild(e)
    const t0 = performance.now(), dur = RM() ? 150 : def.dur
    const peak = Math.min(from.y, to.y) - 120 * def.arc
    whoosh()
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / dur)
      const x = from.x + (to.x - from.x) * k
      const y = (1 - k) * (1 - k) * from.y + 2 * (1 - k) * k * peak + k * k * to.y
      e.style.transform = `translate(${x - size / 2}px,${y - size / 2}px) rotate(${k * def.spin}deg)`
      if (k < 1) requestAnimationFrame(step)
      else {
        e.remove()
        done()
      }
    }
    requestAnimationFrame(step)
  }
  private dripAt(x: number, y: number, w: number, h: number, c: string, d: number) {
    const e = el('div', 'drip')
    e.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px;background:${c};--dd:${d}ms`
    this.h.fx.appendChild(e)
    setTimeout(() => e.remove(), d + 200)
  }
  /** what stays on the victim afterwards — the joke lives in the aftermath */
  private residue(kind: string, id: string) {
    const p = this.h.byId(id)
    if (!p) return
    const e0 = this.h.seatEl(id)
    const H = e0 ? e0.offsetHeight : 120
    const hx = p._x, hy = p._y - H * 0.54, hr = H * 0.2
    const add = (html: string, x: number, y: number, w: number, life = 4200) => {
      const e = el('div', 'res')
      e.style.cssText = `left:${x}px;top:${y}px;width:${w}px`
      e.innerHTML = html
      this.h.fx.appendChild(e)
      setTimeout(() => e.classList.add('fade'), life)
      setTimeout(() => e.remove(), life + 1300)
    }
if(kind==='tomato'){
  add(`<svg viewBox="0 0 60 44"><path d="M8 22c-4-8 4-14 10-12 2-8 14-9 17-2 7-3 14 2 13 9 5 3 4 11-3 12-2 6-11 7-15 3-5 5-14 3-16-3-6 1-9-4-6-7z" fill="#C42B2B"/></svg>`,hx,hy-hr*.15,hr*2.1);
  this.dripAt(hx-hr*.1,hy+hr*.5,hr*.28,hr*1.1,'#B72424',2600);
 }else if(kind==='egg'){
  add(`<svg viewBox="0 0 40 20"><path d="M4 14 L10 4 L16 13 L22 5 L28 14 L34 7" fill="none" stroke="#FFF6E4" stroke-width="3.4" stroke-linejoin="round"/></svg>`,hx,hy-hr*.95,hr*1.4,3000);
  add(`<svg viewBox="0 0 30 34"><path d="M15 2c7 0 11 8 8 15-2 5-11 6-14 1-3-5-2-16 6-16z" fill="#FFD86B"/></svg>`,hx,hy-hr*.25,hr*1.05,3400);
  this.dripAt(hx-hr*.08,hy+hr*.42,hr*.24,hr*1.25,'#FFD86B',3200);
 }else if(kind==='milktea'){
  add(`<svg viewBox="0 0 60 40"><path d="M6 18c-3-7 4-12 9-10 2-7 13-8 16-2 6-3 12 2 11 8 4 3 3 10-3 11-2 5-10 6-14 2-5 4-13 2-15-3-5 1-8-3-4-6z" fill="#D9B48A"/></svg>`,hx,hy-hr*.35,hr*2.05);
  this.dripAt(hx-hr*.25,hy+hr*.45,hr*.32,hr*1.35,'#C79A6B',3000);
  for(let i=0;i<6;i++){const b=el('div','pearl');const sz=hr*(.2+rnd(.1));
   b.style.cssText=`left:${hx-hr*.3}px;top:${hy+hr*.3}px;width:${sz}px;height:${sz}px;
    transition:transform ${700+rnd(400)}ms cubic-bezier(.3,.9,.5,1),opacity .5s ${900+rnd(300)}ms`;
   this.h.fx.appendChild(b);
   requestAnimationFrame(()=>{b.style.transform=`translate(${(rnd(6)-3)*hr}px,${(2.2+rnd(2))*hr}px)`;b.style.opacity='0'});
   setTimeout(()=>b.remove(),1700)}
 }else if(kind==='brick'){
  this.stars(id);add(ART.brick,hx+hr*.4,p._y-hr*.2,hr*1.3,1400);
 }else if(kind==='icecream'){
  add(`<svg viewBox="0 0 40 34"><circle cx="20" cy="16" r="13" fill="#FFE3EF"/><circle cx="14" cy="11" r="4" fill="rgba(255,255,255,.6)"/></svg>`,hx,hy-hr*1.18,hr*1.5,5200);
  this.dripAt(hx-hr*.45,hy-hr*.5,hr*.26,hr*1.5,'#FFD3E4',3800);
  setTimeout(()=>this.dripAt(hx+hr*.05,hy-hr*.1,hr*.23,hr*1.3,'#FFD3E4',3400),900);
 }
  }

  /* =====================================================================
     THE RADIAL — character-first. Tap someone, their actions bloom around
     them. It plans row by row against each row's OWN radius, so an edge
     seat spills into a second ring rather than ever losing an action.
     ===================================================================== */
  private safeBox(): Box {
    const sa = this.h.insets()
    return { l: sa.l + 10, t: sa.t + 52, r: this.h.W() - sa.r - 10, b: this.h.H() - sa.b - 64 }
  }
  isOpen(id?: string) {
    return this.radial.open && (id === undefined || this.radial.id === id)
  }
  open(id: string) {
    this.close(true)
    const p = this.h.byId(id)
    if (!p) return
    const allow = this.h.allowed()
    if (p.self ? !allow.self.length : !allow.throws.length) return
    this.radial = { open: true, id, timer: 0 }
    this.h.seatEl(id)?.classList.add('picked')
    this.h.stage.classList.add('radial')
    pop()
    this.render()
    this.radial.timer = window.setInterval(() => this.paintCooldowns(), 140)
  }
  close(silent = false) {
    clearInterval(this.radial.timer)
    const L = this.layer()
    L.querySelectorAll('.rtoken,.rhalo').forEach((e) => e.classList.remove('in'))
    setTimeout(() => {
      if (!this.radial.open) L.innerHTML = ''
    }, 220)
    this.h.stage.querySelectorAll('.seat.picked').forEach((e) => e.classList.remove('picked'))
    this.h.stage.classList.remove('radial')
    this.radial = { open: false, id: null, timer: 0 }
    void silent
  }
  private render() {
    const L = this.layer()
    L.innerHTML = ''
    const p = this.radial.id ? this.h.byId(this.radial.id) : undefined
    if (!p) return
    const phone = handheld()
    const isSelf = p.self
    /* invalid actions (wrong phase) are never rendered at all (proto-v4) */
    const allow = this.h.allowed()
    const items: string[] = isSelf
      ? SELF_ORDER.filter((k) => allow.self.includes(k))
      : ORDER.filter((k) => allow.throws.includes(k))
    if (!items.length) {
      this.close(true)
      return
    }
    const anchor = { x: p._x, y: p._y - p._w * (isSelf ? 0.62 : 0.66) }
    const box = this.safeBox()
    const plan = planRadial(items.length, anchor, box, phone)
    const { rows: rowsPlan, tsz } = plan
    const spots = chipPositions(plan, box)
    const at = plan.anchor
    const innerR = rowsPlan[0].rr
    const outerR = rowsPlan[rowsPlan.length - 1].rr
    const s = this.h.stage.style
    s.setProperty('--rx', p._x + 'px')
    s.setProperty('--ry', p._y - p._w * 0.4 + 'px')
    s.setProperty('--rhole', innerR * 0.62 + 'px')
    s.setProperty('--rfade', outerR * 2.2 + 'px')
    const halo = el('div', 'rhalo')
    halo.style.cssText = `left:${at.x}px;top:${at.y}px;width:${innerR * 2}px;height:${innerR * 2}px`
    L.appendChild(halo)
    requestAnimationFrame(() => halo.classList.add('in'))
    let k = 0
    for (const row of rowsPlan) {
      for (let i = 0; i < row.take; i++, k++) {
        const key = items[k]
        if (key === undefined) continue
        const { x, y } = spots[k]
        const d = isSelf ? SELF[key] : ACTS[key]
        const e = el('button', 'rtoken')
        e.style.cssText = `--tsz:${tsz}px;left:${x}px;top:${y}px;transition-delay:${k * 24}ms`
        e.dataset.k = key
        if (isSelf) e.dataset.self = '1'
        const label = this.h.label(d.labelKey)
        e.innerHTML = `${isSelf ? (d as SelfDef).icon : ART[(d as ActDef).art]}<span class="cdsweep"></span><span class="cdnum"></span><span class="rlabel">${label}</span>`
        e.setAttribute('aria-label', label)
        e.onclick = (ev) => {
          ev.stopPropagation()
          if (e.classList.contains('cool')) return
          const target = this.radial.id!
          this.close(true)
          if (isSelf) this.h.onExpress(key as Expression)
          else if (this.ready(key)) this.h.onThrow(target, key as ThrowItem)
        }
        L.appendChild(e)
        requestAnimationFrame(() => e.classList.add('in'))
      }
    }
    this.paintCooldowns()
  }
  private paintCooldowns() {
    const now = performance.now()
    this.layer()
      .querySelectorAll('.rtoken')
      .forEach((node) => {
        const e = node as HTMLElement
        if (e.dataset.self) {
          e.classList.remove('cool')
          return
        }
        const k = e.dataset.k!
        const left = (this.cool[k] ?? 0) - now
        const on = left > 0
        e.classList.toggle('cool', on)
        ;(e.querySelector('.cdsweep') as HTMLElement).style.setProperty('--cd', on ? (left / ACTS[k].cd) * 100 + '%' : '0%')
        ;(e.querySelector('.cdnum') as HTMLElement).textContent = on ? String(Math.ceil(left / 1000)) : ''
      })
  }
}

const IDLE = ['shift', 'stretch', 'bounce', 'sky', 'glance', 'glance', 'centre']

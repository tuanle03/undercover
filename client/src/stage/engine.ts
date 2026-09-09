/* The world engine, ported from the approved prototypes (proto-v2 for the game
   ritual, proto-v6/v7 for the world). There is no table: the scene is a layered
   diorama around a circle of players, and world.ts owns everything physical
   about it — this file owns the game beats that play out on top.
   Everything physical — seats, lamp, spotlight, weather, throwables, ballots,
   verdict ritual, idle life — is imperative DOM work on the #stage subtree,
   exactly as the approved prototype does it. React owns the HUD, the action
   bar, the conversation dock and the overlay cards; this engine owns the room. */

import { agentSVG, agentColor, traitsOf } from './rig'
import {
  Diorama,
  ENV,
  WX,
  compose,
  handheld,
  seatSlots,
  type Comp,
  type Insets,
  type Slot,
} from './world'
import { Interactions } from './interactions'
import { MIN_PLAYERS, MAX_PLAYERS, THROW_ITEMS, EXPRESSIONS } from '../../../shared/types'
import type { Expression, Phase, Place, ThrowItem, WeatherTheme } from '../../../shared/types'
import {
  beep,
  chime,
  clack,
  heartbeat,
  knockS,
  noiseB,
  pop,
  setAmbience,
  slurp,
  sting,
  swish,
  thud,
  tick,
  womp,
} from './sound'

export type StagePlayer = {
  id: string
  name: string
  avatarIdx: number
  self: boolean
  alive: boolean
  connected: boolean
  ready: boolean
  isHost: boolean
  score: number
}

type EngineOpts = {
  t: (key: string, params?: Record<string, string | number>) => string
  onSeatClick: (playerId: string) => void
  /** you picked a throwable from a character's radial */
  onThrow?: (targetId: string, item: ThrowItem) => void
  /** you picked one of your own expressions */
  onExpress?: (key: Expression) => void
  /** tapped a ghost chair — share the invite link */
  onInvite?: () => void
  onScoreboardToggle?: (open: boolean) => void
  onNote?: (text: string | null, o: { ms: number; kind: string }) => void
}

type P = StagePlayer & { color: string; _x: number; _y: number; _sc: number; _w: number; _near: number; _pose: string }

const clampN = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const RM = () => matchMedia('(prefers-reduced-motion: reduce)').matches
/** calm mode (proto-v4): a real accessibility escape hatch — idle + ambient life off */
const CALM = () => document.documentElement.classList.contains('calm')

/* ============ THE PHASE REGISTER (proto-v4 / interaction-system.md) ============
   The interaction language changes with the emotional state of the game: full
   chaos in the lobby and at game over, soft throws only during clues, no comedy
   during the vote, one polite beat at the verdict, silence for Mr. White. */
const ALL_THROWS = [...THROW_ITEMS]
const ALL_SELF = [...EXPRESSIONS]
const PHASE_THROWS: Record<Phase, ThrowItem[]> = {
  lobby: ALL_THROWS,
  reveal: [],
  describing: ['tomato', 'egg', 'milktea', 'icecream'],
  discussion: ALL_THROWS,
  voting: [],
  result: [],
  mrwhite_guess: [],
  game_over: ALL_THROWS,
}
const PHASE_SELF: Record<Phase, Expression[]> = {
  lobby: ALL_SELF,
  reveal: [],
  describing: ['wave', 'laugh', 'facepalm', 'shrug', 'drink'],
  discussion: ALL_SELF,
  voting: ['wave', 'facepalm', 'shrug'],
  result: ['wave', 'clap', 'facepalm'],
  mrwhite_guess: [],
  game_over: ALL_SELF,
}

/* the ambience bed each weather state runs under */
const AMBIENCE: Partial<Record<WeatherTheme, string>> = {
  rain: 'rain',
  storm: 'storm',
  fog: 'wind',
  windy: 'wind',
}

export const THROWABLES: Record<string, { color: string; svg: string; impact: string; sound: () => void; emote: string }> = {
  tomato: {
    color: '#E23B3B',
    svg: `<svg viewBox="0 0 30 30"><circle cx="15" cy="17" r="11" fill="#E23B3B"/><circle cx="11" cy="14" r="3.4" fill="#F06B5B" opacity=".8"/><path d="M15 6 L13 1 M15 6 L18 2 M15 6 L11 3" stroke="#3B8A4E" stroke-width="2" stroke-linecap="round"/><ellipse cx="15" cy="7" rx="4" ry="2" fill="#4E9E63"/></svg>`,
    impact: 'splat',
    sound: () => thud(),
    emote: '💢',
  },
  egg: {
    color: '#F6EFE2',
    svg: `<svg viewBox="0 0 30 30"><ellipse cx="15" cy="16" rx="9" ry="12" fill="#FAF3E6"/><ellipse cx="12" cy="12" rx="3" ry="4" fill="#fff" opacity=".7"/></svg>`,
    impact: 'crack',
    sound: () => {
      noiseB(0.05, 3200, 3, 0.14)
      beep(1800, 0.04, 'square', 0.04)
      setTimeout(() => noiseB(0.14, 700, 1, 0.08), 40)
    },
    emote: '💦',
  },
  rock: {
    color: '#8A8F9C',
    svg: `<svg viewBox="0 0 30 30"><path d="M8 20 L5 13 L11 7 L20 6 L25 12 L23 21 L15 24 Z" fill="#8A8F9C"/><path d="M11 7 L15 14 L23 21" stroke="#6D727E" stroke-width="1.4" fill="none"/></svg>`,
    impact: 'bonk',
    sound: () => {
      beep(150, 0.12, 'square', 0.16)
      noiseB(0.1, 320, 1.4, 0.16)
    },
    emote: '⭐',
  },
}

export const CONVO_MODES = ['dock', 'float', 'band'] as const
export type ConvoMode = (typeof CONVO_MODES)[number]

/* deterministic per-player personality: sip, board-stare, clock-check, doze, fidget, glance */
function persOf(id: string) {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  const picks = [
    { sip: 0, board: 2, clock: 1, doze: 0, fidget: 3, glance: 5 },
    { sip: 2, board: 5, clock: 1, doze: 0, fidget: 1, glance: 2 },
    { sip: 4, board: 1, clock: 0, doze: 5, fidget: 1, glance: 1 },
    { sip: 0, board: 1, clock: 2, doze: 0, fidget: 5, glance: 3 },
    { sip: 2, board: 1, clock: 0, doze: 0, fidget: 2, glance: 4 },
    { sip: 4, board: 1, clock: 4, doze: 1, fidget: 1, glance: 1 },
  ]
  return { w: picks[h % picks.length], cup: h % 2 === 0 }
}

export class StageEngine {
  private stage: HTMLElement
  private room: HTMLElement
  private fx: HTMLElement
  private opts: EngineOpts
  private players: P[] = []
  private phase = 'lobby'
  /** the server phase, ungrouped — the phase register needs describing ≠ discussion */
  private realPhase: Phase = 'lobby'
  private turnOf: P | null = null
  private sbOpen = false
  private curEnv: Place = 'meadow'
  /** the place the scene is dissolving towards, which may outrun curEnv */
  private wantEnv: Place = 'meadow'
  private envFade = false
  private curWx: WeatherTheme = 'sunny'
  private dio: Diorama
  private ix: Interactions
  private comp: Comp | null = null
  private lastLively = Date.now()
  private talkingUntil = 0
  private idleTimer: number | undefined
  private silenceInt: number | undefined
  private thunderT: number | undefined
  private demoTimers: number[] = []
  private bubbles: { id: string; el: HTMLElement }[] = []
  private phaseSeq = 0
  private vidx = 0
  private prepTokens: Record<string, HTMLElement> = {}
  private ballots: Record<string, HTMLElement> = {}
  private notes: HTMLElement[] = []
  private ro: ResizeObserver
  /** the .dock node currently under observation — re-checked each layoutSeats(),
      since Dock.tsx unmounts/remounts it across reveal/mrwhite_guess/game_over */
  private dockEl: Element | null = null
  private wctx: CanvasRenderingContext2D
  private parts: any[] = []
  private pMode: string | null = null
  private pRAF = 0
  private destroyed = false
  verdictSkip = false
  /* stored (not inline) so destroy() can remove the exact same listener reference */
  private onRoomTransitionEnd = (e: TransitionEvent) => {
    if (e.propertyName === 'right') this.restage()
  }
  private onSurfacePointerDown = (e: PointerEvent) => this.knock(e)
  private onScoreboardClick = (e: MouseEvent) => {
    e.stopPropagation()
    this.toggleScoreboard()
  }
  private onSbdimClick = () => this.toggleScoreboard(false)

  constructor(stage: HTMLElement, opts: EngineOpts) {
    this.stage = stage
    this.opts = opts
    this.room = this.q('#room')
    this.fx = this.q('#fx')
    const wfx = this.q('#wfx') as HTMLCanvasElement
    this.wctx = wfx.getContext('2d')!
    this.ro = new ResizeObserver(() => {
      this.syncViewport()
      this.restage()
    })
    this.ro.observe(stage)
    /* the composition band stops above the docked chrome, so when the dock
       changes height (tier switch, lobby ↔ game) the circle must re-solve.
       Dock unmounts to null at reveal/mrwhite_guess/game_over and remounts as
       a brand-new node after, so the observed element is re-checked on every
       layoutSeats() rather than captured once here. */
    this.observeDock()
    this.room.addEventListener('transitionend', this.onRoomTransitionEnd)
    this.dio = new Diorama(stage, { onPropTap: (_k, x) => this.roomLooks(x) })
    this.ix = new Interactions({
      stage,
      fx: this.fx,
      W: () => this.RW(),
      H: () => this.RH(),
      insets: () => this.insets(),
      players: () => this.players.filter((p) => p.alive),
      byId: (id) => this.byId(id),
      seatEl: (id) => this.seatEl(this.byId(id)),
      persona: (id) => traitsOf(this.byId(id)?.avatarIdx ?? 0),
      centreX: () => this.comp?.cx ?? this.RW() / 2,
      allowed: () => ({ throws: PHASE_THROWS[this.realPhase], self: PHASE_SELF[this.realPhase] }),
      onThrow: (target, item) => this.opts.onThrow?.(target, item),
      onExpress: (key) => this.opts.onExpress?.(key),
      label: (k) => this.t(k),
    })
    this.q('#surface').addEventListener('pointerdown', this.onSurfacePointerDown)
    this.q('#scoreboard').addEventListener('click', this.onScoreboardClick)
    this.q('#sbdim').addEventListener('click', this.onSbdimClick)
    this.syncViewport()
    this.setEnv('meadow')
    this.setWeather('sunny')
    this.idleLife()
    this.silenceInt = window.setInterval(() => {
      if ((this.phase !== 'discussion' && this.phase !== 'describing') || document.hidden || RM() || CALM()) return
      if (Date.now() - this.lastLively > 7800) {
        this.lastLively = Date.now() - 3800
        this.silenceVignette()
      }
    }, 2400)
  }

  destroy() {
    this.destroyed = true
    this.ro.disconnect()
    this.dockEl = null
    clearTimeout(this.idleTimer)
    clearInterval(this.silenceInt)
    clearTimeout(this.thunderT)
    this.clearDemo()
    cancelAnimationFrame(this.pRAF)
    this.ix.destroy()
    this.dio.destroy()
    setAmbience(null)
    /* undo the constructor's direct addEventListener calls — otherwise a StrictMode
       double-mount (or an HMR remount) leaves this instance's handlers live on the
       shared DOM alongside the new engine's, and every click double-fires */
    this.room.removeEventListener('transitionend', this.onRoomTransitionEnd)
    this.q('#surface').removeEventListener('pointerdown', this.onSurfacePointerDown)
    this.q('#scoreboard').removeEventListener('click', this.onScoreboardClick)
    this.q('#sbdim').removeEventListener('click', this.onSbdimClick)
  }

  private q<T extends HTMLElement = HTMLElement>(sel: string): T {
    return this.stage.querySelector(sel) as T
  }
  private t(k: string, p?: Record<string, string | number>) {
    return this.opts.t(k, p)
  }
  private RW() {
    return this.room.getBoundingClientRect().width || innerWidth
  }
  private RH() {
    return this.room.getBoundingClientRect().height || innerHeight
  }
  private lively() {
    this.lastLively = Date.now()
  }
  private seatEl(p: { id: string } | null | undefined) {
    return p ? (this.stage.querySelector('#seat-' + CSS.escape(p.id)) as HTMLElement | null) : null
  }
  byId(id: string | null | undefined) {
    return this.players.find((p) => p.id === id)
  }
  private you() {
    return this.players.find((p) => p.self)
  }
  private others() {
    return this.players.filter((p) => !p.self)
  }
  private aliveOthers() {
    return this.others().filter((o) => {
      const el = this.seatEl(o)
      return el && !el.classList.contains('ghost')
    })
  }
  private alivePlayers() {
    return this.players.filter((o) => {
      const el = this.seatEl(o)
      return el && !el.classList.contains('ghost')
    })
  }
  private after(ms: number, fn: () => void) {
    const s = this.phaseSeq
    const id = window.setTimeout(() => {
      if (s === this.phaseSeq && !this.destroyed) fn()
    }, ms)
    this.demoTimers.push(id)
    return id
  }
  private clearDemo() {
    this.demoTimers.forEach(clearTimeout)
    this.demoTimers = []
  }

  /* ================= viewport / layout tiers ================= */
  syncViewport() {
    const r = this.stage.getBoundingClientRect()
    /* the tiers the mobile design was drawn for: a landscape phone is its own
       composition, and a tablet is not a big phone */
    document.documentElement.dataset.vw =
      r.height < 500 && r.width > r.height ? 'land' : r.width < 520 ? 'phone' : r.width < 1240 ? 'mid' : 'wide'
    setTimeout(() => this.renderScoreboard(), 0)
  }
  restage() {
    this.layoutSeats()
    this.sizeCanvas()
    if (this.turnOf) this.setSpot(this.turnOf)
  }
  setConvoMode(m: ConvoMode) {
    if (!CONVO_MODES.includes(m)) m = 'dock'
    document.documentElement.dataset.convo = m
    try {
      localStorage.setItem('uc_convo', m)
    } catch {
      /* private mode */
    }
    setTimeout(() => this.restage(), 620)
  }

  /* the felt note and radial read the solved centre from these tokens */
  private syncCentre(c: Comp) {
    this.stage.style.setProperty('--centre-x', Math.round(c.cx) + 'px')
    this.stage.style.setProperty('--centre-y', Math.round(c.cy) + 'px')
  }
  /* safe-area insets as numbers: a hidden probe padded with the CSS tokens */
  private insets(): Insets {
    let probe = this.stage.querySelector('#sa-probe') as HTMLElement | null
    if (!probe) {
      probe = document.createElement('div')
      probe.id = 'sa-probe'
      /* read the semantic tokens (not env() directly) so a simulator can inject
         insets by overriding --sa-* — exactly the prototype's contract */
      probe.style.cssText =
        'position:absolute;visibility:hidden;pointer-events:none;top:0;left:0;width:0;height:0;' +
        'padding:var(--sa-t,0px) var(--sa-r,0px) var(--sa-b,0px) var(--sa-l,0px)'
      this.stage.appendChild(probe)
    }
    const cs = getComputedStyle(probe)
    return {
      t: parseFloat(cs.paddingTop) || 0,
      r: parseFloat(cs.paddingRight) || 0,
      b: parseFloat(cs.paddingBottom) || 0,
      l: parseFloat(cs.paddingLeft) || 0,
    }
  }

  /* ================= seats ================= */
  /** the host doesn't press ready — they ARE ready by definition (proto-v3) */
  private effectiveReady(p: StagePlayer) {
    return p.isHost ? true : !!p.ready
  }
  setPlayers(list: StagePlayer[], { arrive = false } = {}) {
    const prevIds = new Set(this.players.map((p) => p.id))
    const prevReady = new Map(this.players.map((p) => [p.id, this.effectiveReady(p)]))
    this.players = list.map((p) => {
      const old = this.players.find((q) => q.id === p.id)
      return {
        _x: old?._x ?? 0,
        _y: old?._y ?? 0,
        _sc: old?._sc ?? 1,
        _w: old?._w ?? 0,
        _near: old?._near ?? 0,
        _pose: old?._pose ?? '',
        ...p,
        color: agentColor(p.avatarIdx),
      }
    })
    // whoever left walks out of frame before the seat disappears (proto-v3)
    this.stage.querySelectorAll('.seat').forEach((node) => {
      const el = node as HTMLElement
      const id = el.id.slice(5)
      if (this.players.some((p) => p.id === id)) return
      if (RM() || el.classList.contains('leaving')) {
        if (RM()) el.remove()
        return
      }
      const x = parseFloat(el.style.left) || 0
      el.style.setProperty('--exit', (x < this.RW() / 2 ? -1 : 1) * this.RW() * 0.24 + 'px')
      el.classList.add('leaving', 'walkoff')
      el.style.pointerEvents = 'none'
      swish()
      setTimeout(() => el.remove(), 1600)
    })
    this.layoutSeats()
    // ghosts + connection + ready state + arrival animation
    this.players.forEach((p) => {
      const el = this.seatEl(p)
      if (!el) return
      el.classList.toggle('ghost', !p.alive)
      el.classList.toggle('host', p.isHost)
      const lobby = this.realPhase === 'lobby'
      el.classList.toggle('isready', lobby && this.effectiveReady(p))
      el.classList.toggle('unready', lobby && !this.effectiveReady(p))
      const np = el.querySelector('.nameplate') as HTMLElement
      if (np) np.style.opacity = p.connected ? '' : '.45'
      if (arrive && !prevIds.has(p.id) && !p.self) {
        /* walk in from the nearer edge, kick up dust, the table glances over */
        el.style.setProperty('--from', (p._x < this.RW() / 2 ? -70 : 70) + 'px')
        el.classList.add('arrive')
        setTimeout(() => el.classList.remove('arrive'), 1100)
        this.dustAt(el)
        knockS()
        this.roomLooks(p._x)
      } else if (lobby && prevIds.has(p.id) && !prevReady.get(p.id) && this.effectiveReady(p)) {
        this.seatCheer(p)
        pop()
      }
    })
    this.renderScoreboard()
  }

  private dustAt(el: HTMLElement) {
    if (RM()) return
    for (let i = 0; i < 5; i++) {
      const d = document.createElement('span')
      d.className = 'dust'
      d.style.left = 30 + Math.random() * 40 + '%'
      d.style.bottom = '6px'
      d.style.setProperty('--dx', Math.random() * 28 - 14 + 'px')
      d.style.animationDelay = Math.random() * 0.15 + 's'
      el.appendChild(d)
      setTimeout(() => d.remove(), 800)
    }
  }
  private seatCheer(p: P) {
    const el = this.seatEl(p)
    if (!el) return
    el.classList.remove('cheer')
    void el.offsetWidth
    el.classList.add('cheer')
    setTimeout(() => el.classList.remove('cheer'), 600)
  }

  refreshFace(p: StagePlayer) {
    const el = this.seatEl(p)
    if (!el) return
    const agent = el.querySelector('.agent') as HTMLElement
    if (agent) agent.innerHTML = agentSVG(p.avatarIdx)
    const dot = el.querySelector('.nameplate .dot') as HTMLElement
    if (dot) {
      dot.style.background = agentColor(p.avatarIdx)
      dot.style.boxShadow = `0 0 5px ${agentColor(p.avatarIdx)}`
    }
  }

  /* re-point the ResizeObserver at whatever .dock node is live right now — it
     gets swapped for a new element whenever Dock.tsx crosses the null phases
     (reveal/mrwhite_guess/game_over), which would otherwise leave the observer
     watching a detached node forever */
  private observeDock() {
    const el = this.stage.querySelector('.dock')
    if (el === this.dockEl) return
    if (this.dockEl) this.ro.unobserve(this.dockEl)
    this.dockEl = el
    if (el) this.ro.observe(el)
  }

  layoutSeats() {
    this.observeDock()
    const W = this.RW(),
      H = this.RH()
    const phone = handheld()
    const n = this.players.length
    if (!n) return
    /* lobby: open ghost chairs share the far arc, so the table always looks set
       for a party — at least one open invite chair until the room is full */
    const ghosts =
      this.realPhase === 'lobby' && n < MAX_PLAYERS ? Math.max(MIN_PLAYERS - n, 1) : 0
    /* the circle of players is the anchor; the scene is built around it */
    const c = compose(W, H, n + ghosts, phone, this.insets(), this.bottomReserve())
    this.comp = c
    const guests = this.players.filter((q) => !q.self)
    const me = this.you()
    /* seatSlots puts you first, at the near edge; guests follow across the far arc */
    const slots = seatSlots(c, n + ghosts)
    const order: P[] = me ? [me, ...guests] : guests
    const pose = this.dio.poseKey()
    const seatsEl = this.q('#seats')
    order.forEach((p, i) => {
      const s: Slot = slots[i]
      let el = this.seatEl(p)
      if (!el) {
        el = document.createElement('div')
        el.className = 'seat'
        el.id = 'seat-' + p.id
        if (p.self) el.classList.add('self')
        el.innerHTML = `<div class="seatprop"></div><div class="voicering"></div><div class="targetring"></div>
    <div class="sway"><div class="agent">${agentSVG(p.avatarIdx, { pose })}</div></div>
    <span class="zz">z</span>
    <div class="nameplate"><span class="readyseal"><svg viewBox="0 0 24 24"><path d="M4 12.5 10 18 20 6"/></svg></span><span class="hostpin">★</span><span class="dot" style="background:${p.color};box-shadow:0 0 5px ${p.color}"></span><span class="nm"></span></div>
    <div class="votechip"><span class="thinkdots"><i></i><i></i><i></i></span></div>`
        ;(el.querySelector('.nm') as HTMLElement).textContent = p.self ? this.t('you') : p.name
        seatsEl.appendChild(el)
        el.addEventListener('click', () => this.opts.onSeatClick(p.id))
        p._pose = ''
      }
      if (p._pose !== pose) {
        /* the place changed how everyone sits */
        ;(el.querySelector('.agent') as HTMLElement).innerHTML = agentSVG(p.avatarIdx, { pose })
        p._pose = pose
      }
      const w = c.seatW * s.sc
      const half = w * 0.55
      const x = clampN(s.x, half, W - half)
      el.style.left = x + 'px'
      el.style.top = s.y + 'px'
      el.style.width = w + 'px'
      el.style.zIndex = String(p.self ? 60 : 10 + Math.round(s.near * 20))
      el.style.setProperty('--near', String(s.near))
      ;(el.querySelector('.agent') as HTMLElement).style.width = w + 'px'
      ;(el.querySelector('.nameplate') as HTMLElement).style.fontSize =
        Math.max(9.5, 11.5 * Math.min(s.sc, 1.12)) + 'px'
      const sp = this.dio.seatProp(p.color)
      ;(el.querySelector('.seatprop') as HTMLElement).innerHTML = sp
        ? `<div style="width:${w * 0.9}px">${sp}</div>`
        : ''
      p._x = x
      p._y = s.y
      p._sc = s.sc
      p._w = w
      p._near = s.near
    })
    /* ghost chairs: an open seat waiting for a friend; the last one carries the
       invite tag and every one of them copies the invite link (proto-v3) */
    this.stage.querySelectorAll('.ghostseat').forEach((g) => g.remove())
    slots.slice(n).forEach((s, i, arr) => {
      const g = document.createElement('button')
      g.className = 'ghostseat' + (i === arr.length - 1 ? ' invite' : '')
      g.innerHTML = `<div class="gbody">?</div><span class="gtag"></span>`
      ;(g.querySelector('.gtag') as HTMLElement).textContent =
        i === arr.length - 1 ? this.t('ghost_invite') : this.t('ghost_wait')
      const gw = c.seatW * s.sc * 0.86
      g.style.left = clampN(s.x, gw * 0.55, W - gw * 0.55) + 'px'
      g.style.top = s.y + 'px'
      g.style.width = gw + 'px'
      g.style.zIndex = String(9 + Math.round(s.near * 10))
      g.addEventListener('click', (e) => {
        e.stopPropagation()
        this.opts.onInvite?.()
      })
      this.q('#seats').appendChild(g)
    })
    /* paint the world around the circle we just solved */
    this.dio.layout(c, W, H)
    this.dio.castShadows(slots.slice(0, n), c)
    this.initCups()
    this.syncCentre(c)
  }

  /* How much of the bottom the docked chrome actually occupies right now. The
     composition band stops above it, so no character is ever covered. */
  private bottomReserve() {
    const st = this.stage.getBoundingClientRect()
    let top = st.bottom
    const el = this.stage.querySelector('.dock') as HTMLElement | null
    if (el && el.offsetParent) {
      const r = el.getBoundingClientRect()
      if (r.height > 0) top = Math.min(top, r.top)
    }
    return Math.max(0, Math.round(st.bottom - top) + 10)
  }

  /* the whole room turns toward something that just happened in the world */
  private roomLooks(x: number) {
    this.aliveOthers()
      .sort((a, b) => Math.abs(a._x - x) - Math.abs(b._x - x))
      .slice(0, 2)
      .forEach((o, i) => setTimeout(() => this.lookAt(o, x, 1700), i * 160))
  }

  /* ================= environment ================= */
  setEnv(id: Place) {
    if (!ENV[id]) return
    this.wantEnv = id
    const paint = () => {
      this.curEnv = this.wantEnv
      this.dio.setPlace(this.curEnv)
      this.layoutSeats()
      this.dio.applyWx() /* indoor places take a softer key light */
    }
    /* the light dials already cross-fade on their own (--key, #sky, #ground).
       The scenery does not — far/mid/set/fore are innerHTML swaps — so dissolve
       those layers through the change. The cast never blinks. */
    if (this.envFade) return /* a swap is already in flight; it will land on wantEnv */
    if (id === this.curEnv) return paint() /* same place: a repaint, not a move */
    this.envFade = true
    this.room.classList.add('envswap')
    window.setTimeout(() => {
      this.envFade = false
      if (this.destroyed) return
      paint()
      this.room.classList.remove('envswap')
    }, 340)
  }
  setWeather(id: WeatherTheme) {
    if (!WX[id]) id = 'sunny'
    this.curWx = id
    this.dio.setWeather(id)
    this.startParticles(WX[id].parts ?? null)
    setAmbience(AMBIENCE[id] ?? null)
    this.scheduleThunder()
  }
  refreshLang() {
    /* wantEnv, not curEnv: mid-dissolve curEnv is still the place we are leaving,
       and repainting it would cancel the move */
    this.setEnv(this.wantEnv)
    this.players.forEach((p) => {
      const nm = this.seatEl(p)?.querySelector('.nm') as HTMLElement | null
      if (nm) nm.textContent = p.self ? this.t('you') : p.name
    })
    this.renderScoreboard()
  }

  /* ---- particles: one canvas, three modes ---- */
  sizeCanvas() {
    const wfx = this.q('#wfx') as HTMLCanvasElement
    const d = Math.min(devicePixelRatio || 1, 2)
    wfx.width = this.RW() * d
    wfx.height = this.RH() * d
    wfx.style.width = this.RW() + 'px'
    wfx.style.height = this.RH() + 'px'
    this.wctx.setTransform(d, 0, 0, d, 0, 0)
  }
  private startParticles(mode: string | null) {
    this.pMode = RM() ? null : mode
    this.parts = []
    cancelAnimationFrame(this.pRAF)
    this.wctx.clearRect(0, 0, this.RW(), this.RH())
    if (!this.pMode) return
    this.sizeCanvas()
    const heavy = WX[this.curWx]?.heavy
    const n = this.pMode === 'rain' ? (heavy ? 190 : 120) : this.pMode === 'snow' ? 90 : 34
    for (let i = 0; i < n; i++) this.parts.push(this.newPart())
    this.pRAF = requestAnimationFrame(() => this.drawParts())
  }
  private newPart(): any {
    const W = this.RW(),
      H = this.RH()
    if (this.pMode === 'rain') {
      const heavy = WX[this.curWx]?.heavy
      return { x: Math.random() * W * 1.2 - W * 0.1, y: Math.random() * H, l: 8 + Math.random() * 14, v: (heavy ? 9 : 6) + Math.random() * 6, w: heavy ? 2.2 : 1.4, o: 0.14 + Math.random() * 0.2 }
    }
    if (this.pMode === 'snow')
      return { x: Math.random() * W, y: Math.random() * H, r: 1 + Math.random() * 2.4, v: 0.4 + Math.random() * 0.9, d: Math.random() * 6.28, s: 0.4 + Math.random() * 0.8, o: 0.35 + Math.random() * 0.45 }
    return { x: Math.random() * W, y: Math.random() * H, r: 0.8 + Math.random() * 1.6, v: 0.12 + Math.random() * 0.25, d: Math.random() * 6.28, o: 0.1 + Math.random() * 0.25 }
  }
  private drawParts() {
    if (this.destroyed) return
    const W = this.RW(),
      H = this.RH()
    const wctx = this.wctx
    wctx.clearRect(0, 0, W, H)
    const wind = (WX[this.curWx]?.wind ?? 0) * 3.4
    for (const p of this.parts) {
      if (this.pMode === 'rain') {
        wctx.strokeStyle = `rgba(190,215,255,${p.o})`
        wctx.lineWidth = p.w
        wctx.lineCap = 'round'
        wctx.beginPath()
        wctx.moveTo(p.x, p.y)
        wctx.lineTo(p.x - wind * 2, p.y + p.l)
        wctx.stroke()
        p.y += p.v
        p.x += wind * 0.35
        if (p.y > H) {
          p.y = -14
          p.x = Math.random() * W * 1.2 - W * 0.1
        }
      } else if (this.pMode === 'snow') {
        wctx.fillStyle = `rgba(235,244,255,${p.o})`
        wctx.beginPath()
        wctx.arc(p.x, p.y, p.r, 0, 6.28)
        wctx.fill()
        p.d += 0.012
        p.y += p.v
        p.x += Math.sin(p.d) * p.s
        if (p.y > H) {
          p.y = -6
          p.x = Math.random() * W
        }
      } else {
        wctx.fillStyle = `rgba(255,232,190,${p.o})`
        wctx.beginPath()
        wctx.arc(p.x, p.y, p.r, 0, 6.28)
        wctx.fill()
        p.d += 0.008
        p.y -= p.v
        p.x += Math.sin(p.d) * 0.32
        if (p.y < -8) {
          p.y = H + 6
          p.x = Math.random() * W
        }
      }
    }
    this.pRAF = requestAnimationFrame(() => this.drawParts())
  }
  private scheduleThunder() {
    clearTimeout(this.thunderT)
    if (!WX[this.curWx]?.lightning) return
    this.thunderT = window.setTimeout(() => {
      const fl = this.q('#lightning')
      fl.classList.remove('flash')
      void fl.offsetWidth
      fl.classList.add('flash')
      setTimeout(() => {
        noiseB(0.9, 140, 0.4, 0.14)
        beep(46, 0.7, 'sine', 0.09)
      }, 280 + Math.random() * 500)
      /* the room notices */
      const o = this.aliveOthers()
      if (o.length && !RM()) {
        const p = o[Math.floor(Math.random() * o.length)]
        setTimeout(() => this.startle(p), 320)
      }
      this.scheduleThunder()
    }, 7000 + Math.random() * 9000)
  }

  /* ================= calm mode (proto-v4 accessibility) ================= */
  private calm = false
  setCalm(on: boolean) {
    this.calm = on
    document.documentElement.classList.toggle('calm', on)
    this.dio.setLive(!on)
  }
  isCalm() {
    return this.calm
  }

  /* ================= stage spotlight ================= */
  setSpot(p: P | null) {
    if (!p) {
      this.stage.classList.remove('spot-on')
      this.stage.querySelectorAll('.turnlit').forEach((s) => s.classList.remove('turnlit'))
      return
    }
    const ag = this.seatEl(p)?.querySelector('.agent') as HTMLElement | null
    const w = ag ? ag.offsetWidth || ag.getBoundingClientRect().width : 110 * (p._sc || 1)
    const h = w * 1.28 /* agent viewBox is 100x128 */
    const x = p._x,
      y = p._y - h * 0.3
    const rx = Math.round(w * 0.78),
      ry = Math.round(h * 0.62)
    this.stage.style.setProperty('--spot-x', Math.round(x) + 'px')
    this.stage.style.setProperty('--spot-y', Math.round(y) + 'px')
    this.stage.style.setProperty('--spot-rx', rx + 'px')
    this.stage.style.setProperty('--spot-ry', ry + 'px')
    this.stage.style.setProperty('--spot-w', Math.round(w * 1.5) + 'px')
    this.stage.style.setProperty('--spot-pool-y', Math.round(y + h * 0.34) + 'px')
    this.stage.classList.add('spot-on')
    this.seatEl(p)?.classList.add('turnlit')
  }
  setTurn(id: string | null) {
    const p = this.byId(id) ?? null
    this.turnOf = p
    this.stage.querySelectorAll('.turnlit').forEach((s) => s.classList.remove('turnlit'))
    if (!p) {
      if (!this.selfTalking && !this.micLive) this.setSpot(null)
      return
    }
    this.setSpot(p)
    /* everyone looks at whoever has the floor */
    this.alivePlayers()
      .filter((o) => o !== p)
      .forEach((o, i) => setTimeout(() => this.lookAt(o, p._x, 4200), i * 90))
  }

  /* your mic is open: the spotlight finds you for the whole hold, as in the
     mockup's micStart/micStop — not just while the voice detector fires */
  private micLive = false
  setMicLive(on: boolean) {
    if (on === this.micLive) return
    this.micLive = on
    const me = this.you()
    if (on && me) {
      this.lively()
      beep(700, 0.05, 'sine', 0.05)
      this.setSpot(me)
      this.aliveOthers()
        .slice(0, 4)
        .forEach((o, i) => setTimeout(() => this.lookAt(o, me._x, 2200), i * 110))
    } else {
      this.setSpot(this.turnOf)
    }
  }

  /* voice: mirror who is audibly speaking */
  private selfTalking = false
  setSpeaking(ids: Set<string>) {
    this.players.forEach((p) => {
      const el = this.seatEl(p)
      if (!el) return
      el.classList.toggle('talking', ids.has(p.id))
    })
    const me = this.you()
    const was = this.selfTalking
    this.selfTalking = !!me && ids.has(me.id)
    if (this.selfTalking && !was && me) {
      this.lively()
      if (!this.micLive) this.setSpot(me)
    } else if (!this.selfTalking && was && !this.micLive) {
      this.setSpot(this.turnOf)
    }
  }

  /* ================= bubbles / reactions ================= */
  speak(id: string, text: string, dur = 3400) {
    const p = this.byId(id)
    if (!p) return
    this.talkingUntil = Date.now() + dur
    this.lively()
    const seat = this.seatEl(p)
    if (seat && !p.self) {
      seat.classList.add('talking')
      setTimeout(() => seat.classList.remove('talking'), Math.min(dur, 2600))
    }
    this.others().forEach((o) => {
      if (o === p) return
      const el = this.seatEl(o)
      if (!el || el.classList.contains('ghost')) return
      this.ix.gazeAt(o.id, p._x)
      setTimeout(() => this.ix.gazeClear(o.id), dur * 0.8)
    })
    /* one bubble per speaker, and only a couple in the air at once — six
       people talking used to stack every bubble on the same top clamp */
    this.bubbles = this.bubbles.filter((x) => x.el.isConnected)
    const mine = this.bubbles.find((x) => x.id === id)
    if (mine) {
      mine.el.remove()
      this.bubbles = this.bubbles.filter((x) => x !== mine)
    }
    const cap = handheld() ? 2 : 4
    while (this.bubbles.length >= cap) this.bubbles.shift()!.el.remove()

    const b = document.createElement('div')
    b.className = 'bubble'
    const W = this.RW()
    const onRight = p._x > W * 0.6
    if (onRight) b.classList.add('right')
    b.textContent = text
    this.fx.appendChild(b)
    const bw = Math.min(handheld() ? 170 : 200, text.length * 8 + 40)
    const bh = b.getBoundingClientRect().height || 38
    let bx = onRight ? p._x - bw + 14 : p._x - 14
    bx = Math.max(8, Math.min(W - bw - 8, bx))
    const top = this.insets().t + 46
    let by = p._y - 140 * p._sc - 46
    /* stack upward off anything already in the air, and if there is no sky
       left, sit below the speaker instead of piling onto the clamp */
    for (let i = 0; i < this.bubbles.length; i++) {
      const o = this.bubbles.find((x) => {
        const r = x.el.getBoundingClientRect()
        const sr = this.stage.getBoundingClientRect()
        const ox = r.left - sr.left, oy = r.top - sr.top
        return ox < bx + bw + 6 && ox + r.width + 6 > bx && oy < by + bh + 6 && oy + r.height + 6 > by
      })
      if (!o) break
      by = o.el.getBoundingClientRect().top - this.stage.getBoundingClientRect().top - bh - 8
    }
    if (by < top) by = p._y + 18 * p._sc
    b.style.left = bx + 'px'
    b.style.top = by + 'px'
    this.bubbles.push({ id, el: b })
    pop()
    setTimeout(() => {
      b.classList.add('fade')
      setTimeout(() => {
        b.remove()
        this.bubbles = this.bubbles.filter((x) => x.el !== b)
      }, 400)
    }, dur)
  }

  floatReaction(id: string, emoji: string) {
    const p = this.byId(id)
    if (!p) return
    const el = document.createElement('div')
    el.className = 'floatrx'
    el.textContent = emoji
    el.style.left = p._x + 20 + 'px'
    el.style.top = p._y - 130 * p._sc + 'px'
    this.fx.appendChild(el)
    setTimeout(() => el.remove(), 1500)
    pop()
  }

  /* ================= body language ================= */
  private lookAt(p: P, x: number, dur = 1200) {
    const el = this.seatEl(p)
    if (!el || el.classList.contains('ghost')) return
    /* the same tokens the interaction layer drives, so game beats and idle
       presence never fight over the head transform */
    this.ix.gazeAt(p.id, x)
    setTimeout(() => this.ix.gazeClear(p.id), dur)
  }
  private lookAway(p: P, fromX: number, dur = 1400) {
    const el = this.seatEl(p)
    if (!el || el.classList.contains('ghost')) return
    this.ix.gazeAt(p.id, p._x - (fromX - p._x))
    setTimeout(() => this.ix.gazeClear(p.id), dur)
  }
  private leanIn(p: P, dur = 1400) {
    const el = this.seatEl(p)
    if (!el) return
    el.classList.add('lean-in')
    setTimeout(() => el.classList.remove('lean-in'), dur)
  }
  private leanBack(p: P, dur = 900) {
    const el = this.seatEl(p)
    if (!el) return
    el.classList.add('lean-back')
    setTimeout(() => el.classList.remove('lean-back'), dur)
  }
  private exchangeLooks(a: P, b: P) {
    this.lookAt(a, b._x, 950)
    this.lookAt(b, a._x, 950)
  }
  private emote(p: P, txt: string, cls = '') {
    if (RM()) return
    if (this.fx.querySelectorAll('.emote').length >= 3) return
    const e = document.createElement('div')
    e.className = 'emote ' + cls
    e.textContent = txt
    e.style.left = p._x + 22 * (p._sc || 1) + 'px'
    e.style.top = p._y - 152 * (p._sc || 1) + 'px'
    this.fx.appendChild(e)
    setTimeout(() => e.remove(), 1550)
  }
  private sweatOf(p: P) {
    this.emote(p, '', 'sweat')
  }
  private startle(p: P) {
    const el = this.seatEl(p)
    if (!el) return
    this.emote(p, '!')
    el.querySelector('.agent')?.animate(
      [{ transform: 'translateY(0)' }, { transform: 'translateY(-7px) rotate(2deg)' }, { transform: 'translateY(0)' }],
      { duration: 340, easing: 'cubic-bezier(.3,1.6,.4,1)' },
    )
  }
  laughWave(excludeIds: string[] = []) {
    const cand = this.alivePlayers().filter((o) => !excludeIds.includes(o.id))
    cand.slice(0, 3).forEach((o, i) =>
      setTimeout(() => {
        const el = this.seatEl(o)
        if (!el) return
        el.classList.add('laughing')
        this.emote(o, i === 0 ? 'ha!' : 'haha')
        pop()
        setTimeout(() => el.classList.remove('laughing'), 1100)
      }, i * 160),
    )
  }
  gaspWave(excludeIds: string[] = []) {
    const cand = this.alivePlayers().filter((o) => !excludeIds.includes(o.id))
    cand.forEach((o, i) => setTimeout(() => this.leanBack(o, 800), i * 60))
    cand.slice(0, 2).forEach((o, i) => setTimeout(() => this.emote(o, '!'), 120 + i * 200))
  }
  private boardX() {
    return this.RW() * 0.72
  }

  /* ================= table props ================= */
  private propsEl() {
    return this.q('#props')
  }
  private surfacePoint(p: P, k = 0.22) {
    const tb = this.q('#surface').getBoundingClientRect()
    const cx = tb.left + tb.width / 2,
      cy = tb.top + tb.height * 0.45
    const sx = p._x,
      sy = p._y - 14
    return { x: sx + (cx - sx) * k - tb.left, y: sy + (cy - sy) * k - tb.top }
  }
  private initCups() {
    this.players.forEach((p) => {
      if (!persOf(p.id).cup || !p._x) return
      let c = this.stage.querySelector('#cup-' + CSS.escape(p.id)) as HTMLElement | null
      if (!c) {
        c = document.createElement('div')
        c.className = 'cupprop'
        c.id = 'cup-' + p.id
        c.innerHTML = `<svg viewBox="0 0 26 26"><path class="steam" d="M10 6q2-3 0-5M15 6q2-3 0-5" stroke="#D9C9A8" stroke-width="1.4" fill="none" stroke-linecap="round"/><path d="M6 9h13l-1.6 12a2 2 0 0 1-2 1.6h-6a2 2 0 0 1-2-1.6Z" fill="#F2E7C9"/><path d="M19 11h2.4a2.6 2.6 0 0 1 0 6h-3" fill="none" stroke="#F2E7C9" stroke-width="2"/><ellipse cx="12.5" cy="9.5" rx="6" ry="1.6" fill="#7A5A3A"/></svg>`
        this.propsEl().appendChild(c)
      }
      const pt = this.surfacePoint(p, 0.13)
      c.style.left = pt.x - 12 + 'px'
      c.style.top = pt.y - 12 + 'px'
    })
  }
  private sip(p: P) {
    const c = this.stage.querySelector('#cup-' + CSS.escape(p.id)) as HTMLElement | null
    if (!c) return
    c.classList.add('sipping')
    slurp()
    this.lookAt(p, p._x, 700)
    setTimeout(() => c.classList.remove('sipping'), 750)
  }
  spawnNote(id: string) {
    const p = this.byId(id)
    if (!p || !p._x) return
    const pt = this.surfacePoint(p, 0.42)
    const n = document.createElement('div')
    n.className = 'minnote'
    n.innerHTML = '<i></i>'
    n.style.left = pt.x - 15 + (Math.random() * 14 - 7) + 'px'
    n.style.top = pt.y - 12 + (Math.random() * 10 - 5) + 'px'
    n.style.transform = `rotate(${(Math.random() * 22 - 11) | 0}deg)`
    this.propsEl().appendChild(n)
    this.notes.push(n)
    swish()
    while (this.notes.length > 7) this.notes.shift()!.remove()
    this.notes.slice(0, -3).forEach((o) => o.classList.add('old'))
  }
  private knock(e: PointerEvent) {
    if (this.ix.isOpen()) return
    if (this.phase !== 'discussion' && this.phase !== 'describing' && this.phase !== 'voting') return
    knockS()
    this.lively()
    const tb = this.q('#surface').getBoundingClientRect()
    const r = document.createElement('div')
    r.className = 'ripple'
    r.style.left = e.clientX - tb.left - 11 + 'px'
    r.style.top = e.clientY - tb.top - 11 + 'px'
    this.propsEl().appendChild(r)
    setTimeout(() => r.remove(), 720)
    this.aliveOthers()
      .sort((a, b) => Math.abs(a._x - e.clientX) - Math.abs(b._x - e.clientX))
      .slice(0, 2)
      .forEach((o, i) => setTimeout(() => this.lookAt(o, e.clientX, 900), i * 140))
  }

  /* ================= throwables & the radial =================
     The old aim-then-target mode is gone: you tap a character and their own
     actions bloom around them (interactions.ts). Everything physical about a
     throw — flight, landing, residue, who laughs — lives there too. */
  openRadial(playerId: string) {
    const p = this.byId(playerId)
    if (!p || !p.alive) return
    if (this.ix.isOpen(playerId)) this.ix.close()
    else this.ix.open(playerId)
  }
  closeRadial() {
    this.ix.close()
  }
  radialOpen() {
    return this.ix.isOpen()
  }
  /** play a throw the server just broadcast (every client runs this) */
  throwItem(fromId: string, toId: string, item = 'tomato') {
    this.lively()
    this.ix.land(fromId, toId, item)
  }
  /** play a self-expression the server just broadcast */
  express(playerId: string, key: Expression) {
    this.lively()
    this.ix.express(playerId, key)
  }

  /* ================= scoreboard ================= */
  renderScoreboard() {
    const host = this.stage.querySelector('#sbrows') as HTMLElement | null
    if (!host) return
    const ranked = [...this.players].sort((a, b) => (b.score || 0) - (a.score || 0))
    const top = ranked[0]?.score
    let show: (P | 'gap')[] = ranked
    if (!this.sbOpen) {
      const phone = handheld()
      const n = phone ? 1 : 4 /* the phone wall only has room for a plaque */
      if (ranked.length > n) {
        const lead = ranked.slice(0, n)
        const meIdx = ranked.findIndex((p) => p.self)
        show = meIdx >= n ? [...lead, 'gap', ranked[meIdx]] : lead
      }
    }
    host.innerHTML = show
      .map((p) =>
        p === 'gap'
          ? '<div class="sbgap">···</div>'
          : `<div class="sbrow${p.self ? ' me' : ''}${p.score === top ? ' lead' : ''}">
     <span class="sbrank">${ranked.indexOf(p) + 1}</span>
     <span class="sbdot" style="background:${p.color}"></span>
     <span class="sbname"></span>
     <span class="sbpts">${p.score || 0}</span>
   </div>`,
      )
      .join('')
    // names via textContent (server data, never innerHTML)
    const rows = host.querySelectorAll('.sbrow .sbname')
    let ri = 0
    show.forEach((p) => {
      if (p === 'gap') return
      const el = rows[ri++]
      if (el) el.textContent = p.self ? this.t('you') : p.name
    })
  }
  toggleScoreboard(force?: boolean) {
    const sb = this.q('#scoreboard')
    const sbdim = this.q('#sbdim')
    const want = force !== undefined ? force : !this.sbOpen
    if (want === this.sbOpen) return
    this.sbOpen = want
    this.stage.classList.toggle('sb-open', this.sbOpen)
    this.renderScoreboard()
    this.opts.onScoreboardToggle?.(this.sbOpen)
    if (!this.sbOpen) {
      sb.style.transition = ''
      sb.style.transform = ''
      this.room.appendChild(sb)
      this.room.appendChild(sbdim)
      return
    }
    /* escape #room's stacking context so the popup — and its dim — can sit above every card */
    this.stage.appendChild(sb)
    this.stage.appendChild(sbdim)
    /* a mid-flight transition from the last toggle would still be rendering when we
       measure — freeze to the untransformed rest box first, or the read (and the
       absolute move computed from it) inherits whatever offset was live at that instant */
    sb.style.transition = 'none'
    sb.style.transform = ''
    void sb.offsetWidth /* flush layout so the rect below reflects the rest box */
    /* slide it off the wall to the middle of the room and scale it up */
    const r = sb.getBoundingClientRect(),
      room = this.room.getBoundingClientRect()
    const phone = handheld()
    const kW = Math.min(room.width * (phone ? 0.74 : 0.34), 340) / r.width
    const kH = (room.height * 0.78) / r.height /* never taller than the room */
    const k = Math.min(4.2, kW, kH)
    const dx = room.left + room.width / 2 - (r.left + r.width / 2)
    const dy = room.top + room.height * 0.46 - (r.top + r.height / 2)
    sb.style.transition = ''
    sb.style.transform = `translate(${dx}px,${dy}px) scale(${k}) rotate(0deg)`
    pop()
  }

  /* ================= table announcements ================= */
  tableNote(
    text: string,
    { ms = 2600, kind = '' }: { kick?: string; ms?: number; kind?: string; big?: boolean; dots?: boolean[] } = {},
  ) {
    this.opts.onNote?.(text, { ms, kind })
  }
  clearNote() {
    this.opts.onNote?.(null, { ms: 0, kind: '' })
  }
  /* small confirmation toast under the HUD (proto-v3 "invite link copied") */
  private toastT: number | undefined
  toast(msg: string) {
    window.dispatchEvent(new CustomEvent('uc:toast', { detail: msg }))
    pop()
  }
  flashHint(txt: string, ms = 2600) {
    this.tableNote(txt, { ms })
  }

  /* ================= idle life ================= */
  private pickAction(w: Record<string, number>) {
    let sum = 0
    for (const k in w) sum += w[k]
    let r = Math.random() * sum
    for (const k in w) {
      r -= w[k]
      if (r <= 0) return k
    }
    return 'glance'
  }
  private idleLife() {
    clearTimeout(this.idleTimer)
    this.idleTimer = window.setTimeout(() => {
      if (this.destroyed) return
      if (!document.hidden && !RM() && !CALM()) {
        const alive = this.aliveOthers()
        if (alive.length && Date.now() >= this.talkingUntil) {
          const o = alive[Math.floor(Math.random() * alive.length)]
          const act = this.pickAction(persOf(o.id).w)
          if (act === 'glance') {
            const tgt = alive[Math.floor(Math.random() * alive.length)]
            if (tgt !== o) this.lookAt(o, tgt._x, 1400)
          } else if (act === 'board') this.lookAt(o, this.boardX(), 1700)
          else if (act === 'clock') this.lookAt(o, this.comp?.cx ?? this.RW() / 2, 1500)
          else if (act === 'doze') {
            const z = this.seatEl(o)?.querySelector('.zz')
            if (z) {
              z.classList.remove('on')
              void (z as HTMLElement).offsetWidth
              z.classList.add('on')
            }
          } else if (act === 'sip') this.sip(o)
          else
            this.seatEl(o)
              ?.querySelector('.agent')
              ?.animate(
                [{ transform: 'rotate(0)' }, { transform: 'rotate(-2.6deg) translateY(-3px)' }, { transform: 'rotate(0)' }],
                { duration: 850, easing: 'ease-in-out' },
              )
        }
      }
      this.idleLife()
    }, 2300 + Math.random() * 2500)
  }

  /* ================= silence engine ================= */
  private silenceVignette() {
    const o = this.aliveOthers()
    if (o.length < 3) return
    const v = this.vidx++ % 4
    if (v === 0) {
      const a = o[0],
        b = o[o.length - 1]
      this.exchangeLooks(a, b)
      setTimeout(() => {
        this.lookAway(b, a._x, 1200)
        this.sweatOf(b)
      }, 950)
    } else if (v === 1) {
      const a = o[0]
      this.lookAt(a, this.boardX(), 1600)
      setTimeout(() => {
        const n = o.find((x) => x !== a)
        if (n) this.lookAt(n, a._x, 900)
      }, 700)
    } else if (v === 2) {
      const a = o[1] ?? o[0]
      const z = this.seatEl(a)?.querySelector('.zz')
      if (z) {
        z.classList.remove('on')
        void (z as HTMLElement).offsetWidth
        z.classList.add('on')
      }
      setTimeout(() => {
        const n = [...o].sort((p, q) => Math.abs(p._x - a._x) - Math.abs(q._x - a._x))[1]
        if (n) {
          this.leanIn(n, 700)
          setTimeout(() => this.startle(a), 520)
        }
      }, 1700)
    } else {
      const a = o.find((x) => persOf(x.id).cup) || o[0]
      this.sip(a)
      setTimeout(() => {
        const n = o.find((x) => x !== a)
        if (n) this.lookAt(n, a._x, 900)
      }, 600)
    }
  }

  /* ================= accusation / social beats ================= */
  susSpawn(targetId: string) {
    const target = this.byId(targetId)
    if (!target) return
    const pt = this.surfacePoint(target, 0.28)
    const s = document.createElement('div')
    s.className = 'susmark'
    s.textContent = '?'
    s.style.left = pt.x - 13 + 'px'
    s.style.top = pt.y - 13 + 'px'
    this.propsEl().appendChild(s)
    setTimeout(() => {
      s.style.opacity = '0'
      setTimeout(() => s.remove(), 900)
    }, 6000)
  }

  /* ================= voting ================= */
  beginVoting() {
    Object.values(this.prepTokens).forEach((tk) => tk.remove())
    this.prepTokens = {}
    Object.values(this.ballots).forEach((b) => b.remove())
    this.ballots = {}
    this.stage.querySelectorAll('.seat').forEach((s) => s.classList.remove('hasvoted'))
    /* tension beat: everyone slides a blank ballot out in front of them */
    const voters = this.alivePlayers()
    voters.forEach((p, i) =>
      this.after(600 + i * 160, () => {
        const pt = this.surfacePoint(p, 0.1)
        const tk = document.createElement('div')
        tk.className = 'ballot'
        tk.style.left = pt.x - 10 + 'px'
        tk.style.top = pt.y - 10 + 'px'
        this.propsEl().appendChild(tk)
        this.prepTokens[p.id] = tk
        clack()
      }),
    )
  }
  /* a vote goes face-down into the middle. Nobody sees the target. */
  markVoted(voterId: string) {
    const voter = this.byId(voterId)
    if (!voter || this.ballots[voterId]) return
    clack()
    const b = this.prepTokens[voterId]
    if (b) {
      const tb = this.q('#surface').getBoundingClientRect()
      const tr = this.q('#tray').getBoundingClientRect()
      const tp = { x: tr.left - tb.left + tr.width / 2, y: tr.top - tb.top + tr.height * 0.5 }
      const jx = Math.random() * 26 - 13,
        jy = Math.random() * 14 - 7
      b.style.left = tp.x - 10 + jx + 'px'
      b.style.top = tp.y - 10 + jy + 'px'
      b.style.transform = `rotate(${(Math.random() * 40 - 20) | 0}deg)`
      this.ballots[voterId] = b
      delete this.prepTokens[voterId]
    }
    const seat = this.seatEl(voter)
    if (seat) {
      seat.classList.add('hasvoted')
      const chip = seat.querySelector('.votechip') as HTMLElement
      chip.textContent = ''
      const s = document.createElement('span')
      s.textContent = '✓ ' + this.t('voted_badge')
      chip.appendChild(s)
      this.leanIn(voter, 650)
    }
    setTimeout(() => tick(), 780)
  }
  resetVoteChips() {
    this.stage.querySelectorAll('.seat').forEach((s) => {
      s.classList.remove('hasvoted')
      const chip = s.querySelector('.votechip')
      if (chip) chip.innerHTML = '<span class="thinkdots"><i></i><i></i><i></i></span>'
    })
  }

  /* tally: flip the pile, then each ballot flies to whoever it named */
  revealBallots(votes: { voterId: string; target: string }[], cb: () => void) {
    votes.forEach((v, i) =>
      this.after(i * 190, () => {
        const b = this.ballots[v.voterId]
        if (!b) return
        const voter = this.byId(v.voterId)
        const target = this.byId(v.target)
        b.classList.add('flip')
        setTimeout(() => {
          if (voter) {
            b.style.background = voter.color
            b.style.borderColor = 'rgba(0,0,0,.4)'
          }
          if (target) {
            const pt = this.surfacePoint(target, 0.34)
            b.style.left = pt.x - 10 + (Math.random() * 18 - 9) + 'px'
            b.style.top = pt.y - 10 + 'px'
            const s = this.seatEl(target)
            if (s) {
              s.classList.add('accused-glow')
              setTimeout(() => s.classList.remove('accused-glow'), 700)
            }
          } else {
            /* skip: the ballot flips blank and fades where it lies */
            b.style.opacity = '.35'
          }
          clack()
        }, 230)
      }),
    )
    this.after(votes.length * 190 + 900, cb)
  }

  clearBallots() {
    this.stage.querySelectorAll('.ballot').forEach((b) => b.remove())
    this.ballots = {}
    this.prepTokens = {}
  }

  /* ================= verdict ================= */
  runVerdict(
    result: { votes: { voterId: string; target: string }[]; eliminatedId: string | null; revealedRole?: string },
    labels: { stampFor: (role?: string) => string; tieTitle: string; tieSub: string },
  ) {
    this.verdictSkip = false
    /* the verdict wrap becomes visible the instant the phase flips, so the
       PREVIOUS round's tally, polaroid and stamp must be wiped before the
       ballots start flipping — otherwise the old result shows through */
    const race = this.q('#tallyrace')
    race.innerHTML = ''
    race.style.opacity = ''
    const file = this.q('#verdictfile')
    file.classList.remove('in')
    ;(file.querySelector('.vface') as HTMLElement).innerHTML = ''
    ;(file.querySelector('.vname') as HTMLElement).textContent = ''
    const stamp = this.q('#stamp')
    stamp.classList.remove('slam')
    stamp.textContent = ''
    this.flashHint(this.t('tally_note'), 1800)
    this.revealBallots(result.votes, () => this.runTally(result, labels))
  }
  private runTally(
    result: { votes: { voterId: string; target: string }[]; eliminatedId: string | null; revealedRole?: string },
    labels: { stampFor: (role?: string) => string; tieTitle: string; tieSub: string },
  ) {
    const counts: Record<string, number> = {}
    result.votes.forEach((v) => {
      if (v.target !== 'skip') counts[v.target] = (counts[v.target] || 0) + 1
    })
    const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1])
    const race = this.q('#tallyrace')
    race.innerHTML = ''
    race.style.opacity = ''
    const file = this.q('#verdictfile')
    file.classList.remove('in')
    const stamp = this.q('#stamp')
    stamp.classList.remove('slam')
    const shown = ranked.slice(0, 4)
    shown.forEach(([id]) => {
      const p = this.byId(id)
      if (!p) return
      const col = document.createElement('div')
      col.className = 'trcol'
      col.innerHTML = `<div class="trstack" id="stack-${p.id}"></div><div class="trface">${agentSVG(p.avatarIdx, { coat: false })}</div><div class="trname"></div>`
      ;(col.querySelector('.trname') as HTMLElement).textContent = p.self ? this.t('you') : p.name
      race.appendChild(col)
    })
    /* drop the votes in one at a time, in ballot order */
    const feed = result.votes.filter((v) => shown.some(([id]) => id === v.target))
    feed.forEach((v, i) =>
      this.after(360 + i * 340, () => {
        if (this.verdictSkip) return
        const voter = this.byId(v.voterId)
        const st = this.stage.querySelector('#stack-' + CSS.escape(v.target)) as HTMLElement | null
        if (!st) return
        const tk = document.createElement('div')
        tk.className = 'tk'
        tk.style.background = voter ? voter.color : '#888'
        st.appendChild(tk)
        tick()
      }),
    )
    const total = 360 + feed.length * 340
    const finish = () => {
      if (!result.eliminatedId) this.tieVerdict(ranked.filter(([, n]) => n === (ranked[0]?.[1] ?? 0)).map(([id]) => id), labels)
      else this.revealVerdict(result.eliminatedId, result.revealedRole, labels)
    }
    this.after(total + 650, finish)
    const wrap = this.q('#verdictwrap')
    wrap.onclick = () => {
      if (!this.verdictSkip) {
        this.verdictSkip = true
        this.clearDemo()
        finish()
      }
    }
  }
  /* nobody goes home on a tie — one card, then straight back to the table */
  private tieVerdict(leaders: string[], labels: { stampFor: (role?: string) => string; tieTitle: string; tieSub: string }) {
    this.clearDemo()
    const race = this.q('#tallyrace')
    const file = this.q('#verdictfile')
    ;(file.querySelector('.vface') as HTMLElement).innerHTML = leaders
      .map((id) => {
        const p = this.byId(id)
        return p ? `<span style="display:inline-block;width:46%">${agentSVG(p.avatarIdx, { coat: false })}</span>` : ''
      })
      .join('')
    ;(file.querySelector('.vname') as HTMLElement).textContent = leaders
      .map((id) => {
        const p = this.byId(id)
        return p ? (p.self ? this.t('you') : p.name) : ''
      })
      .filter(Boolean)
      .join(' · ')
    race.style.opacity = '0'
    file.classList.add('in')
    const stamp = this.q('#stamp')
    this.after(500, () => {
      stamp.textContent = labels.tieTitle
      stamp.style.color = '#C9CFFF'
      stamp.style.borderColor = '#C9CFFF'
      stamp.classList.add('slam')
      thud()
      this.flashHint(labels.tieSub, 2600)
    })
  }
  private revealVerdict(
    accusedId: string,
    role: string | undefined,
    labels: { stampFor: (role?: string) => string },
  ) {
    this.clearDemo()
    const accused = this.byId(accusedId)
    if (!accused) return
    const race = this.q('#tallyrace')
    const file = this.q('#verdictfile')
    ;(file.querySelector('.vface') as HTMLElement).innerHTML = agentSVG(accused.avatarIdx, { coat: false })
    ;(file.querySelector('.vname') as HTMLElement).textContent = accused.self ? this.t('you') : accused.name
    race.style.opacity = '0'
    file.classList.add('in')
    const stamp = this.q('#stamp')
    this.after(600, () => {
      const col = role === 'civilian' ? '#3DDC97' : role === 'undercover' ? '#FF4D5E' : '#C9A6FF'
      stamp.textContent = labels.stampFor(role)
      stamp.style.color = col
      stamp.style.borderColor = col
      stamp.classList.add('slam')
      thud()
      this.stage.classList.add('shake')
      setTimeout(() => this.stage.classList.remove('shake'), 500)
      this.gaspWave([accused.id])
      if (role === 'mrwhite') {
        /* the room realizes who they caught: lights die, one spotlight */
        this.after(1000, () => {
          sting()
          this.stage.classList.add('is-blackout')
          const ws = this.q('#whitespot')
          ws.style.left = accused._x + 'px'
          ws.style.top = accused._y - 60 + 'px'
          this.stage.classList.add('whitespot-on')
          this.seatEl(accused)?.classList.add('spotlit')
          this.aliveOthers()
            .filter((o) => o.id !== accused.id)
            .forEach((o) => this.seatEl(o)?.classList.add('dimmed'))
        })
      } else {
        /* elimination: stand up, collect the dossier, walk into the dark */
        this.after(900, () => {
          race.style.opacity = ''
          race.innerHTML = ''
          this.walkOff(accused.id)
        })
      }
    })
  }
  walkOff(id: string) {
    const p = this.byId(id)
    const seat = this.seatEl(p)
    if (!p || !seat) return
    const dir = p._x < innerWidth / 2 ? -1 : 1
    seat.style.setProperty('--exit', dir * this.RW() * 0.24 + 'px')
    swish()
    knockS()
    seat.classList.add('walkoff')
    setTimeout(() => {
      seat.classList.remove('walkoff')
      seat.classList.add('ghost', 'vacated') /* empty chair: nameplate + cup stay behind */
    }, 1750)
  }

  /* ================= Mr. White ================= */
  enterMrWhite(whiteId: string) {
    const white = this.byId(whiteId)
    if (!white) return
    const seat = this.seatEl(white)
    /* phase change wiped stage classes — restore the blackout + spotlight */
    this.stage.classList.add('is-blackout', 'whitespot-on')
    const ws = this.q('#whitespot')
    ws.style.left = white._x + 'px'
    ws.style.top = white._y - 60 + 'px'
    seat?.classList.remove('ghost')
    seat?.classList.add('spotlit')
    this.leanIn(white, 2200)
    this.aliveOthers()
      .filter((o) => o.id !== white.id)
      .forEach((o) => this.seatEl(o)?.classList.add('dimmed'))
  }
  mrWhiteHeartbeat() {
    heartbeat()
  }
  /* wrong answer: sad synth, head drops, lights come back, the table loses it */
  mrWhiteFails(whiteId: string) {
    const seat = this.seatEl(this.byId(whiteId))
    womp()
    seat?.classList.remove('spotlit')
    seat?.classList.add('headdown')
    const white = this.byId(whiteId)
    if (white) this.sweatOf(white)
    this.after(900, () => {
      this.stage.classList.remove('is-blackout', 'whitespot-on')
      this.stage.querySelectorAll('.seat.dimmed').forEach((s) => s.classList.remove('dimmed'))
      this.laughWave([whiteId])
    })
    this.after(2100, () => {
      seat?.classList.remove('headdown')
      this.walkOff(whiteId)
    })
  }

  /* ================= start celebration (proto-v3: the bell rings) ================= */
  startCelebration() {
    this.tableNote(this.t('start_flash'), { big: true, kind: 'good', ms: 2100 })
    chime()
    this.alivePlayers().forEach((p, i) => this.after(i * 90, () => this.seatCheer(p)))
    this.confetti()
  }

  /* ================= game over ================= */
  enterGameOver(winnerIds: string[]) {
    chime()
    this.stage.querySelectorAll('.ballot').forEach((b) => {
      ;(b as HTMLElement).style.opacity = '0'
      setTimeout(() => b.remove(), 600)
    })
    this.ballots = {}
    this.prepTokens = {}
    setTimeout(() => this.restage(), 650)
    this.stage.querySelectorAll('.seat').forEach((s) => s.classList.remove('dimmed', 'headdown', 'spotlit'))
    // winners bounce
    winnerIds.forEach((id, i) => {
      const el = this.seatEl(this.byId(id))
      if (!el) return
      el.classList.remove('ghost')
      this.after(400 + i * 160, () =>
        el.querySelector('.agent')?.animate(
          [{ transform: 'translateY(0)' }, { transform: 'translateY(-16px)' }, { transform: 'translateY(0)' }],
          { duration: 600, iterations: 3, easing: 'ease-in-out' },
        ),
      )
    })
    this.confetti()
  }
  private confetti() {
    const cols = ['#FFB454', '#FF4D5E', '#3DDC97', '#B48CFF', '#6EC1FF', '#F2E7C9']
    for (let i = 0; i < 90; i++) {
      this.after(Math.random() * 1800, () => {
        const c = document.createElement('div')
        c.className = 'conf'
        c.style.left = Math.random() * 100 + 'vw'
        c.style.background = cols[i % 6]
        c.style.animationDuration = 2.4 + Math.random() * 2 + 's'
        c.style.borderRadius = Math.random() > 0.5 ? '50%' : '2px'
        this.fx.appendChild(c)
        setTimeout(() => c.remove(), 4600)
      })
    }
  }

  /* ================= phase machine ================= */
  setPhase(p: string, real?: Phase) {
    this.phaseSeq++
    this.clearDemo()
    this.phase = p
    if (real) this.realPhase = real
    /* blackout/spotlight are owned by the Mr. White beat — never let them leak forward */
    this.stage.className = 'p-' + p
    this.ix.close()
    if (this.sbOpen) this.toggleScoreboard(false)
    this.stage.querySelectorAll('.seat').forEach((el) => ((el as HTMLElement).style.opacity = ''))
    if (p === 'lobby') this.enterLobby()
    else if (p === 'reveal') this.enterReveal()
    else if (p === 'discussion' || p === 'describing') this.enterDiscussion(p)
    else if (p === 'voting') this.enterVoting()
    /* the phase decides whether ghost chairs exist — re-solve the circle */
    this.layoutSeats()
  }
  private enterLobby() {
    this.q('#splats').innerHTML = ''
    this.propsEl().innerHTML = ''
    this.notes.length = 0
    this.prepTokens = {}
    this.ballots = {}
    this.stage.querySelectorAll('.token,.ballot').forEach((e) => e.remove())
    this.setTurn(null)
    this.stage.classList.remove('is-blackout', 'whitespot-on')
    this.stage
      .querySelectorAll('.seat')
      .forEach((s) =>
        s.classList.remove('ghost', 'spotlit', 'accused-glow', 'vacated', 'dimmed', 'headdown', 'walkoff', 'laughing', 'lean-in', 'lean-back', 'turnlit', 'hasvoted'),
      )
    this.resetVoteChips()
    this.layoutSeats()
  }
  private enterReveal() {
    this.clearNote()
    this.after(350, swish) /* folder slides across the felt */
    this.after(950, () => beep(140, 0.09, 'sine', 0.1)) /* ...and lands */
  }
  private enterDiscussion(_p: string) {
    this.lively()
    /* last round's ballots never survive into a new clue round */
    this.clearBallots()
    this.resetVoteChips()
  }
  private enterVoting() {
    this.setTurn(null)
    this.beginVoting()
  }

  startRoundSweep() {
    /* a round owns its clues: sweep last round's paper off the felt */
    this.notes.forEach((n) => n.remove())
    this.notes.length = 0
    this.stage.querySelectorAll('.susmark').forEach((m) => m.remove())
    chime()
  }
}

/* The mockup's world engine, ported from docs/design/proto-v2-table.html.
   Everything physical — seats, lamp, spotlight, weather, throwables, ballots,
   verdict ritual, idle life — is imperative DOM work on the #stage subtree,
   exactly as the approved prototype does it. React owns the HUD, the action
   bar, the conversation dock and the overlay cards; this engine owns the room. */

import { agentSVG, agentColor } from './rig'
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
  ticktock,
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
  score: number
}

type EngineOpts = {
  t: (key: string, params?: Record<string, string | number>) => string
  onSeatClick: (playerId: string) => void
  onScoreboardToggle?: (open: boolean) => void
}

type P = StagePlayer & { color: string; _x: number; _y: number; _sc: number }

const clampN = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const RM = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/* ================= environment data (verbatim from the mockup) ================= */
const PLACES: Record<string, { props: (poster: string) => string }> = {
  office: {
    props: (poster) => `
   <div class="clock"><i class="h"></i><i class="m"></i></div>
   <div class="poster"><b>WANTED</b><span class="mugsil"></span><span>${poster}</span></div>
   <div class="shelf">
     <svg class="prop plant" viewBox="0 0 40 50"><path d="M20 50 L20 26" stroke="#3B7A4E" stroke-width="3"/><path d="M20 32 C10 28 6 18 8 10 C16 14 20 22 20 32 M20 28 C28 24 34 16 33 8 C25 12 21 20 20 28" fill="#4E9E63"/><path d="M12 50 h16 l-2 -10 h-12 z" fill="#B0563A"/></svg>
     <svg class="prop radio" viewBox="0 0 60 40"><rect x="2" y="8" width="56" height="30" rx="6" fill="#6B4A32"/><circle cx="16" cy="23" r="8" fill="#2A1F18"/><circle cx="16" cy="23" r="5" fill="#D9B96E"/><rect x="30" y="14" width="22" height="6" rx="3" fill="#2A1F18"/><rect x="30" y="24" width="22" height="6" rx="3" fill="#2A1F18"/><path d="M8 8 L20 0" stroke="#2A1F18" stroke-width="2"/></svg>
     <svg class="prop files" viewBox="0 0 44 40"><rect x="2" y="6" width="10" height="34" rx="2" fill="#C4A055"/><rect x="14" y="2" width="10" height="38" rx="2" fill="#B2904A"/><rect x="26" y="8" width="10" height="32" rx="2" fill="#D9B96E"/></svg>
   </div>`,
  },
  beach: {
    props: () => `
   <svg class="wprop" style="left:33%;top:9%;width:5.5%" viewBox="0 0 40 120"><rect x="10" y="0" width="20" height="112" rx="10" fill="#F2E7C9"/><rect x="17.5" y="6" width="5" height="100" rx="3" fill="#FF8A5B"/><ellipse cx="20" cy="116" rx="9" ry="4" fill="rgba(0,0,0,.25)"/></svg>
   <svg class="wprop" style="left:19%;top:5%;width:13%" viewBox="0 0 200 46"><path d="M0 6 Q50 30 100 12 T200 8" stroke="#8A6642" stroke-width="2" fill="none"/>
     <g fill="#F7E3C0"><path d="M28 14c6 0 10 5 9 11l-18 1c-1-7 3-12 9-12z"/><path d="M74 22c6 0 10 5 9 11l-18 1c-1-7 3-12 9-12z" fill="#FFD1B0"/><path d="M120 16c6 0 10 5 9 11l-18 1c-1-7 3-12 9-12z" fill="#F2E7C9"/><path d="M166 14c6 0 10 5 9 11l-18 1c-1-7 3-12 9-12z" fill="#FFE0C2"/></g></svg>
   <svg class="wprop" style="right:6%;top:12%;width:9%" viewBox="0 0 70 90"><ellipse cx="35" cy="30" rx="30" ry="17" fill="#E8D2A2"/><ellipse cx="35" cy="26" rx="18" ry="12" fill="#D9BE86"/><path d="M8 30 h54" stroke="#C77A4A" stroke-width="4"/><ellipse cx="35" cy="86" rx="16" ry="4" fill="rgba(0,0,0,.2)"/></svg>`,
  },
  cabin: {
    props: () => `
   <svg class="wprop" style="left:34%;top:7%;width:11%" viewBox="0 0 120 80"><path d="M60 74 L60 40" stroke="#6B4A32" stroke-width="6"/><path d="M60 44 C40 40 22 24 14 6 C36 10 54 24 60 44 M60 40 C80 36 98 20 106 4 C84 8 66 22 60 40" fill="none" stroke="#D9C9A8" stroke-width="5" stroke-linecap="round"/><ellipse cx="60" cy="76" rx="14" ry="4" fill="rgba(0,0,0,.3)"/></svg>
   <div class="wprop" style="left:46.5%;top:10%;width:5%;aspect-ratio:.78;background:linear-gradient(170deg,#4A3524,#31241A);border:4px solid #6B4A32;border-radius:3px;display:flex;align-items:flex-end;justify-content:center;overflow:hidden">
     <svg viewBox="0 0 40 40" style="width:100%"><path d="M0 40 L12 16 L24 40Z" fill="#2E4A3C"/><path d="M16 40 L28 10 L40 40Z" fill="#3B5E4A"/><circle cx="31" cy="9" r="4" fill="#F4EBD0"/></svg></div>
   <svg class="wprop" style="right:7%;top:16%;width:10%" viewBox="0 0 90 70"><g stroke="#8A6642" stroke-width="4" fill="none"><ellipse cx="30" cy="30" rx="15" ry="24" transform="rotate(-20 30 30)"/><ellipse cx="60" cy="30" rx="15" ry="24" transform="rotate(20 60 30)"/></g><path d="M22 54 L68 54" stroke="#6B4A32" stroke-width="5"/></svg>`,
  },
}

const WEATHERS: Record<string, { particles: string | null; amb: string | null; thunder?: boolean; heavy?: boolean }> = {
  clear: { particles: null, amb: null },
  sunny: { particles: 'dust', amb: null },
  rain: { particles: 'rain', amb: 'rain', thunder: false },
  storm: { particles: 'rain', amb: 'storm', thunder: true, heavy: true },
  snow: { particles: 'snow', amb: null },
  fog: { particles: null, amb: 'wind' },
  overcast: { particles: null, amb: null },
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
  private turnOf: P | null = null
  private aimMode: string | null = null
  private sbOpen = false
  private curEnv = 'office'
  private curWx = 'clear'
  private lastLively = Date.now()
  private talkingUntil = 0
  private idleTimer: number | undefined
  private silenceInt: number | undefined
  private thunderT: number | undefined
  private noteT: number | undefined
  private demoTimers: number[] = []
  private phaseSeq = 0
  private vidx = 0
  private prepTokens: Record<string, HTMLElement> = {}
  private ballots: Record<string, HTMLElement> = {}
  private notes: HTMLElement[] = []
  private ro: ResizeObserver
  private wctx: CanvasRenderingContext2D
  private parts: any[] = []
  private pMode: string | null = null
  private pRAF = 0
  private destroyed = false
  verdictSkip = false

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
    this.room.addEventListener('transitionend', (e) => {
      if ((e as TransitionEvent).propertyName === 'right') this.restage()
    })
    this.q('.table-felt').addEventListener('pointerdown', (e) => this.knock(e as PointerEvent))
    this.q('#scoreboard').addEventListener('click', (e) => {
      e.stopPropagation()
      this.toggleScoreboard()
    })
    this.q('#sbdim').addEventListener('click', () => this.toggleScoreboard(false))
    this.syncViewport()
    this.setEnv('office')
    this.setWeather('clear')
    this.idleLife()
    this.silenceInt = window.setInterval(() => {
      if ((this.phase !== 'discussion' && this.phase !== 'describing') || document.hidden || RM()) return
      if (Date.now() - this.lastLively > 7800) {
        this.lastLively = Date.now() - 3800
        this.silenceVignette()
      }
    }, 2400)
  }

  destroy() {
    this.destroyed = true
    this.ro.disconnect()
    clearTimeout(this.idleTimer)
    clearInterval(this.silenceInt)
    clearTimeout(this.thunderT)
    clearTimeout(this.noteT)
    this.clearDemo()
    cancelAnimationFrame(this.pRAF)
    setAmbience(null)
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
    const w = this.stage.getBoundingClientRect().width
    document.documentElement.dataset.vw = w < 900 ? 'phone' : w < 1240 ? 'mid' : 'wide'
    setTimeout(() => this.renderScoreboard(), 0)
  }
  restage() {
    this.layoutSeats()
    this.drawGarland()
    this.sizeCanvas()
    this.syncTableCentre()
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

  private syncTableCentre() {
    const tb = this.q('#table').getBoundingClientRect()
    const rb = this.room.getBoundingClientRect()
    this.stage.style.setProperty('--table-cx', Math.round(tb.left - rb.left + tb.width / 2) + 'px')
    this.stage.style.setProperty('--table-cy', Math.round(tb.top - rb.top + tb.height * 0.44) + 'px')
  }

  /* ================= seats ================= */
  setPlayers(list: StagePlayer[], { arrive = false } = {}) {
    const prevIds = new Set(this.players.map((p) => p.id))
    this.players = list.map((p) => {
      const old = this.players.find((q) => q.id === p.id)
      return { _x: old?._x ?? 0, _y: old?._y ?? 0, _sc: old?._sc ?? 1, ...p, color: agentColor(p.avatarIdx) }
    })
    // remove seats of players who left
    this.stage.querySelectorAll('.seat').forEach((el) => {
      const id = el.id.slice(5)
      if (!this.players.some((p) => p.id === id)) el.remove()
    })
    this.layoutSeats()
    // ghosts + connection + arrival animation
    this.players.forEach((p) => {
      const el = this.seatEl(p)
      if (!el) return
      el.classList.toggle('ghost', !p.alive)
      el.classList.toggle('ready', !!p.ready)
      const np = el.querySelector('.nameplate') as HTMLElement
      if (np) np.style.opacity = p.connected ? '' : '.45'
      if (arrive && !prevIds.has(p.id) && !p.self) {
        el.querySelector('.agent')?.animate(
          [
            { transform: 'translateY(-40px) scale(.6)', opacity: 0 },
            { transform: 'translateY(4px) scale(1.05)', opacity: 1 },
            { transform: 'translateY(0) scale(1)' },
          ],
          { duration: 520, easing: 'cubic-bezier(.3,1.4,.4,1)' },
        )
        pop()
      }
    })
    this.renderScoreboard()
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

  layoutSeats() {
    const W = this.RW(),
      H = this.RH()
    const phone = document.documentElement.dataset.vw === 'phone'
    const cx = W * 0.5,
      cy = H * (phone ? 0.56 : 0.63),
      rx = Math.min(W * (phone ? 0.44 : 0.46), 560),
      ry = H * (phone ? 0.19 : 0.152) * 1.28
    /* the player takes the near chair (270°); everyone else is spread evenly across
       the far arc, so 6, 7 or 8 players all sit in a balanced ring */
    const guests = this.players.filter((q) => !q.self)
    const A0 = 212,
      A1 = -32
    const angles: Record<string, number> = {}
    const me = this.you()
    if (me) angles[me.id] = 270
    guests.forEach((q, i) => {
      angles[q.id] = guests.length < 2 ? 90 : A0 + (A1 - A0) * (i / (guests.length - 1))
    })
    const seatsEl = this.q('#seats')
    this.players.forEach((p) => {
      const a = ((angles[p.id] ?? 90) * Math.PI) / 180
      const x = cx + rx * Math.cos(a)
      let y = cy - ry * Math.sin(a) - (Math.sin(a) > 0 ? H * 0.02 : 0)
      if (p.self) y += H * 0.052 /* nearest chair: sit low so the table edge reads in front of you */
      const depth = (Math.sin(a) + 1) / 2 // 1 = far
      const sc = 1.02 - depth * 0.3
      let el = this.seatEl(p)
      if (!el) {
        el = document.createElement('div')
        el.className = 'seat'
        el.id = 'seat-' + p.id
        if (p.self) el.classList.add('self')
        el.innerHTML = `<div class="voicering"></div><div class="targetring"></div>
    <div class="agent">${agentSVG(p.avatarIdx)}</div>
    <span class="zz">z</span>
    <div class="nameplate"><span class="dot" style="background:${p.color};box-shadow:0 0 5px ${p.color}"></span><span class="nm"></span></div>
    <div class="votechip"><span class="thinkdots"><i></i><i></i><i></i></span></div>`
        ;(el.querySelector('.nm') as HTMLElement).textContent = p.self ? this.t('you') : p.name
        seatsEl.appendChild(el)
        el.addEventListener('click', () => this.opts.onSeatClick(p.id))
      }
      const half = (phone ? 78 : 110) * sc * 0.55
      el.style.left = clampN(x, half, W - half) + 'px'
      el.style.top = y + 'px'
      el.style.zIndex = String(12 + Math.round((1 - depth) * 6))
      ;(el.querySelector('.agent') as HTMLElement).style.width = 110 * sc + 'px'
      p._x = clampN(x, half, W - half)
      p._y = y
      p._sc = sc
    })
    this.initCups()
    this.syncTableCentre()
    /* lobby safe zone: the lobby stack may never cover your own character —
       publish the y just above your seat (hat included) as its floor */
    const meEl = this.seatEl(this.you())
    if (meEl) {
      const st = this.stage.getBoundingClientRect()
      const r = meEl.getBoundingClientRect()
      this.stage.style.setProperty('--lobby-floor', Math.max(120, Math.round(r.top - st.top - 14)) + 'px')
    }
  }

  /* ================= garland ================= */
  drawGarland() {
    const g = this.q('#garlandsvg')
    const cols = ['#FFB454', '#FF4D5E', '#3DDC97', '#B48CFF', '#6EC1FF']
    const W = g.clientWidth || innerWidth,
      H = g.clientHeight || 60
    g.setAttribute('viewBox', `0 0 ${W} ${H}`)
    g.setAttribute('preserveAspectRatio', 'none')
    const segs = 4
    let s = ''
    const pts: [number, number][] = []
    for (let i = 0; i <= segs; i++) pts.push([(i * W) / segs, 8 + (i % 2) * 2])
    let d = `M${pts[0][0]} ${pts[0][1]}`
    for (let i = 0; i < segs; i++) {
      const [x0] = pts[i],
        [x1, y1] = pts[i + 1]
      d += ` Q ${(x0 + x1) / 2} ${H * 0.92} ${x1} ${y1}`
    }
    s += `<path d="${d}" stroke="#241C15" stroke-width="2" fill="none"/>`
    const n = 16
    for (let i = 1; i < n; i++) {
      const x = (i * W) / n
      const seg = Math.min(segs - 1, Math.floor(x / (W / segs)))
      const [x0, y0] = pts[seg],
        [x1, y1] = pts[seg + 1]
      const tt = (x - x0) / (x1 - x0)
      const y = (1 - tt) * (1 - tt) * y0 + 2 * (1 - tt) * tt * (H * 0.92) + tt * tt * y1
      const c = cols[i % 5]
      s += `<line x1="${x}" y1="${y}" x2="${x}" y2="${y + 5}" stroke="#241C15" stroke-width="1.4"/>
      <circle class="gl" cx="${x}" cy="${y + 9}" r="4.2" fill="${c}" style="color:${c};animation-delay:${(i * 0.31) % 2.6}s"/>`
    }
    g.innerHTML = s
  }

  /* ================= environment ================= */
  setEnv(id: string) {
    if (!PLACES[id]) return
    this.curEnv = id
    this.stage.dataset.env = id
    this.q('#propset').innerHTML = PLACES[id].props(this.t('poster'))
    this.layoutSeats()
    this.drawGarland()
  }
  setWeather(id: string) {
    if (!WEATHERS[id]) id = 'clear'
    this.curWx = id
    this.stage.dataset.weather = id
    this.startParticles(WEATHERS[id].particles)
    setAmbience(WEATHERS[id].amb)
    this.scheduleThunder()
  }
  refreshLang() {
    this.setEnv(this.curEnv)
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
    const heavy = WEATHERS[this.curWx]?.heavy
    const n = this.pMode === 'rain' ? (heavy ? 190 : 120) : this.pMode === 'snow' ? 90 : 34
    for (let i = 0; i < n; i++) this.parts.push(this.newPart())
    this.pRAF = requestAnimationFrame(() => this.drawParts())
  }
  private newPart(): any {
    const W = this.RW(),
      H = this.RH()
    if (this.pMode === 'rain') {
      const heavy = WEATHERS[this.curWx]?.heavy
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
    const heavy = WEATHERS[this.curWx]?.heavy
    const wind = heavy ? 3.4 : this.pMode === 'rain' ? 1.6 : 0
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
    if (!WEATHERS[this.curWx]?.thunder) return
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

  /* ================= lamp aiming ================= */
  aimLamp(px: number | null) {
    const W = innerWidth
    const deg = px == null ? 0 : Math.max(-16, Math.min(16, ((px - W / 2) / (W / 2)) * 22))
    this.stage.style.setProperty('--cone-rot', deg + 'deg')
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
      const dx = p._x - o._x
      const rot = Math.max(-10, Math.min(10, dx / 60))
      const hg = el.querySelector('.head-g') as HTMLElement
      hg.style.transform = `rotate(${rot}deg)`
      setTimeout(() => (hg.style.transform = ''), dur * 0.8)
    })
    const b = document.createElement('div')
    b.className = 'bubble'
    const W = this.RW()
    const onRight = p._x > W * 0.6
    if (onRight) b.classList.add('right')
    b.textContent = text
    this.fx.appendChild(b)
    const bw = Math.min(200, text.length * 8 + 40)
    let bx = onRight ? p._x - bw + 14 : p._x - 14
    bx = Math.max(8, Math.min(W - bw - 8, bx))
    const by = p._y - 140 * p._sc - 46
    b.style.left = bx + 'px'
    b.style.top = Math.max(54, by) + 'px'
    pop()
    setTimeout(() => {
      b.classList.add('fade')
      setTimeout(() => b.remove(), 400)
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
    const hg = el.querySelector('.head-g') as HTMLElement
    hg.style.transform = `rotate(${clampN((x - p._x) / 70, -10, 10)}deg)`
    setTimeout(() => {
      if (hg) hg.style.transform = ''
    }, dur)
  }
  private lookAway(p: P, fromX: number, dur = 1400) {
    const el = this.seatEl(p)
    if (!el || el.classList.contains('ghost')) return
    const hg = el.querySelector('.head-g') as HTMLElement
    hg.style.transform = `rotate(${clampN(-(fromX - p._x) / 60, -11, 11)}deg) translateY(1px)`
    setTimeout(() => {
      if (hg) hg.style.transform = ''
    }, dur)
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
  private clockX() {
    return this.RW() * 0.42
  }
  private boardX() {
    return this.RW() * 0.72
  }

  /* ================= table props ================= */
  private propsEl() {
    return this.q('#props')
  }
  private tablePoint(p: P, k = 0.22) {
    const tb = this.q('#table').getBoundingClientRect()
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
      const pt = this.tablePoint(p, 0.13)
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
    const pt = this.tablePoint(p, 0.42)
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
    if (this.aimMode) return
    if (this.phase !== 'discussion' && this.phase !== 'describing' && this.phase !== 'voting') return
    knockS()
    this.lively()
    const tb = this.q('#table').getBoundingClientRect()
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

  /* ================= throwables ================= */
  setAim(item: string | null) {
    this.aimMode = item
    this.stage.classList.toggle('aiming', !!item)
  }
  throwItem(fromId: string, toId: string, item = 'tomato') {
    const from = this.byId(fromId),
      to = this.byId(toId)
    if (!from || !to) return
    const def = THROWABLES[item] || THROWABLES.tomato
    this.lively()
    swish()
    const el = document.createElement('div')
    el.className = 'tomato'
    el.innerHTML = def.svg
    this.fx.appendChild(el)
    const x0 = from._x,
      y0 = from._y - 100 * (from._sc || 1)
    const x1 = to._x,
      y1 = to._y - 90 * to._sc
    const mx = (x0 + x1) / 2,
      my = Math.min(y0, y1) - this.RH() * 0.22
    const spin = item === 'rock' ? 540 : 380
    el.animate(
      [
        { transform: `translate(${x0}px,${y0}px) scale(.8) rotate(0deg)`, offset: 0 },
        { transform: `translate(${mx}px,${my}px) scale(1.15) rotate(${spin * 0.53}deg)`, offset: 0.5 },
        { transform: `translate(${x1}px,${y1}px) scale(1) rotate(${spin}deg)`, offset: 1 },
      ],
      { duration: 750, easing: 'cubic-bezier(.4,.2,.6,1)', fill: 'forwards' },
    )
    setTimeout(() => {
      if (!el.isConnected) return
      el.remove()
      def.sound()
      const seat = this.seatEl(to)
      if (seat) {
        seat.classList.add('hit')
        setTimeout(() => seat.classList.remove('hit'), 600)
      }
      this.impactAt(to, x1, y1, def)
      this.floatReaction(to.id, def.emote)
      /* neighbours flinch, then it's funny */
      this.aliveOthers()
        .filter((o) => o !== to)
        .sort((a, b) => Math.abs(a._x - to._x) - Math.abs(b._x - to._x))
        .slice(0, 2)
        .forEach((o, i) => setTimeout(() => this.lookAt(o, to._x, 900), 120 + i * 130))
    }, 760)
  }
  private impactAt(to: P, x1: number, y1: number, def: (typeof THROWABLES)[string]) {
    const tb = this.q('#table').getBoundingClientRect()
    const sc = this.q('#splats')
    const put = (node: HTMLElement, w: number) => {
      node.style.left = Math.max(tb.width * 0.12, Math.min(tb.width * 0.84, x1 - tb.left - w / 2 + (Math.random() * 26 - 13))) + 'px'
      node.style.top = Math.max(tb.height * 0.2, Math.min(tb.height * 0.62, y1 - tb.top + 40)) + Math.random() * 18 + 'px'
      sc.appendChild(node)
      while (sc.children.length > 10) sc.firstChild!.remove()
    }
    if (def.impact === 'splat') {
      const sp = document.createElement('div')
      sp.className = 'splat'
      sp.innerHTML = `<svg viewBox="0 0 46 34"><path d="M23 6 C32 4 40 10 38 18 C44 20 40 28 33 26 C30 32 16 32 13 26 C5 28 2 20 8 17 C5 10 14 3 23 6 Z" fill="#D8383F" opacity=".85"/><circle cx="12" cy="10" r="2.4" fill="#D8383F" opacity=".7"/><circle cx="38" cy="8" r="2" fill="#D8383F" opacity=".6"/></svg>`
      put(sp, 46)
    } else if (def.impact === 'crack') {
      const sp = document.createElement('div')
      sp.className = 'eggshell'
      sp.innerHTML = `<svg viewBox="0 0 42 30"><ellipse cx="21" cy="18" rx="15" ry="9" fill="#F6E08A" opacity=".8"/><circle cx="21" cy="17" r="5.5" fill="#F2B23C"/>
   <path d="M6 12 L11 6 L15 11 L19 5" stroke="#FBF6EA" stroke-width="3" fill="none" stroke-linejoin="round"/>
   <path d="M27 6 L31 11 L36 7" stroke="#FBF6EA" stroke-width="3" fill="none" stroke-linejoin="round"/></svg>`
      put(sp, 42)
      /* yolk drip down the victim */
      const seat = this.seatEl(to)
      if (seat) {
        const y = document.createElement('div')
        y.className = 'yolk'
        y.innerHTML = `<svg viewBox="0 0 20 30"><path d="M10 0 c5 8 8 12 8 17 a8 8 0 0 1-16 0 c0-5 3-9 8-17z" fill="#F2C24C" opacity=".9"/></svg>`
        seat.appendChild(y)
        setTimeout(() => y.remove(), 2600)
      }
    } else {
      const seat = this.seatEl(to)
      if (seat) {
        const st = document.createElement('div')
        st.className = 'bonkstar'
        st.textContent = '✦ ✦'
        st.style.left = to._x - 14 + 'px'
        st.style.top = to._y - 150 * to._sc + 'px'
        this.fx.appendChild(st)
        setTimeout(() => st.remove(), 1150)
        seat.classList.add('headdown')
        setTimeout(() => seat.classList.remove('headdown'), 700)
      }
    }
  }

  /* ================= scoreboard ================= */
  renderScoreboard() {
    const host = this.stage.querySelector('#sbrows') as HTMLElement | null
    if (!host) return
    const ranked = [...this.players].sort((a, b) => (b.score || 0) - (a.score || 0))
    const top = ranked[0]?.score
    let show: (P | 'gap')[] = ranked
    if (!this.sbOpen) {
      const phone = document.documentElement.dataset.vw === 'phone'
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
    const want = force !== undefined ? force : !this.sbOpen
    if (want === this.sbOpen) return
    this.sbOpen = want
    this.stage.classList.toggle('sb-open', this.sbOpen)
    this.renderScoreboard()
    this.opts.onScoreboardToggle?.(this.sbOpen)
    if (!this.sbOpen) {
      sb.style.transform = ''
      return
    }
    /* slide it off the wall to the middle of the room and scale it up */
    const r = sb.getBoundingClientRect(),
      room = this.room.getBoundingClientRect()
    const phone = document.documentElement.dataset.vw === 'phone'
    const kW = Math.min(room.width * (phone ? 0.74 : 0.34), 340) / r.width
    const kH = (room.height * 0.78) / r.height /* never taller than the room */
    const k = Math.min(4.2, kW, kH)
    const dx = room.left + room.width / 2 - (r.left + r.width / 2)
    const dy = room.top + room.height * 0.46 - (r.top + r.height / 2)
    sb.style.transform = `translate(${dx}px,${dy}px) scale(${k}) rotate(0deg)`
    pop()
  }

  /* ================= table announcements ================= */
  tableNote(text: string, { kick = '', ms = 2600, kind = '', big = false } = {}) {
    const n = this.q('#tablenote')
    clearTimeout(this.noteT)
    n.className = ''
    if (kind) n.classList.add(kind)
    if (big) n.classList.add('big')
    const kickEl = n.querySelector('.tnkick') as HTMLElement
    kickEl.textContent = kick
    kickEl.style.display = kick ? '' : 'none'
    ;(n.querySelector('.tnbody') as HTMLElement).textContent = text
    void n.offsetWidth
    n.classList.add('on', 'pop')
    if (ms > 0) this.noteT = window.setTimeout(() => n.classList.remove('on'), ms)
  }
  clearNote() {
    clearTimeout(this.noteT)
    this.q('#tablenote').classList.remove('on')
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
      if (!document.hidden && !RM()) {
        const alive = this.aliveOthers()
        if (alive.length && Date.now() >= this.talkingUntil) {
          const o = alive[Math.floor(Math.random() * alive.length)]
          const act = this.pickAction(persOf(o.id).w)
          if (act === 'glance') {
            const tgt = alive[Math.floor(Math.random() * alive.length)]
            if (tgt !== o) this.lookAt(o, tgt._x, 1400)
          } else if (act === 'board') this.lookAt(o, this.boardX(), 1700)
          else if (act === 'clock') this.lookAt(o, this.clockX(), 1500)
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
      this.lookAt(a, this.clockX(), 1600)
      ticktock()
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
    const pt = this.tablePoint(target, 0.28)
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
        const pt = this.tablePoint(p, 0.1)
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
      const tb = this.q('#table').getBoundingClientRect()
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
            const pt = this.tablePoint(target, 0.34)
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
    this.flashHint(this.t('tally_note'), 1800)
    const playerVotes = result.votes.filter((v) => v.target !== 'skip' || true)
    this.revealBallots(playerVotes, () => this.runTally(result, labels))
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
    this.aimLamp(white._x)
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
  setPhase(p: string) {
    this.phaseSeq++
    this.clearDemo()
    this.phase = p
    /* blackout/spotlight are owned by the Mr. White beat — never let them leak forward */
    this.stage.className = 'p-' + p
    this.setAim(null)
    if (this.sbOpen) this.toggleScoreboard(false)
    this.stage.querySelectorAll('.seat').forEach((el) => ((el as HTMLElement).style.opacity = ''))
    if (p === 'lobby') this.enterLobby()
    else if (p === 'reveal') this.enterReveal()
    else if (p === 'discussion' || p === 'describing') this.enterDiscussion(p)
    else if (p === 'voting') this.enterVoting()
    else if (p === 'gameover') this.aimLamp(null)
  }
  private enterLobby() {
    this.aimLamp(null)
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
    this.aimLamp(this.RW() / 2)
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
    this.aimLamp(null)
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

/* The mockup's placeholder-synth soundtrack, ported verbatim: every game beat is a
   tiny oscillator/noise phrase. Armed on first tap; the HUD sound button mutes. */

/* storage can be missing (SSR, tests) or throw outright (locked-down private mode) */
const store = (fn: (s: Storage) => void) => {
  try {
    if (typeof localStorage !== 'undefined') fn(localStorage)
  } catch {
    /* no persistence available; the session default still applies */
  }
}
let audioOn = true
store((s) => (audioOn = s.getItem('uc-sound') !== 'off'))
let actx: AudioContext | null = null

function ac() {
  actx = actx || new (window.AudioContext || (window as any).webkitAudioContext)()
  if (actx.state === 'suspended') void actx.resume()
  return actx
}

export const isSoundOn = () => audioOn
export function toggleSound() {
  audioOn = !audioOn
  store((s) => s.setItem('uc-sound', audioOn ? 'on' : 'off'))
  if (audioOn) pop()
  else setAmbience(null)
  return audioOn
}
export function primeAudio() {
  if (audioOn) ac()
}

export function beep(f = 600, d = 0.06, type: OscillatorType = 'sine', g = 0.05) {
  if (!audioOn) return
  const c = ac(),
    o = c.createOscillator(),
    ga = c.createGain()
  o.type = type
  o.frequency.value = f
  ga.gain.value = g
  o.connect(ga)
  ga.connect(c.destination)
  o.start()
  ga.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + d)
  o.stop(c.currentTime + d)
}

export function noiseB(d = 0.08, f = 600, q = 1, g = 0.1) {
  if (!audioOn) return
  const c = ac()
  const n = c.createBufferSource()
  const buf = c.createBuffer(1, Math.max(1, (c.sampleRate * d) | 0), c.sampleRate)
  const ch = buf.getChannelData(0)
  for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1
  n.buffer = buf
  const bp = c.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.value = f
  bp.Q.value = q
  const ga = c.createGain()
  ga.gain.value = g
  n.connect(bp)
  bp.connect(ga)
  ga.connect(c.destination)
  n.start()
  ga.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + d)
}

export const thud = () => {
  beep(90, 0.18, 'triangle', 0.2)
  beep(55, 0.25, 'sine', 0.15)
  noiseB(0.09, 240, 1, 0.18)
} /* stamp / tomato hit */
export const tick = () => beep(880, 0.04, 'square', 0.03) /* tally / typing / timer */
export const bird = () => {
  beep(1800, 0.07, 'sine', 0.04)
  setTimeout(() => beep(2100, 0.06, 'sine', 0.03), 90)
} /* ambient life: gulls / birds crossing */
export const fire = () => noiseB(0.4, 300, 0.4, 0.07) /* campfire crackle */
export const pop = () => beep(520, 0.07, 'sine', 0.06) /* speak / reaction */
export const chime = () => {
  beep(660, 0.3, 'sine', 0.06)
  setTimeout(() => beep(990, 0.4, 'sine', 0.05), 120)
} /* reveal / win */
export const knockS = () => {
  noiseB(0.06, 180, 1.2, 0.28)
  beep(120, 0.08, 'sine', 0.12)
} /* knock on table */
export const swish = () => noiseB(0.14, 1400, 0.8, 0.05) /* paper slide / throw */
export const clack = () => {
  noiseB(0.035, 2400, 2, 0.11)
  beep(1500, 0.03, 'square', 0.03)
} /* vote token */
export const slurp = () => {
  if (!audioOn) return
  const c = ac(),
    o = c.createOscillator(),
    g = c.createGain()
  o.type = 'sine'
  o.frequency.setValueAtTime(280, c.currentTime)
  o.frequency.exponentialRampToValueAtTime(900, c.currentTime + 0.16)
  g.gain.value = 0.05
  o.connect(g)
  g.connect(c.destination)
  o.start()
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.2)
  o.stop(c.currentTime + 0.2)
} /* coffee sip */
export const sting = () => {
  beep(392, 0.6, 'sawtooth', 0.05)
  beep(370, 0.6, 'sawtooth', 0.05)
} /* Mr. White reveal */
export const womp = () => {
  if (!audioOn) return
  const c = ac()
  ;[
    [311, 0],
    [277, 0.25],
    [233, 0.5],
  ].forEach(([f, t]) => {
    const o = c.createOscillator(),
      g = c.createGain()
    o.type = 'sawtooth'
    o.frequency.value = f
    o.connect(g)
    g.connect(c.destination)
    g.gain.setValueAtTime(0.05, c.currentTime + t)
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + t + 0.24)
    o.start(c.currentTime + t)
    o.stop(c.currentTime + t + 0.25)
  })
} /* wrong guess */
export const ticktock = () => {
  tick()
  setTimeout(() => beep(700, 0.04, 'square', 0.025), 450)
} /* awkward clock */
export const heartbeat = () => {
  beep(60, 0.1, 'sine', 0.15)
  setTimeout(() => beep(55, 0.12, 'sine', 0.11), 180)
} /* white countdown */

/* compat names still used by the realtime layer */
export const whoosh = swish

/* the five throwables each land differently */
export const splat = () => {
  noiseB(0.14, 420, 0.7, 0.2)
  beep(150, 0.12, 'sine', 0.09)
}
export const crack = () => {
  noiseB(0.05, 2600, 3, 0.15)
  setTimeout(() => noiseB(0.1, 900, 1, 0.09), 35)
}
export const slosh = () => {
  noiseB(0.2, 520, 0.6, 0.15)
  beep(220, 0.22, 'sine', 0.06)
}
export const squish = () => {
  noiseB(0.22, 300, 0.5, 0.18)
  beep(180, 0.26, 'sine', 0.08)
}
/* reactions */
export const laughS = () => [0, 90, 180, 260].forEach((t, i) => setTimeout(() => beep(340 + i * 40, 0.07, 'triangle', 0.05), t))
export const gasp = () => {
  noiseB(0.18, 900, 0.6, 0.06)
  beep(520, 0.16, 'sine', 0.04)
}
export const water = () => {
  noiseB(0.24, 700, 0.5, 0.12)
  beep(420, 0.2, 'sine', 0.05)
}

/* ---- weather ambience loop (filtered noise) ---- */
let ambSrc: AudioBufferSourceNode | null = null
let curAmb: string | null = null

export function setAmbience(kind: string | null) {
  if (kind === curAmb && ambSrc) return
  curAmb = kind
  if (ambSrc) {
    try {
      ambSrc.stop()
    } catch {
      /* already stopped */
    }
    ambSrc = null
  }
  if (!kind || !audioOn) return
  const c = ac()
  const len = c.sampleRate * 2
  const buf = c.createBuffer(1, len, c.sampleRate)
  const ch = buf.getChannelData(0)
  for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1
  const s = c.createBufferSource()
  s.buffer = buf
  s.loop = true
  const f = c.createBiquadFilter()
  if (kind === 'rain') {
    f.type = 'highpass'
    f.frequency.value = 1100
  } else if (kind === 'storm') {
    f.type = 'bandpass'
    f.frequency.value = 700
    f.Q.value = 0.5
  } else {
    f.type = 'lowpass'
    f.frequency.value = 420
  }
  const g = c.createGain()
  g.gain.value = kind === 'storm' ? 0.035 : kind === 'rain' ? 0.025 : 0.018
  s.connect(f)
  f.connect(g)
  g.connect(c.destination)
  s.start()
  ambSrc = s
}

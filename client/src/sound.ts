let ctx: AudioContext | null = null
const KEY = 'undercover-muted-sfx'

export const isSfxMuted = () => localStorage.getItem(KEY) === '1'
export const toggleSfx = () => localStorage.setItem(KEY, isSfxMuted() ? '0' : '1')

type Blip = {
  freq: number
  to?: number
  dur: number
  gain?: number
  type?: OscillatorType
}

function blip({ freq, to, dur, gain = 0.08, type = 'sine' }: Blip): void {
  if (isSfxMuted()) return
  ctx ??= new AudioContext()
  const osc = ctx.createOscillator()
  const g = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, ctx.currentTime)
  if (to) osc.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + dur)
  g.gain.setValueAtTime(gain, ctx.currentTime)
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur)
  osc.connect(g).connect(ctx.destination)
  osc.start()
  osc.stop(ctx.currentTime + dur)
}

export const tick = () => blip({ freq: 880, dur: 0.12 })
export const whoosh = () => blip({ freq: 700, to: 200, dur: 0.25, gain: 0.05, type: 'sawtooth' })
export const splat = () => blip({ freq: 180, to: 60, dur: 0.18, gain: 0.12, type: 'square' })
export const thud = () => blip({ freq: 120, to: 50, dur: 0.22, gain: 0.14, type: 'triangle' })
export const pop = () => blip({ freq: 520, to: 900, dur: 0.07, gain: 0.05 })
export const chime = () => blip({ freq: 660, to: 990, dur: 0.18, gain: 0.07 })
export const drum = () => blip({ freq: 160, to: 70, dur: 0.3, gain: 0.16, type: 'triangle' })

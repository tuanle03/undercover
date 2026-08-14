let ctx: AudioContext | null = null
const KEY = 'undercover-muted'

export const isMuted = () => localStorage.getItem(KEY) === '1'
export const toggleMute = () => localStorage.setItem(KEY, isMuted() ? '0' : '1')

export function tick(): void {
  if (isMuted()) return
  ctx ??= new AudioContext()
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.frequency.value = 880
  gain.gain.setValueAtTime(0.08, ctx.currentTime)
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.12)
  osc.connect(gain).connect(ctx.destination)
  osc.start()
  osc.stop(ctx.currentTime + 0.12)
}

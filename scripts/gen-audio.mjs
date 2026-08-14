// Generates the four royalty-free-by-construction audio files the client bundles.
// Run: node scripts/gen-audio.mjs
import { writeFileSync, mkdirSync } from 'node:fs'

const RATE = 22050
const OUT = new URL('../client/src/assets/', import.meta.url)

function wav(samples) {
  const data = Buffer.alloc(samples.length * 2)
  samples.forEach((s, i) => data.writeInt16LE(Math.max(-1, Math.min(1, s)) * 32767, i * 2))
  const head = Buffer.alloc(44)
  head.write('RIFF', 0)
  head.writeUInt32LE(36 + data.length, 4)
  head.write('WAVEfmt ', 8)
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(1, 22)
  head.writeUInt32LE(RATE, 24)
  head.writeUInt32LE(RATE * 2, 28)
  head.writeUInt16LE(2, 32)
  head.writeUInt16LE(16, 34)
  head.write('data', 36)
  head.writeUInt32LE(data.length, 40)
  return Buffer.concat([head, data])
}

const note = (semitone) => 440 * Math.pow(2, semitone / 12)

function render(seconds, fn) {
  const out = new Float32Array(Math.floor(seconds * RATE))
  for (let i = 0; i < out.length; i++) out[i] = fn(i / RATE)
  return out
}

// soft pad + arpeggio over Am - F - C - G, 8s loop
const LOFI_CHORDS = [
  [-12, -5, 0], // Am
  [-16, -9, -4], // F
  [-9, -5, 0], // C
  [-14, -7, -2], // G
]
const lofi = render(8, (t) => {
  const chord = LOFI_CHORDS[Math.floor(t / 2) % 4]
  const pad = chord.reduce((a, s) => a + Math.sin(2 * Math.PI * note(s) * t), 0) / chord.length
  const arpStep = Math.floor((t % 2) * 4)
  const arp = Math.sin(2 * Math.PI * note(chord[arpStep % chord.length] + 12) * t)
  const arpEnv = Math.exp(-6 * ((t * 4) % 1))
  return pad * 0.16 + arp * arpEnv * 0.08
})

// low pulse + heartbeat, 6s loop
const tense = render(6, (t) => {
  const drone = Math.sin(2 * Math.PI * note(-24) * t) * 0.18
  const beatPhase = (t % 1) < 0.12 ? Math.exp(-24 * (t % 1)) : 0
  const beat = Math.sin(2 * Math.PI * 70 * t) * beatPhase * 0.35
  const shimmer = Math.sin(2 * Math.PI * note(-5) * t) * 0.05 * (0.5 + 0.5 * Math.sin(2 * Math.PI * 0.4 * t))
  return drone + beat + shimmer
})

const sting = (steps) =>
  render(1.6, (t) => {
    const i = Math.min(steps.length - 1, Math.floor(t / 0.35))
    const env = Math.exp(-4 * (t % 0.35)) * (t > 1.4 ? Math.max(0, 1 - (t - 1.4) / 0.2) : 1)
    return Math.sin(2 * Math.PI * note(steps[i]) * t) * env * 0.3
  })

mkdirSync(OUT, { recursive: true })
writeFileSync(new URL('lofi.wav', OUT), wav(lofi))
writeFileSync(new URL('tense.wav', OUT), wav(tense))
writeFileSync(new URL('sting-win.wav', OUT), wav(sting([0, 4, 7, 12])))
writeFileSync(new URL('sting-lose.wav', OUT), wav(sting([0, -3, -7, -12])))
console.log('audio written to client/src/assets/')

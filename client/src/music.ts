import type { Phase } from '../../shared/types'
import lofiUrl from './assets/lofi.wav'
import tenseUrl from './assets/tense.wav'
import stingWinUrl from './assets/sting-win.wav'
import stingLoseUrl from './assets/sting-lose.wav'

const KEY = 'undercover-muted-music'
export const isMusicMuted = () => localStorage.getItem(KEY) === '1'

let loop: HTMLAudioElement | null = null
let loopSrc = ''
let primed = false
// single slot: only the latest pre-gesture phase matters — nothing is audible before priming anyway
let pending: (() => void) | null = null
let lastPhase: Phase | null = null
let lastYouWon: boolean | null = null

/** Browsers block autoplay until a user gesture; call this from the first click. */
export function primeAudio(): void {
  primed = true
  pending?.()
  pending = null
}

function playLoop(src: string) {
  if (loopSrc === src && loop) return
  stopLoop()
  loopSrc = src
  const a = new Audio(src)
  a.loop = true
  a.volume = 0.35
  loop = a
  void a.play().catch(() => {})
}

function stopLoop() {
  loop?.pause()
  loop = null
  loopSrc = ''
}

function playOnce(src: string) {
  const a = new Audio(src)
  a.volume = 0.5
  void a.play().catch(() => {})
}

export function toggleMusic(): void {
  localStorage.setItem(KEY, isMusicMuted() ? '0' : '1')
  if (isMusicMuted()) stopLoop()
  else if (lastPhase && lastPhase !== 'game_over') setMusicPhase(lastPhase, lastYouWon)
}

export function stopMusic(): void {
  lastPhase = null
  stopLoop()
}

export function setMusicPhase(phase: Phase, youWon: boolean | null): void {
  lastPhase = phase
  lastYouWon = youWon
  const run = () => {
    if (isMusicMuted()) return stopLoop()
    if (phase === 'reveal' || phase === 'describing' || phase === 'discussion') playLoop(lofiUrl)
    else if (phase === 'voting' || phase === 'mrwhite_guess') playLoop(tenseUrl)
    else if (phase === 'game_over') {
      stopLoop()
      if (youWon !== null) playOnce(youWon ? stingWinUrl : stingLoseUrl)
    } else stopLoop()
  }
  if (!primed) {
    pending = run
    return
  }
  run()
}

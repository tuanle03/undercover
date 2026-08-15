import { useEffect, useRef, useState } from 'react'
import { useGame } from '../game'
import { useT } from '../i18n'
import { useVoice } from '../voice-context'

/**
 * One control that answers all four questions at a glance: am I muted, am I
 * speaking, can anyone hear me, how do I talk?
 *
 * Hold the pill to talk; tap the lock to leave it open (hands-free). The mesh
 * only knows on/off, so push-to-talk is "enable on press, disable on release"
 * layered on top of the existing toggle — no changes to the WebRTC layer.
 */
export default function MicControl() {
  const { state } = useGame()
  const { micOn, toggleMic, speaking, supported } = useVoice()
  const { t } = useT()
  const [latched, setLatched] = useState(false)
  const held = useRef(false)

  const alive = state?.you.alive ?? false
  const phaseLocked = state?.phase === 'reveal' || state?.phase === 'describing'
  const blocked = !alive || phaseLocked
  const live = micOn && speaking.has(state?.you.id ?? '')

  // a blocked phase (or elimination) drops the latch so it can't silently re-open
  useEffect(() => {
    if (blocked && latched) setLatched(false)
  }, [blocked, latched])

  if (!supported) {
    return (
      <div className="mic-pill unavailable" aria-disabled="true" title={t('mic_unavailable_hint')}>
        <span className="mic-icon">{micGlyph(true)}</span>
        <span className="mic-label">{t('mic_unavailable')}</span>
      </div>
    )
  }

  const press = () => {
    if (blocked || latched) return
    held.current = true
    if (!micOn) toggleMic()
  }
  const release = () => {
    if (!held.current || latched) return
    held.current = false
    if (micOn) toggleMic()
  }
  const toggleLatch = () => {
    if (blocked) return
    const next = !latched
    setLatched(next)
    if (next && !micOn) toggleMic()
    if (!next && micOn) toggleMic()
  }

  const label = blocked
    ? t('mic_muted')
    : live
      ? t('mic_live')
      : latched
        ? t('mic_open')
        : t('mic_hold')

  return (
    <div
      className={`mic-pill ${live ? 'live' : ''} ${blocked ? 'muted' : ''} ${latched ? 'latched' : ''}`}
      role="button"
      tabIndex={0}
      aria-pressed={micOn}
      aria-label={label}
      title={!alive ? t('mic_dead_hint') : phaseLocked ? t('mic_wait_hint') : label}
      onPointerDown={press}
      onPointerUp={release}
      onPointerLeave={release}
      onPointerCancel={release}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault()
          press()
        }
      }}
      onKeyUp={(e) => {
        if (e.key === ' ' || e.key === 'Enter') release()
      }}
    >
      <span className="mic-icon">{micGlyph(blocked)}</span>
      <span className="mic-label">{label}</span>
      <span className="mic-meter" aria-hidden>
        {[0, 1, 2, 3, 4].map((i) => (
          <i key={i} className={live ? 'on' : ''} style={{ animationDelay: `${i * 70}ms` }} />
        ))}
      </span>
      <button
        className={`mic-lock ${latched ? 'on' : ''}`}
        disabled={blocked}
        title={t('mic_handsfree')}
        aria-label={t('mic_handsfree')}
        aria-pressed={latched}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation()
          toggleLatch()
        }}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <rect x="5" y="11" width="14" height="9" rx="2" />
          <path d={latched ? 'M9 11V8a3 3 0 0 1 6 0v3' : 'M9 11V8a3 3 0 0 1 5.6-1.5'} />
        </svg>
      </button>
    </div>
  )
}

function micGlyph(slashed: boolean) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
      {slashed && <path d="M4 4l16 16" />}
    </svg>
  )
}

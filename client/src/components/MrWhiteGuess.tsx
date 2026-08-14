import { useState } from 'react'
import { useGame } from '../game'
import { useCountdown } from '../hooks'
import { useT } from '../i18n'
import { AgentFace } from '../scene/AgentSvg'

/**
 * The Mr. White moment — a signature beat, not a modal. The guesser gets a
 * violet one-chance panel with a shrinking ring; everyone else watches a
 * searchlight sweep while Mr. White types.
 */
export default function MrWhiteGuess() {
  const { state, send } = useGame()
  const { t } = useT()
  const [word, setWord] = useState('')
  const left = useCountdown(state?.phaseEndsAt)
  if (!state) return null
  const total = state.settings.guessSecs
  const frac = Math.max(0, Math.min(1, left / total))
  const isGuesser = state.you.role === 'mrwhite' && state.lastResult?.eliminatedId === state.you.id
  const mrWhite = state.players.find((p) => p.id === state.lastResult?.eliminatedId)

  const ring = (
    <div className={`mrw-ring ${left <= 5 ? 'crit' : ''}`}>
      <svg width="52" height="52" viewBox="0 0 52 52">
        <circle cx="26" cy="26" r="21" stroke="var(--line)" strokeWidth="5" fill="none" />
        <circle
          cx="26" cy="26" r="21"
          stroke={left <= 5 ? 'var(--signal)' : 'var(--wild)'}
          strokeWidth="5" fill="none" strokeLinecap="round"
          strokeDasharray={2 * Math.PI * 21}
          strokeDashoffset={2 * Math.PI * 21 * (1 - frac)}
        />
      </svg>
      <span className="mrw-ring-n">{left}</span>
    </div>
  )

  if (!isGuesser) {
    return (
      <div className="mrw-stage">
        <div className="searchlight" />
        {mrWhite && <AgentFace idx={mrWhite.avatarIdx} size={56} />}
        <h2 className="mrw-title">{t('mrw_watch_title')}</h2>
        <p className="muted">{t('mrw_watch_sub')}</p>
        {ring}
        <div className="mrw-dots"><i /><i /><i /></div>
      </div>
    )
  }
  return (
    <div className="mrw-stage">
      <div className="searchlight" />
      <h2 className="mrw-title">{t('mrw_last_chance')}</h2>
      <p className="muted">{t('mrw_guess_sub')}</p>
      {ring}
      <input
        className="mrw-input"
        autoFocus
        value={word}
        maxLength={50}
        onChange={(e) => setWord(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && word.trim() && void send('mrwhite:guess', { word })}
      />
      <button
        className="btn mrw-btn"
        disabled={!word.trim()}
        onClick={() => void send('mrwhite:guess', { word })}
      >
        {t('mrw_guess_btn')}
      </button>
    </div>
  )
}

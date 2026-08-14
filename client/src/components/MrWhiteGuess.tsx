import { useState } from 'react'
import { useGame } from '../game'
import { useT } from '../i18n'

export default function MrWhiteGuess() {
  const { state, send } = useGame()
  const { t } = useT()
  const [word, setWord] = useState('')
  if (!state) return null
  const isGuesser = state.you.role === 'mrwhite' && state.lastResult?.eliminatedId === state.you.id

  if (!isGuesser) {
    return (
      <div style={{ margin: 'auto', textAlign: 'center' }}>
        <p style={{ fontSize: 48 }}>👀</p>
        <h2>{t('mrw_watch_title')}</h2>
        <p className="muted">{t('mrw_watch_sub')}</p>
      </div>
    )
  }
  return (
    <div className="card" style={{ margin: 'auto 0', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <h2 style={{ textAlign: 'center' }}>{t('mrw_last_chance')}</h2>
      <p className="muted" style={{ textAlign: 'center' }}>{t('mrw_guess_sub')}</p>
      <input autoFocus value={word} maxLength={50} onChange={(e) => setWord(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && word.trim() && void send('mrwhite:guess', { word })} />
      <button className="btn btn-primary" disabled={!word.trim()}
        onClick={() => void send('mrwhite:guess', { word })}>
        {t('mrw_guess_btn')}
      </button>
    </div>
  )
}

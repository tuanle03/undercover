import { useState } from 'react'
import { useGame } from '../game'
import { useT } from '../i18n'

export default function WordCard() {
  const { state } = useGame()
  const { t } = useT()
  const [shown, setShown] = useState(false)
  if (!state) return null
  const { you } = state
  const isMrWhite = you.role === 'mrwhite'
  const dead = !you.alive
  const label = dead ? t('eliminated_card') : isMrWhite ? t('mrwhite_card') : you.word ?? '…'
  const bg = dead ? 'var(--panel-2)' : isMrWhite ? 'var(--mrwhite)' : 'var(--panel-2)'
  return (
    <button
      className="card wordcard"
      style={{ background: shown || dead ? bg : 'var(--panel)' }}
      onPointerDown={() => setShown(true)}
      onPointerUp={() => setShown(false)}
      onPointerLeave={() => setShown(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {shown || dead ? <strong>{label}</strong> : <span className="muted">{t('hold_to_peek')}</span>}
    </button>
  )
}

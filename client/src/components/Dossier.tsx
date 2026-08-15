import { useEffect, useRef, useState } from 'react'
import { useGame } from '../game'
import { useT } from '../i18n'
import { chime, tick } from '../sound'

const HOLD_MS = 1050

/**
 * The word reveal, as the approved mockup stages it: a mission folder slides onto
 * the table, the word sits redacted behind blur, and you hold the fingerprint to
 * develop it. Releasing hides it again — it is for your eyes only.
 */
export default function Dossier() {
  const { state, send } = useGame()
  const { t } = useT()
  const [revealed, setRevealed] = useState(false)
  const [holding, setHolding] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  if (!state) return null
  const you = state.you
  const isMrWhite = you.role === 'mrwhite'
  const rerolls = state.rerollsLeft ?? 0
  const word = isMrWhite ? t('mrwhite_card') : (you.word ?? '…')

  const start = () => {
    if (revealed) return
    setHolding(true)
    tick()
    timer.current = window.setTimeout(() => {
      setRevealed(true)
      chime()
    }, HOLD_MS)
  }
  const stop = () => {
    window.clearTimeout(timer.current)
    setHolding(false)
    // the word stays yours: it goes back under the redaction as soon as you let go
    window.setTimeout(() => setRevealed(false), 350)
  }

  return (
    <div className="dossier">
      <div className="folder">
        <span className="stampclassified">{t('classified')}</span>
        <h3>{t('dossier_title')}</h3>
        <div className="docsheet">
          <div className="agentline">{t('agent_line')}</div>
          <div className={`wordzone ${revealed ? 'revealed' : ''}`}>
            <span className={`secretword ${isMrWhite ? 'wild' : ''}`}>{word}</span>
            <div className="redact">
              <i style={{ width: '34%' }} />
              <i style={{ width: '20%' }} />
              <i style={{ width: '26%' }} />
            </div>
          </div>
          <button
            className={`fpbtn ${holding ? 'holding' : ''}`}
            aria-label={t('hold_reveal')}
            onPointerDown={(e) => {
              e.preventDefault()
              start()
            }}
            onPointerUp={stop}
            onPointerLeave={stop}
            onPointerCancel={stop}
            onContextMenu={(e) => e.preventDefault()}
          >
            <svg className="fpring" viewBox="0 0 76 76">
              <circle cx="38" cy="38" r="34" />
            </svg>
            <svg className="fpicon" viewBox="0 0 24 24">
              <path d="M12 4a8 8 0 0 0-8 8c0 2.5.7 4.6 1.6 6.4M12 4a8 8 0 0 1 8 8c0 2.5-.6 4.8-1.5 6.6M12 8a4 4 0 0 0-4 4c0 2 .5 3.6 1.2 5M12 8a4 4 0 0 1 4 4c0 2-.4 3.8-1.1 5.3M12 12c0 2.2-.3 4.3-1 6.2" />
            </svg>
          </button>
          <div className="fplabel">{t('hold_reveal')}</div>
        </div>
        {you.isHost && rerolls > 0 && (
          <div className="rerollrow">
            <button className="rerollbtn" onClick={() => void send('game:rerollWord')}>
              ↺ {t('reroll_word')} ({t('rerolls_left', { n: rerolls })})
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

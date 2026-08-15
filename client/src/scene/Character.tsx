import { memo, useEffect, useState } from 'react'
import type { ChatMessage, Phase, PublicPlayer, ThrowItem } from '../../../shared/types'
import { THROW_EMOJI } from '../../../shared/types'
import { useT } from '../i18n'
import { Agent } from './AgentSvg'
import type { Seat } from './seats'

export const BUBBLE_TTL_MS = 4000
export const BUBBLE_MAX_CHARS = 60

type Props = {
  player: PublicPlayer
  seat: Seat
  isYou: boolean
  phase: Phase
  bubble?: ChatMessage
  isTyping: boolean
  hit?: ThrowItem
  selected: boolean
  speaking: boolean
  voiceTrouble: boolean
  describing: boolean
  description?: string
  /** where everyone at the table is currently looking, in scene-% x */
  lookAtX?: number
  onPointerDown?: () => void
  onPointerUp?: () => void
  onPointerCancel?: () => void
  onPointerLeave?: () => void
  onClick?: () => void
}

function Character({
  player,
  seat,
  isYou,
  phase,
  bubble,
  isTyping,
  hit,
  selected,
  speaking,
  voiceTrouble,
  describing,
  description,
  lookAtX,
  onPointerDown,
  onPointerUp,
  onPointerCancel,
  onPointerLeave,
  onClick,
}: Props) {
  const { t } = useT()
  const shaking = hit === 'rock' || hit === 'brick'

  const [shownId, setShownId] = useState<string | null>(null)
  useEffect(() => {
    if (!bubble) return
    const age = Date.now() - bubble.ts
    if (age >= BUBBLE_TTL_MS) return // replayed history — not live speech
    setShownId(bubble.id)
    const timer = setTimeout(() => setShownId(null), BUBBLE_TTL_MS - age)
    return () => clearTimeout(timer)
  }, [bubble?.id])

  const bubbleText =
    bubble && shownId === bubble.id
      ? bubble.text.length > BUBBLE_MAX_CHARS
        ? `${bubble.text.slice(0, BUBBLE_MAX_CHARS)}…`
        : bubble.text
      : null

  // The rig is one SVG symbol, so we can't swivel just the head: the whole body
  // leans toward whoever has the floor instead. Small angle — it reads as attention.
  const turn =
    lookAtX === undefined ? 0 : Math.max(-5, Math.min(5, (lookAtX - seat.x) * 0.3))

  const cls = [
    'character',
    player.alive ? '' : 'dead',
    player.connected ? '' : 'away',
    shaking ? 'shake' : '',
    selected ? 'selected' : '',
    speaking ? 'speaking' : '',
    describing ? 'turnlit' : '',
    isYou ? 'you' : '',
    player.hasVoted ? 'hasvoted' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      className={cls}
      style={{
        left: `${seat.x}%`,
        top: `${seat.y}%`,
        width: `${110 * seat.scale}px`,
        transform: 'translate(-50%, -80%)',
        // Everyone sits above the felt (table is z-index 10) — depth reads from
        // scale, not occlusion, so no one's nameplate is ever swallowed by the rim.
        // Near chairs still layer over far ones.
        zIndex: 12 + Math.round((seat.scale - 0.72) * 20) + (isYou ? 6 : 0),
      }}
      data-player-id={player.id}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onPointerLeave={onPointerLeave}
      onClick={onClick}
    >
      <span className="char-ring" />
      <span className="char-target" />
      {bubbleText && <div className="bubble-over">{bubbleText}</div>}
      {!bubbleText && isTyping && <div className="bubble-over typing">💬…</div>}
      {!bubbleText && description !== undefined && (
        <div className={`desc-card ${description === '' ? 'skipped' : ''}`}>
          {description === '' ? '…' : description}
        </div>
      )}
      <div className="char-rig">
        <div className="char-lean" style={{ transform: `rotate(${turn}deg)` }}>
          <Agent idx={player.avatarIdx} width={Math.round(64 * seat.scale)} />
        </div>
      </div>
      {hit && <span className="splat">{shaking ? '💫' : THROW_EMOJI[hit]}</span>}
      <div className="char-name">
        {player.isHost ? '👑' : ''}
        {player.nickname}
        {isYou ? t('you_suffix') : ''}
      </div>
      <div className="char-badges">
        {!player.connected && player.alive && <span title={t('disconnected_badge')}>📡</span>}
        {voiceTrouble && <span title={t('voice_trouble_badge')}>🔇</span>}
      </div>
      {phase === 'voting' && (
        <div className="char-vote">
          {player.hasVoted ? (
            <>✓ {t('voted_badge')}</>
          ) : (
            <span className="dots">
              <i />
              <i />
              <i />
            </span>
          )}
        </div>
      )}
    </div>
  )
}

export default memo(Character)

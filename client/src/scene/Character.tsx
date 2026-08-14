import { memo, useEffect, useState } from 'react'
import type { ChatMessage, Phase, PublicPlayer, ThrowItem } from '../../../shared/types'
import { THROW_EMOJI } from '../../../shared/types'
import { AVATARS } from '../game'
import { useT } from '../i18n'
import { seatOf } from './seats'

export const BUBBLE_TTL_MS = 4000
export const BUBBLE_MAX_CHARS = 60

type Props = {
  player: PublicPlayer
  seatIndex: number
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
  onPointerDown?: () => void
  onPointerUp?: () => void
  onPointerCancel?: () => void
  onPointerLeave?: () => void
  onClick?: () => void
}

function Character({
  player,
  seatIndex,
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
  onPointerDown,
  onPointerUp,
  onPointerCancel,
  onPointerLeave,
  onClick,
}: Props) {
  const { t } = useT()
  const seat = seatOf(seatIndex)
  const shaking = hit === 'rock' || hit === 'brick'

  const [shownId, setShownId] = useState<string | null>(null)
  useEffect(() => {
    if (!bubble) return
    const age = Date.now() - bubble.ts
    if (age >= BUBBLE_TTL_MS) return // replayed history — not live speech
    setShownId(bubble.id)
    const t = setTimeout(() => setShownId(null), BUBBLE_TTL_MS - age)
    return () => clearTimeout(t)
  }, [bubble?.id])

  const bubbleText =
    bubble && shownId === bubble.id
      ? bubble.text.length > BUBBLE_MAX_CHARS
        ? `${bubble.text.slice(0, BUBBLE_MAX_CHARS)}…`
        : bubble.text
      : null

  return (
    <div
      className={`character ${player.alive ? '' : 'dead'} ${player.connected ? '' : 'away'} ${shaking ? 'shake' : ''} ${selected ? 'selected' : ''} ${speaking ? 'speaking' : ''} ${describing ? 'my-turn' : ''}`}
      style={{
        left: `${seat.x}%`,
        top: `${seat.y}%`,
        transform: `translate(-50%, -100%) scale(${seat.scale})`,
        zIndex: Math.round(seat.y),
        ['--bob-delay' as string]: `${seatIndex * 0.35}s`,
      }}
      data-player-id={player.id}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onPointerLeave={onPointerLeave}
      onClick={onClick}
    >
      {bubbleText && <div className="bubble-over">{bubbleText}</div>}
      {!bubbleText && isTyping && <div className="bubble-over typing">💬…</div>}
      {describing && <span className="turn-pen">✍️</span>}
      {description !== undefined && (
        <div className={`desc-card ${description === '' ? 'skipped' : ''}`}>
          {description === '' ? '…' : description}
        </div>
      )}
      <div className="char-head">{player.alive ? AVATARS[player.avatarIdx] : '👻'}</div>
      {hit && <span className="splat">{shaking ? '💫' : THROW_EMOJI[hit]}</span>}
      <div className="char-body" style={{ background: `hsl(${player.avatarIdx * 30} 55% 45%)` }} />
      <div className="char-name">
        {player.isHost ? '👑' : ''}
        {player.nickname}
        {isYou ? t('you_suffix') : ''}
      </div>
      <div className="char-badges">
        {!player.connected && player.alive && <span title={t('disconnected_badge')}>📡</span>}
        {phase === 'voting' && player.alive && player.hasVoted && <span title={t('voted_badge')}>✓</span>}
        {voiceTrouble && <span title={t('voice_trouble_badge')}>🔇</span>}
      </div>
    </div>
  )
}

export default memo(Character)

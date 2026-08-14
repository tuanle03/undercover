import { memo, useEffect, useState } from 'react'
import type { ChatMessage, Phase, PublicPlayer } from '../../../shared/types'
import { AVATARS } from '../game'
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
}

function Character({ player, seatIndex, isYou, phase, bubble, isTyping }: Props) {
  const seat = seatOf(seatIndex)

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
      className={`character ${player.alive ? '' : 'dead'} ${player.connected ? '' : 'away'}`}
      style={{
        left: `${seat.x}%`,
        top: `${seat.y}%`,
        transform: `translate(-50%, -100%) scale(${seat.scale})`,
        zIndex: Math.round(seat.y),
        animationDelay: `${seatIndex * 0.35}s`,
      }}
      data-player-id={player.id}
    >
      {bubbleText && <div className="bubble-over">{bubbleText}</div>}
      {!bubbleText && isTyping && <div className="bubble-over typing">💬…</div>}
      <div className="char-head">{player.alive ? AVATARS[player.avatarIdx] : '👻'}</div>
      <div className="char-body" style={{ background: `hsl(${player.avatarIdx * 30} 55% 45%)` }} />
      <div className="char-name">
        {player.isHost ? '👑' : ''}
        {player.nickname}
        {isYou ? ' (bạn)' : ''}
      </div>
      <div className="char-badges">
        {!player.connected && player.alive && <span title="mất kết nối">📡</span>}
        {phase === 'voting' && player.alive && player.hasVoted && <span title="đã vote">✓</span>}
      </div>
    </div>
  )
}

export default memo(Character)

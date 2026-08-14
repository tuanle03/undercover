import { memo } from 'react'
import type { Phase, PublicPlayer } from '../../../shared/types'
import { AVATARS } from '../game'
import { seatOf } from './seats'

type Props = {
  player: PublicPlayer
  seatIndex: number
  isYou: boolean
  phase: Phase
}

function Character({ player, seatIndex, isYou, phase }: Props) {
  const seat = seatOf(seatIndex)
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

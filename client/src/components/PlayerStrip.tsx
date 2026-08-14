import { AVATARS, useGame } from '../game'

export default function PlayerStrip() {
  const { state } = useGame()
  if (!state) return null
  return (
    <div className="strip">
      {state.players.map((p) => (
        <div key={p.id} className="strip-item" style={{ opacity: p.alive ? 1 : 0.35 }}>
          <div className="avatar" style={{ position: 'relative', filter: p.alive ? 'none' : 'grayscale(1)' }}>
            {AVATARS[p.avatarIdx]}
            {!p.alive && <span className="badge">❌</span>}
            {p.alive && !p.connected && <span className="badge">📡</span>}
            {p.alive && state.phase === 'voting' && p.hasVoted && <span className="badge">✓</span>}
          </div>
          <span className="strip-name">{p.isHost ? '👑' : ''}{p.nickname}</span>
        </div>
      ))}
    </div>
  )
}

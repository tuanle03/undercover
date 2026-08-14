import { useState } from 'react'
import { AVATARS, useGame } from '../game'

export default function VotePanel() {
  const { state, send } = useGame()
  const [selected, setSelected] = useState<string | null>(null)
  const [voted, setVoted] = useState<string | null>(null)
  if (!state) return null
  const { you, players } = state

  if (!you.alive) {
    return <p className="muted" style={{ textAlign: 'center', margin: 'auto' }}>Mọi người đang vote… 👻</p>
  }

  const targets = players.filter((p) => p.alive && p.id !== you.id)
  const cast = (target: string) =>
    void send('vote:cast', { target }).then(() => {
      setVoted(target)
      setSelected(null)
    }, () => {})

  return (
    <div className="vote-panel">
      <p style={{ textAlign: 'center', fontWeight: 700 }}>
        {voted ? 'Đã vote ✓ — đổi được tới khi hết giờ' : 'Ai là Undercover? 🤔'}
      </p>
      <div className="vote-grid">
        {targets.map((p) => (
          <button
            key={p.id}
            className={`vote-target ${selected === p.id ? 'selected' : ''} ${voted === p.id ? 'voted' : ''}`}
            onClick={() => setSelected(selected === p.id ? null : p.id)}
          >
            <span className="avatar" style={{ width: 56, height: 56, fontSize: 30 }}>{AVATARS[p.avatarIdx]}</span>
            <span style={{ fontSize: 13 }}>{p.nickname}</span>
            {p.hasVoted && <span className="muted" style={{ fontSize: 11 }}>✓ đã vote</span>}
          </button>
        ))}
      </div>
      {selected && (
        <button className="btn btn-primary" onClick={() => cast(selected)}>
          Vote {players.find((p) => p.id === selected)?.nickname} ✓
        </button>
      )}
      <button
        className={`btn ${voted === 'skip' ? 'voted' : ''}`}
        style={{ background: voted === 'skip' ? 'var(--panel-2)' : 'transparent', border: '2px solid var(--panel-2)' }}
        onClick={() => cast('skip')}
      >
        Bỏ qua vote (Skip)
      </button>
    </div>
  )
}

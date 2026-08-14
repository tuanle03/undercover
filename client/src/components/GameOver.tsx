import { useEffect } from 'react'
import confetti from 'canvas-confetti'
import { AVATARS, useGame } from '../game'

const WIN_BANNER = {
  civilian: { text: 'DÂN THƯỜNG THẮNG! 🎉', color: 'var(--good)' },
  undercover: { text: 'UNDERCOVER THẮNG! 🔪', color: 'var(--accent)' },
  mrwhite: { text: 'MR. WHITE THẮNG! 🎭', color: 'var(--mrwhite)' },
} as const
const ROLE_LABEL = { civilian: '🧑‍🌾 Dân thường', undercover: '🕵️ Undercover', mrwhite: '🎭 Mr. White' } as const

export default function GameOver() {
  const { state, send } = useGame()
  const winner = state?.winner

  useEffect(() => {
    if (winner) confetti({ particleCount: 120, spread: 80, origin: { y: 0.4 } })
  }, [winner])

  if (!state || !winner || !state.revealAll) return null
  const banner = WIN_BANNER[winner]
  const name = (id: string) => state.players.find((p) => p.id === id)
  return (
    <div className="gameover">
      <h1 style={{ color: banner.color, textAlign: 'center' }}>{banner.text}</h1>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {state.revealAll.map((r) => {
          const p = name(r.playerId)
          return (
            <div key={r.playerId} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="avatar" style={{ width: 36, height: 36, fontSize: 20 }}>
                {p ? AVATARS[p.avatarIdx] : '❔'}
              </span>
              <span style={{ flex: 1 }}>{p?.nickname ?? '?'}</span>
              <span>{ROLE_LABEL[r.role]}</span>
              <span className="muted">{r.word ?? '—'}</span>
            </div>
          )
        })}
      </div>
      {state.you.isHost ? (
        <button className="btn btn-primary" onClick={() => void send('game:playAgain')}>Chơi lại 🔄</button>
      ) : (
        <p className="muted" style={{ textAlign: 'center' }}>Chờ host bắt đầu ván mới…</p>
      )}
    </div>
  )
}

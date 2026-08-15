import { useEffect } from 'react'
import confetti from 'canvas-confetti'
import { useGame } from '../game'
import { useT } from '../i18n'
import { AgentFace } from '../scene/AgentSvg'

const WIN_COLOR = {
  civilian: 'var(--good)',
  undercover: 'var(--accent)',
  mrwhite: 'var(--mrwhite)',
} as const

export default function GameOver() {
  const { state, send, leave } = useGame()
  const { t } = useT()
  const winner = state?.winner

  useEffect(() => {
    if (winner) confetti({ particleCount: 120, spread: 80, origin: { y: 0.4 } })
  }, [winner])

  if (!state || !winner || !state.revealAll) return null
  const name = (id: string) => state.players.find((p) => p.id === id)
  return (
    <div className="gameover">
      <h1 style={{ color: WIN_COLOR[winner], textAlign: 'center' }}>{t(`win_${winner}`)}</h1>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {state.revealAll.map((r) => {
          const p = name(r.playerId)
          return (
            <div key={r.playerId} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="avatar" style={{ width: 36, height: 36 }}>
                {p ? <AgentFace idx={p.avatarIdx} size={32} /> : '❔'}
              </span>
              <span style={{ flex: 1 }}>{p?.nickname ?? '?'}</span>
              <span>{t(`role_${r.role}`)}</span>
              <span className="muted">{r.word ?? '—'}</span>
            </div>
          )
        })}
      </div>
      {state.you.isHost ? (
        <button className="btn btn-primary" onClick={() => void send('game:playAgain')}>{t('play_again')}</button>
      ) : (
        <p className="muted" style={{ textAlign: 'center' }}>{t('wait_host_replay')}</p>
      )}
      <button className="btn" style={{ background: 'transparent', color: 'var(--muted)' }} onClick={leave}>
        {t('leave_room')}
      </button>
    </div>
  )
}

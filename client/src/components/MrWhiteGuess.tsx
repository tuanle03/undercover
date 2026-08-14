import { useState } from 'react'
import { useGame } from '../game'

export default function MrWhiteGuess() {
  const { state, send } = useGame()
  const [word, setWord] = useState('')
  if (!state) return null
  const isGuesser = state.you.role === 'mrwhite' && state.lastResult?.eliminatedId === state.you.id

  if (!isGuesser) {
    return (
      <div style={{ margin: 'auto', textAlign: 'center' }}>
        <p style={{ fontSize: 48 }}>👀</p>
        <h2>Mr. White đang đoán từ…</h2>
        <p className="muted">Đoán đúng từ của Dân thường là Mr. White thắng luôn!</p>
      </div>
    )
  }
  return (
    <div className="card" style={{ margin: 'auto 0', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <h2 style={{ textAlign: 'center' }}>Cơ hội cuối! 🎭</h2>
      <p className="muted" style={{ textAlign: 'center' }}>Đoán từ khóa của Dân thường:</p>
      <input autoFocus value={word} maxLength={50} onChange={(e) => setWord(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && word.trim() && void send('mrwhite:guess', { word })} />
      <button className="btn btn-primary" disabled={!word.trim()}
        onClick={() => void send('mrwhite:guess', { word })}>
        Đoán! 🔮
      </button>
    </div>
  )
}

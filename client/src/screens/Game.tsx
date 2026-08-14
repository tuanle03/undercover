import { useEffect, useState } from 'react'
import type { Phase } from '../../../shared/types'
import { useGame } from '../game'
import { useCountdown, usePrevious } from '../hooks'
import { isMuted, tick, toggleMute } from '../sound'
import WordCard from '../components/WordCard'
import PlayerStrip from '../components/PlayerStrip'
import Countdown from '../components/Countdown'
import Chat from '../components/Chat'
import VotePanel from '../components/VotePanel'
import ResultModal from '../components/ResultModal'
import MrWhiteGuess from '../components/MrWhiteGuess'
import GameOver from '../components/GameOver'

export const PHASE_LABEL: Record<Phase, string> = {
  lobby: '',
  reveal: 'NHẬN TỪ 🃏',
  discussion: 'THẢO LUẬN 💬',
  voting: 'VOTE! 🗳️',
  result: 'KẾT QUẢ 📣',
  mrwhite_guess: 'MR. WHITE ĐOÁN TỪ 🎭',
  game_over: 'KẾT THÚC 🏁',
}

export default function Game() {
  const { state, send } = useGame()
  const prevPhase = usePrevious(state?.phase)
  const [toast, setToast] = useState<string | null>(null)
  const [muted, setMuted] = useState(isMuted())

  useEffect(() => {
    if (!state || !prevPhase || prevPhase === state.phase) return
    const label = PHASE_LABEL[state.phase]
    if (!label) return
    setToast(label)
    const t = setTimeout(() => setToast(null), 1200)
    return () => clearTimeout(t)
  }, [state?.phase]) // eslint-disable-line react-hooks/exhaustive-deps

  const left = useCountdown(state?.phaseEndsAt)
  useEffect(() => {
    if ((state?.phase === 'voting' || state?.phase === 'discussion') && left > 0 && left <= 5) tick()
  }, [left, state?.phase])

  if (!state) return null

  return (
    <div className="screen game">
      <header style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <WordCard />
          <Countdown />
          <button className="btn" style={{ padding: 8 }} onClick={() => { toggleMute(); setMuted(isMuted()) }}>
            {muted ? '🔇' : '🔊'}
          </button>
        </div>
        <PlayerStrip />
      </header>

      <main className="phase-area">
        {state.phase === 'reveal' && <Reveal />}
        {state.phase === 'discussion' && (
          <>
            <Chat />
            {state.you.isHost && (
              <button className="btn" style={{ marginTop: 8 }} onClick={() => void send('game:forceVoting')}>
                Vote ngay ⏩
              </button>
            )}
          </>
        )}
        {state.phase === 'voting' && <VotePanel />}
        {state.phase === 'result' && <ResultModal />}
        {state.phase === 'mrwhite_guess' && <MrWhiteGuess />}
        {state.phase === 'game_over' && <GameOver />}
      </main>

      {toast && <div className="phase-toast">{toast}</div>}
    </div>
  )
}

function Reveal() {
  const { state } = useGame()
  const you = state!.you
  const isMrWhite = you.role === 'mrwhite'
  return (
    <div className="reveal-card">
      <div className="card" style={{ textAlign: 'center', padding: 32, background: isMrWhite ? 'var(--mrwhite)' : 'var(--panel-2)' }}>
        <p className="muted" style={{ marginBottom: 8 }}>Từ của bạn</p>
        <h1>{isMrWhite ? 'Bạn là Mr. White 🤫' : you.word}</h1>
        {isMrWhite && <p style={{ marginTop: 8 }}>Không có từ — hãy giả vờ như có! 😏</p>}
      </div>
    </div>
  )
}

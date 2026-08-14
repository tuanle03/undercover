import { useEffect, useState } from 'react'
import type { Phase } from '../../../shared/types'
import { useGame } from '../game'
import { useCountdown, usePrevious } from '../hooks'
import { drum, isSfxMuted, tick, toggleSfx } from '../sound'
import { isMusicMuted, primeAudio, setMusicPhase, stopMusic, toggleMusic } from '../music'
import WordCard from '../components/WordCard'
import OfficeScene from '../scene/OfficeScene'
import Countdown from '../components/Countdown'
import DialogueBar from '../components/DialogueBar'
import ResultModal from '../components/ResultModal'
import MrWhiteGuess from '../components/MrWhiteGuess'
import GameOver from '../components/GameOver'
import { useVoice } from '../voice-context'

export const PHASE_LABEL: Record<Phase, string> = {
  lobby: '',
  reveal: 'NHẬN TỪ 🃏',
  describing: 'MÔ TẢ TỪ ✍️',
  discussion: 'THẢO LUẬN 💬',
  voting: 'VOTE! 🗳️',
  result: 'KẾT QUẢ 📣',
  mrwhite_guess: 'MR. WHITE ĐOÁN TỪ 🎭',
  game_over: 'KẾT THÚC 🏁',
}

export default function Game() {
  const { state } = useGame()
  const { micOn, toggleMic, supported } = useVoice()
  const prevPhase = usePrevious(state?.phase)
  const [toast, setToast] = useState<string | null>(null)
  const [sfxMuted, setSfxMuted] = useState(isSfxMuted())
  const [musicMuted, setMusicMuted] = useState(isMusicMuted())

  useEffect(() => stopMusic, [])

  useEffect(() => {
    if (!state || !prevPhase || prevPhase === state.phase) return
    const label = PHASE_LABEL[state.phase]
    if (!label) return
    setToast(label)
    const t = setTimeout(() => setToast(null), 1200)
    return () => clearTimeout(t)
  }, [state?.phase]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!state) return
    // At game_over every player's own role is visible, so this is always decidable there.
    const role = state.you.role
    const youWon =
      state.phase === 'game_over' && state.winner && role
        ? state.winner === 'civilian'
          ? role === 'civilian'
          : state.winner === 'mrwhite'
            ? role === 'mrwhite'
            : role !== 'civilian' // undercover win: the whole bad team celebrates
        : null
    setMusicPhase(state.phase, youWon)
    if (state.phase === 'result') drum()
  }, [state?.phase, state?.winner]) // eslint-disable-line react-hooks/exhaustive-deps

  const left = useCountdown(state?.phaseEndsAt)
  useEffect(() => {
    if (
      (state?.phase === 'voting' || state?.phase === 'discussion' || state?.phase === 'describing') &&
      left > 0 &&
      left <= 5
    )
      tick()
  }, [left, state?.phase])

  if (!state) return null

  return (
    <div className="screen game" onPointerDown={primeAudio}>
      <header style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <WordCard />
          <Countdown />
          {supported && (
            <button
              className={`btn mic-btn ${micOn ? 'on' : ''}`}
              style={{ padding: 8 }}
              disabled={!state.you.alive || state.phase === 'reveal' || state.phase === 'describing'}
              title={
                !state.you.alive
                  ? 'Bạn đã bị loại — chỉ nghe'
                  : state.phase === 'reveal' || state.phase === 'describing'
                    ? 'Chờ tới phần thảo luận'
                    : 'Bật/tắt mic'
              }
              onClick={toggleMic}
            >
              🎙️
            </button>
          )}
          <button className="btn" style={{ padding: 8 }} onClick={() => { primeAudio(); toggleMusic(); setMusicMuted(isMusicMuted()) }}>
            {musicMuted ? '🔇' : '🎵'}
          </button>
          <button className="btn" style={{ padding: 8 }} onClick={() => { toggleSfx(); setSfxMuted(isSfxMuted()) }}>
            {sfxMuted ? '🔕' : '🔔'}
          </button>
        </div>
      </header>

      <OfficeScene />

      <main className="phase-area">
        {state.phase === 'reveal' && <Reveal />}
        {state.phase === 'result' && <ResultModal />}
        {state.phase === 'mrwhite_guess' && <MrWhiteGuess />}
        {state.phase === 'game_over' && <GameOver />}
      </main>

      <DialogueBar />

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

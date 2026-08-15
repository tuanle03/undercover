import { useEffect, useState } from 'react'
import type { Phase, ThrowItem } from '../../../shared/types'
import { THROW_EMOJI, THROW_ITEMS } from '../../../shared/types'
import { useGame } from '../game'
import { useCountdown, usePrevious } from '../hooks'
import { drum, isSfxMuted, tick, toggleSfx } from '../sound'
import { isMusicMuted, primeAudio, setMusicPhase, stopMusic, toggleMusic } from '../music'
import WordCard from '../components/WordCard'
import OfficeScene from '../scene/OfficeScene'
import Countdown from '../components/Countdown'
import ConversationDock from '../components/ConversationDock'
import ResultModal from '../components/ResultModal'
import MrWhiteGuess from '../components/MrWhiteGuess'
import GameOver from '../components/GameOver'
import { useVoice } from '../voice-context'
import { useT } from '../i18n'

export const PHASE_LABEL_KEY: Record<Phase, string> = {
  lobby: '',
  reveal: 'phase_reveal',
  describing: 'phase_describing',
  discussion: 'phase_discussion',
  voting: 'phase_voting',
  result: 'phase_result',
  mrwhite_guess: 'phase_mrwhite',
  game_over: 'phase_gameover',
}

export default function Game() {
  const { state, leave, send } = useGame()
  const { micOn, toggleMic, supported } = useVoice()
  const { t } = useT()
  const prevPhase = usePrevious(state?.phase)
  const prevAlive = usePrevious(state?.you.alive)
  const [sfxMuted, setSfxMuted] = useState(isSfxMuted())
  const [musicMuted, setMusicMuted] = useState(isMusicMuted())
  const [aiming, setAiming] = useState<ThrowItem | null>(null)

  useEffect(() => stopMusic, [])

  useEffect(() => {
    if (!state || !prevPhase || prevPhase === state.phase) return
    setAiming(null)
  }, [state?.phase]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setAiming(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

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

  const [spectatorBeat, setSpectatorBeat] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)
  useEffect(() => {
    if (!confirmLeave) return
    const timer = setTimeout(() => setConfirmLeave(false), 3000)
    return () => clearTimeout(timer)
  }, [confirmLeave])
  useEffect(() => {
    if (prevAlive === true && state?.you.alive === false) {
      setSpectatorBeat(true)
      const timer = setTimeout(() => setSpectatorBeat(false), 2000)
      return () => clearTimeout(timer)
    }
  }, [state?.you.alive]) // eslint-disable-line react-hooks/exhaustive-deps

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

  const canThrow = state.you.alive && (state.phase === 'discussion' || state.phase === 'describing')
  const canCallVote = state.you.isHost && state.phase === 'discussion'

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
                  ? t('mic_dead_hint')
                  : state.phase === 'reveal' || state.phase === 'describing'
                    ? t('mic_wait_hint')
                    : t('mic_toggle_hint')
              }
              onClick={toggleMic}
            >
              🎙️
            </button>
          )}
          <button
            className="btn"
            style={{ padding: 8 }}
            onClick={() => {
              primeAudio()
              toggleMusic()
              setMusicMuted(isMusicMuted())
            }}
          >
            {musicMuted ? '🔇' : '🎵'}
          </button>
          <button
            className="btn"
            style={{ padding: 8 }}
            onClick={() => {
              toggleSfx()
              setSfxMuted(isSfxMuted())
            }}
          >
            {sfxMuted ? '🔕' : '🔔'}
          </button>
          <button
            className="btn"
            style={{ padding: 8, borderColor: confirmLeave ? 'var(--signal)' : undefined }}
            title={t('leave_room')}
            onClick={() => (confirmLeave ? leave() : setConfirmLeave(true))}
          >
            🚪
          </button>
        </div>
        {confirmLeave && <p className="muted" style={{ textAlign: 'right', fontSize: 12 }}>{t('leave_confirm')}</p>}
      </header>

      <div className="game-stage">
        <OfficeScene aiming={aiming} onAimed={() => setAiming(null)} />
        <ConversationDock />
      </div>

      {(canThrow || canCallVote) && (
        <div className="action-bar">
          {canThrow && (
            <div className="rack">
              {THROW_ITEMS.map((item) => (
                <button
                  key={item}
                  className={`rack-item ${aiming === item ? 'sel' : ''}`}
                  title={THROW_EMOJI[item]}
                  onClick={() => setAiming((a) => (a === item ? null : item))}
                >
                  {THROW_EMOJI[item]}
                </button>
              ))}
            </div>
          )}
          {canCallVote && (
            <button className="start-vote" onClick={() => void send('game:forceVoting')}>
              ✓ {t('start_vote')}
            </button>
          )}
        </div>
      )}

      <main className="phase-area">
        {state.phase === 'reveal' && <Reveal />}
        {state.phase === 'result' && <ResultModal />}
        {state.phase === 'mrwhite_guess' && <MrWhiteGuess />}
        {state.phase === 'game_over' && <GameOver />}
      </main>

      {spectatorBeat && <div className="phase-toast spectator-beat">{t('spectator_beat')}</div>}
    </div>
  )
}

function Reveal() {
  const { state, send } = useGame()
  const { t } = useT()
  const you = state!.you
  const isMrWhite = you.role === 'mrwhite'
  const rerolls = state!.rerollsLeft ?? 0
  return (
    <div className="reveal-card">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}>
        <div className="folder">
          <span className={`tape ${isMrWhite ? 'wild' : ''}`}>TOP SECRET</span>
          <div className="doc">
            <p className="doc-label">{t('your_word')}</p>
            <p className="doc-word">{isMrWhite ? t('mrwhite_card') : you.word}</p>
            {isMrWhite && <p className="doc-sub">{t('mrwhite_reveal_sub')}</p>}
          </div>
        </div>
        {you.isHost && rerolls > 0 && (
          <button
            className="btn"
            style={{ padding: '8px 14px', fontSize: 13 }}
            onClick={() => void send('game:rerollWord')}
          >
            {t('reroll_word')} ({t('rerolls_left', { n: rerolls })})
          </button>
        )}
      </div>
    </div>
  )
}

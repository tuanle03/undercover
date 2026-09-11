import { useEffect, useRef, useState } from 'react'
import { useGame } from '../game'
import { useT } from '../i18n'
import { useVoice } from '../voice-context'
import { MIN_PLAYERS, maxUndercoversFor } from '../../../shared/types'

/* the engine publishes the layout tier on <html>; React needs to see it too,
   because below the wide tier the composer belongs to the chat sheet */
export function useTier() {
  const [tier, setTier] = useState(() => document.documentElement.dataset.vw ?? 'wide')
  useEffect(() => {
    const html = document.documentElement
    const mo = new MutationObserver(() => setTier(html.dataset.vw ?? 'wide'))
    mo.observe(html, { attributes: true, attributeFilter: ['data-vw'] })
    setTier(html.dataset.vw ?? 'wide')
    return () => mo.disconnect()
  }, [])
  return tier
}

/* ================= composer (clue + chat) ================= */
export function Composer({ myTurn, autoFocus = false }: { myTurn: boolean; autoFocus?: boolean }) {
  const { state, send } = useGame()
  const { t } = useT()
  const [text, setText] = useState('')
  if (!state) return null
  const you = state.you
  const phase = state.phase
  /* the lobby is a waiting room: let people talk and type while they gather */
  const canChat = you.alive && (phase === 'discussion' || phase === 'lobby')
  const canSend = myTurn || canChat
  const placeholder = !you.alive
    ? t('chat_spectator')
    : myTurn
      ? t('clue_ph')
      : phase === 'describing'
        ? t('describe_waiting', { name: state.players.find((p) => p.id === state.turnOrder?.[state.turnIndex ?? 0])?.nickname ?? '…' })
        : canChat
          ? t('chat_ph')
          : t('chat_wait')

  const submit = () => {
    const v = text.trim()
    if (!v || !canSend) return
    void send(myTurn ? 'describe:submit' : 'chat:send', { text: v }).then(
      () => setText(''),
      () => {},
    )
  }

  return (
    <div className="composer">
      <input
        placeholder={placeholder}
        autoComplete="off"
        autoFocus={autoFocus}
        disabled={!canSend}
        maxLength={myTurn ? 120 : 300}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && submit()}
      />
      <button className="send" aria-label={t('send')} disabled={!canSend || !text.trim()} onClick={submit}>
        <svg viewBox="0 0 24 24"><path d="M3 11.5 21 3l-8.5 18-2.4-7.1L3 11.5z" /></svg>
      </button>
    </div>
  )
}

/* ================= mic: one HUD icon, three modes =================
   off → push-to-talk → open → off. The icon carries the whole state (slash /
   hold pip / lit), so there is no second control and no label to place. */
const MIC_MODES = ['off', 'ptt', 'open'] as const
type MicMode = (typeof MIC_MODES)[number]
/** a press this short was a tap on the icon, not a push-to-talk hold */
const TAP_MS = 260

export function MicButton() {
  const { state } = useGame()
  const { micOn, setMic, releaseMic, speaking, supported } = useVoice()
  const { t } = useT()
  const [mode, setMode] = useState<MicMode>('off')
  const downAt = useRef(0)
  const held = useRef(false)
  const keyHeld = useRef(false)

  const alive = state?.you.alive ?? false
  const phaseLocked = state?.phase === 'reveal' || state?.phase === 'describing'
  const blocked = !alive || phaseLocked
  const live = micOn && speaking.has(state?.you.id ?? '')

  /* a phase that closes the mic drops you back to off, so the icon never claims
     to be open while the provider has already let the device go */
  useEffect(() => {
    if (blocked && mode !== 'off') setMode('off')
  }, [blocked, mode])

  const cycle = () => {
    if (blocked) return
    const next = MIC_MODES[(MIC_MODES.indexOf(mode) + 1) % MIC_MODES.length]
    setMode(next)
    if (next === 'open') setMic(true)
    else if (mode === 'open') releaseMic() /* leaving open hands the device back */
    else setMic(false)
  }

  /* hold M — or hold the icon — to talk, in push-to-talk mode only */
  useEffect(() => {
    if (mode !== 'ptt' || blocked) return
    const isTyping = (el: EventTarget | null) => {
      const n = el as HTMLElement | null
      return !!n && (/^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName) || n.isContentEditable)
    }
    const stopKey = () => {
      if (!keyHeld.current) return
      keyHeld.current = false
      setMic(false)
    }
    const down = (e: KeyboardEvent) => {
      if (e.key !== 'm' && e.key !== 'M') return
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return
      if (keyHeld.current) return
      e.preventDefault()
      keyHeld.current = true
      setMic(true)
    }
    const up = (e: KeyboardEvent) => {
      if (e.key === 'm' || e.key === 'M') stopKey()
    }
    /* a lost keyup (tab switch, alt-tab while held) must never leave the mic open */
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', stopKey)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', stopKey)
      stopKey()
    }
  }, [mode, blocked]) // eslint-disable-line react-hooks/exhaustive-deps

  const release = (e: React.PointerEvent) => {
    const wasHeld = held.current
    held.current = false
    if (wasHeld) setMic(false)
    /* a quick tap cycles the mode; a real hold was speech and changes nothing */
    if (e.type === 'pointerup' && Date.now() - downAt.current < TAP_MS) cycle()
  }

  const label = !supported
    ? t('mic_unavailable')
    : blocked
      ? t('mic_muted')
      : live
        ? t('mic_live')
        : mode === 'open'
          ? t('mic_open')
          : mode === 'ptt'
            ? t('mic_hold')
            : t('mic_muted')

  return (
    <button
      className={`mic ${blocked || !supported ? 'off' : mode} ${live ? 'live' : ''}`}
      disabled={!supported || blocked}
      aria-label={label}
      aria-pressed={mode !== 'off'}
      title={
        !supported
          ? t('mic_unavailable_hint')
          : !alive
            ? t('mic_dead_hint')
            : phaseLocked
              ? t('mic_wait_hint')
              : mode === 'ptt'
                ? t('mic_hold_hint')
                : label
      }
      onPointerDown={(e) => {
        downAt.current = Date.now()
        if (mode !== 'ptt' || blocked) return
        e.currentTarget.setPointerCapture(e.pointerId)
        held.current = true
        setMic(true)
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onKeyDown={(e) => {
        if (e.key !== ' ' && e.key !== 'Enter') return
        e.preventDefault()
        cycle()
      }}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
        <path className="slash" d="M4 4l16 16" style={{ opacity: mode === 'off' || blocked || !supported ? 1 : 0 }} />
      </svg>
    </button>
  )
}

/* ================= the dock: one bottom row, phase-dependent contents =================
   Everywhere else the same phase register that drives the diorama also drives
   the row underneath it, so there is exactly one home for "what can I do now". */
export function Dock({ myTurn, unread, openChat }: { myTurn: boolean; unread: number; openChat: () => void }) {
  const { state, send } = useGame()
  const { t } = useT()
  const tier = useTier()
  if (!state) return null
  const { you, players, settings, phase } = state
  const me = players.find((p) => p.id === you.id)
  const chatBtn = tier !== 'wide' && (
    <button className="btn icon chatbtn" onClick={openChat} aria-label={t('chat_header')}>
      <svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-8 8H7l-4 3v-5.5A8 8 0 0 1 11 4h2a8 8 0 0 1 8 8Z" /></svg>
      <span className={`n ${unread > 0 ? 'on' : ''}`}>{unread > 9 ? '9+' : unread}</span>
    </button>
  )

  if (phase === 'reveal' || phase === 'game_over' || phase === 'mrwhite_guess') return null

  if (phase === 'lobby') {
    const guests = players.filter((p) => !p.isHost)
    const readyN = guests.filter((p) => p.ready).length
    const badMax = maxUndercoversFor(Math.max(players.length, MIN_PLAYERS), settings.mrWhites)
    const locked = players.length < MIN_PLAYERS || settings.undercovers > badMax || readyN < guests.length
    return (
      <div className="dock lobby">
        {chatBtn}
        {you.isHost ? (
          <button className="btn pri lg" aria-disabled={locked} onClick={() => !locked && void send('lobby:start')}>{t('ring_bell')}</button>
        ) : (
          <button className={`btn lg ${me?.ready ? 'ok' : 'pri'}`} onClick={() => void send('lobby:ready', { ready: !me?.ready })}>
            {me?.ready ? t('ready_done_label') : t('ready_label')}
          </button>
        )}
        <MicButton />
      </div>
    )
  }

  const aliveN = players.filter((p) => p.alive).length
  const need = Math.floor(aliveN / 2) + 1

  if (phase === 'describing') {
    const sp = players.find((p) => p.id === state.turnOrder?.[state.turnIndex ?? 0])
    const calls = state.voteCalls ?? []
    const called = calls.includes(you.id)
    const rerolls = state.rerollsLeft ?? 0
    const rr = state.rerollCalls ?? []
    const rrCalled = rr.includes(you.id)
    return (
      /* both majority calls ride their own line: the clue composer owns this
         row on your turn and must not be squeezed to make room for them */
      <div className="dock describing">
        {you.alive && (
          <div className="callrow">
            {rerolls > 0 && (
              <button
                className={`btn sm ${rrCalled ? 'ok' : ''}`}
                aria-pressed={rrCalled}
                onClick={() => !rrCalled && void send('game:callReroll')}
              >
                {t('reroll_word')} {rr.length}/{need}
              </button>
            )}
            <button
              className={`btn sm ${called ? 'ok' : 'pri'}`}
              aria-pressed={called}
              onClick={() => !called && void send('game:callVote')}
            >
              {t('start_vote')} {calls.length}/{need}
            </button>
          </div>
        )}
        {chatBtn}
        {myTurn ? <Composer myTurn autoFocus /> : (
          <div className="status">{t('describe_waiting', { name: sp?.nickname ?? '…' })}</div>
        )}
        <MicButton />
      </div>
    )
  }

  if (phase === 'discussion') {
    const calls = state.voteCalls ?? []
    const called = calls.includes(you.id)
    return (
      <div className="dock">
        {chatBtn}
        <div className="status" />
        {you.alive && (
          <button className={`btn lg ${called ? 'ok' : 'pri'}`} aria-pressed={called} onClick={() => !called && void send('game:callVote')}>
            {t('start_vote')} {calls.length}/{need}
          </button>
        )}
        <MicButton />
      </div>
    )
  }

  if (phase === 'voting') {
    const voted = !!me?.hasVoted
    return (
      <div className="dock">
        {chatBtn}
        <div className="status">{voted ? t('dock_voted') : t('banner_voting')}</div>
        {you.alive && !voted && <button className="btn" onClick={() => void send('vote:cast', { target: 'skip' })}>{t('skip_vote')}</button>}
        <MicButton />
      </div>
    )
  }

  /* result */
  return (
    <div className="dock">
      {chatBtn}
      <div className="status" style={{ textAlign: 'center' }}>{t('tap_continue')}</div>
      <MicButton />
    </div>
  )
}

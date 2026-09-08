import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Phase, RoomSettings } from '../../../shared/types'
import { DEFAULT_SETTINGS, MIN_PLAYERS, SETTINGS_LIMITS, WORD_PACKS, PLACES, WEATHER_THEMES, maxUndercoversFor } from '../../../shared/types'
import { useGame } from '../game'
import { useT } from '../i18n'
import { useCountdown, usePrevious } from '../hooks'
import { useVoice } from '../voice-context'
import { StageEngine, CONVO_MODES, type ConvoMode, type StagePlayer } from './engine'
import { agentSVG, agentColor, CHARACTERS } from './rig'
import { primeAudio, tick, isSoundOn, toggleSound } from './sound'

/* server phase -> the mockup's stage class */
const PHASE_CLASS: Record<Phase, string> = {
  lobby: 'lobby',
  reveal: 'reveal',
  describing: 'discussion',
  discussion: 'discussion',
  voting: 'voting',
  result: 'verdict',
  mrwhite_guess: 'mrwhite',
  game_over: 'gameover',
}

const PHASE_KEY: Record<Phase, string> = {
  lobby: 'phase_lobby',
  reveal: 'phase_reveal',
  describing: 'phase_discussion',
  discussion: 'phase_discussion',
  voting: 'phase_voting',
  result: 'phase_result',
  mrwhite_guess: 'phase_mrwhite',
  game_over: 'phase_gameover',
}

const ARC = 91

export default function Stage() {
  const game = useGame()
  const { state, chat, typing, throws, expressions, throwItem, send, leave, setError } = game
  const { t, tErr, lang, setLang } = useT()
  const voice = useVoice()
  const stageRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<StageEngine | null>(null)
  const stateRef = useRef(state)
  stateRef.current = state
  const [soundOn, setSoundOn] = useState(isSoundOn())
  const [calmOn, setCalmOn] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)
  /* overlay cards (proto-v3): setup · casting call · how to play */
  const [setupOpen, setSetupOpen] = useState(false)
  const [picking, setPicking] = useState(false)
  const [howOpen, setHowOpen] = useState(() => {
    try {
      return localStorage.getItem('uc_how_seen') !== '1'
    } catch {
      return false
    }
  })
  const [convoMode, setConvoMode] = useState<ConvoMode>(() => {
    const m = localStorage.getItem('uc_convo')
    return CONVO_MODES.includes(m as ConvoMode) ? (m as ConvoMode) : 'dock'
  })
  const cooldownRef = useRef(0)
  /* the engine's seat-click handler is bound once; route it to fresh state */
  const openPickerRef = useRef<() => void>(() => {})
  openPickerRef.current = () => setPicking(true)
  /* below the wide tier the conversation is a bottom sheet, not a rail */
  const [wordOpen, setWordOpen] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [unread, setUnread] = useState(0)

  const phase = state?.phase ?? 'lobby'
  const prevPhase = usePrevious(phase)
  const left = useCountdown(state?.phaseEndsAt)

  const speakerId = phase === 'describing' ? state?.turnOrder?.[state.turnIndex ?? 0] : undefined
  const myTurn = !!speakerId && speakerId === state?.you.id

  /* ================= engine lifecycle ================= */
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    document.documentElement.dataset.convo = convoMode
    const eng = new StageEngine(el, {
      t: (k, p) => t(k, p),
      onSeatClick: (pid) => {
        const st = stateRef.current
        if (!st) return
        const p = st.players.find((x) => x.id === pid)
        if (!p || !p.alive) return
        const you = st.you
        /* voting is the one phase where tapping someone means something bigger
           than a joke, so the ballot wins over the radial */
        if (st.phase === 'voting' && you.alive && pid !== you.id) {
          void send('vote:cast', { target: pid }).then(
            () => eng.tableNote(t('you_voted'), { kind: 'good', ms: 2200 }),
            () => {},
          )
          return
        }
        /* in the lobby, tapping YOUR OWN character opens the casting call
           (proto-v3); everything else goes through the phase register — the
           radial has nothing to offer during reveal / Mr. White */
        if (st.phase === 'lobby' && pid === you.id) {
          openPickerRef.current()
          return
        }
        eng.openRadial(pid)
      },
      onThrow: (target, item) => {
        if (Date.now() < cooldownRef.current) return
        cooldownRef.current = Date.now() + 3000
        void throwItem(target, item)
      },
      onExpress: (key) => void send('express:self', { key }),
      onInvite: () => {
        const st = stateRef.current
        if (!st) return
        try {
          void navigator.clipboard?.writeText(`${location.origin}/r/${st.code}`)
        } catch {
          /* clipboard unavailable */
        }
        eng.toast(t('copied_link'))
      },
    })
    engineRef.current = eng
    const st = stateRef.current
    if (st) {
      eng.setPhase(PHASE_CLASS[st.phase], st.phase)
      eng.setPlayers(mapPlayers(st.players, st.you.id), { arrive: false })
      eng.setEnv(st.place ?? 'meadow')
      eng.setWeather(st.weather ?? 'sunny')
    }
    const cancelRadial = (e: Event) => {
      if (!eng.radialOpen()) return
      const tgt = e.target as HTMLElement
      if (tgt.closest('.rtoken') || tgt.closest('.seat')) return
      eng.closeRadial()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') eng.closeRadial()
    }
    el.addEventListener('click', cancelRadial)
    addEventListener('keydown', onKey)
    return () => {
      el.removeEventListener('click', cancelRadial)
      removeEventListener('keydown', onKey)
      eng.destroy()
      engineRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /* the sheet is only a sheet below the wide tier; the rail is always visible */
  const sheetTier = () => document.documentElement.dataset.vw !== 'wide'
  /* unread only accrues while the conversation is out of sight */
  const readCount = useRef(0)
  useEffect(() => {
    if (!sheetTier() || sheetOpen) {
      readCount.current = chat.length
      setUnread(0)
      return
    }
    setUnread(Math.max(0, chat.length - readCount.current))
  }, [chat.length, sheetOpen])

  /* the on-screen keyboard: publish its height so the sheet rides above it */
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const sync = () => {
      const kb = Math.max(0, innerHeight - vv.height - vv.offsetTop)
      document.documentElement.style.setProperty('--kb', Math.round(kb) + 'px')
    }
    vv.addEventListener('resize', sync)
    vv.addEventListener('scroll', sync)
    sync()
    return () => {
      vv.removeEventListener('resize', sync)
      vv.removeEventListener('scroll', sync)
    }
  }, [])

  /* players roster (names, avatars, alive, scores) */
  const prevAvatars = useRef<Record<string, number>>({})
  useEffect(() => {
    const eng = engineRef.current
    if (!eng || !state) return
    eng.setPlayers(mapPlayers(state.players, state.you.id), { arrive: state.phase === 'lobby' })
    for (const p of state.players) {
      const old = prevAvatars.current[p.id]
      if (old !== undefined && old !== p.avatarIdx) eng.refreshFace(mapPlayers([p], state.you.id)[0])
      prevAvatars.current[p.id] = p.avatarIdx
    }
  }, [state?.players, state?.you.id]) // eslint-disable-line react-hooks/exhaustive-deps

  /* environment */
  useEffect(() => {
    if (state?.place) engineRef.current?.setEnv(state.place)
  }, [state?.place])
  useEffect(() => {
    engineRef.current?.setWeather(state?.weather ?? 'sunny')
  }, [state?.weather])
  useEffect(() => {
    engineRef.current?.refreshLang()
  }, [lang]) // eslint-disable-line react-hooks/exhaustive-deps

  /* phase transitions */
  useEffect(() => {
    const eng = engineRef.current
    if (!eng || !state || prevPhase === phase) return
    eng.setPhase(PHASE_CLASS[phase], phase)
    if (phase === 'lobby') {
      /* the lobby-status effect below owns the felt note */
    } else if (phase === 'reveal') {
      eng.clearNote() /* the dossier's own label carries the hint, as in the mockup */
      /* the bell was rung: confetti, cheering, GAME ON (proto-v3) */
      if (prevPhase === 'lobby') eng.startCelebration()
    } else if (phase === 'discussion') {
      eng.flashHint(t('hint_discussion'), 4200)
    } else if (phase === 'voting') {
      eng.tableNote(t('hint_voting'), { kick: t(PHASE_KEY.voting), ms: 4200 })
    } else if (phase === 'result' && state.lastResult) {
      eng.runVerdict(state.lastResult, {
        stampFor: (role) => t(role === 'civilian' ? 'stamp_civ' : role === 'undercover' ? 'stamp_und' : 'stamp_white'),
        tieTitle: t('tie_title'),
        tieSub: t('tie_sub'),
      })
    } else if (phase === 'mrwhite_guess') {
      const whiteId = state.guesserId
      if (whiteId) eng.enterMrWhite(whiteId)
      eng.tableNote(t('hint_mrwhite'), { ms: 0 })
    } else if (phase === 'game_over') {
      eng.clearNote()
      const winner = state.winner
      const winners =
        state.revealAll
          ?.filter((r) =>
            winner === 'civilian' ? r.role === 'civilian' : winner === 'mrwhite' ? r.role === 'mrwhite' : r.role === 'undercover',
          )
          .map((r) => r.playerId) ?? []
      const whiteId = state.revealAll?.find((r) => r.role === 'mrwhite')?.playerId
      if (prevPhase === 'mrwhite_guess' && winner !== 'mrwhite' && whiteId) {
        eng.mrWhiteFails(whiteId)
        window.setTimeout(() => eng.enterGameOver(winners), 2600)
      } else {
        eng.enterGameOver(winners)
      }
    }
  }, [phase]) // eslint-disable-line react-hooks/exhaustive-deps

  /* lobby status lives on the felt — the room's single voice (proto-v3):
     invite kick → ready count with progress lamps → everyone's ready */
  useEffect(() => {
    if (phase !== 'lobby' || !state) return
    const eng = engineRef.current
    if (!eng) return
    const players = state.players
    const guests = players.filter((p) => !p.isHost)
    const readyN = guests.filter((p) => p.ready).length
    const allReady = players.length >= MIN_PLAYERS && guests.every((p) => p.ready)
    if (players.length < MIN_PLAYERS) {
      eng.tableNote(t('need_more', { n: MIN_PLAYERS - players.length }), { kick: t('invite_kick'), ms: 0 })
    } else if (!allReady) {
      eng.tableNote(t('ready_count', { a: readyN, b: guests.length }), {
        kick: t('ready_kick'),
        ms: 0,
        dots: guests.map((p) => !!p.ready),
      })
    } else {
      eng.tableNote(state.you.isHost ? t('allready_host') : t('allready_guest'), {
        kick: t('allready_kick'),
        kind: 'good',
        ms: 0,
      })
    }
  }, [phase, state?.players, state?.settings, lang]) // eslint-disable-line react-hooks/exhaustive-deps

  /* round ritual */
  const prevRound = usePrevious(state?.round)
  useEffect(() => {
    const eng = engineRef.current
    if (!eng || !state) return
    if (prevRound !== undefined && state.round > (prevRound ?? 0) && state.round > 1) {
      eng.startRoundSweep()
      eng.tableNote(t('round_n', { n: state.round }), { big: true, ms: 1900 })
    }
  }, [state?.round]) // eslint-disable-line react-hooks/exhaustive-deps

  /* turn spotlight */
  useEffect(() => {
    const eng = engineRef.current
    if (!eng) return
    eng.setTurn(speakerId ?? null)
    if (myTurn) eng.flashHint(t('your_turn'))
  }, [speakerId, myTurn]) // eslint-disable-line react-hooks/exhaustive-deps

  /* chat -> speech bubbles */
  const seenChat = useRef<string | null>(null)
  useEffect(() => {
    const eng = engineRef.current
    if (!eng || chat.length === 0) return
    const lastIdx = chat.findIndex((m) => m.id === seenChat.current)
    const fresh = lastIdx === -1 ? chat.slice(-1) : chat.slice(lastIdx + 1)
    seenChat.current = chat[chat.length - 1].id
    for (const m of fresh) {
      if (m.playerId === 'system') continue
      eng.speak(m.playerId, m.text)
    }
  }, [chat]) // eslint-disable-line react-hooks/exhaustive-deps

  /* clues -> bubble + paper note on the felt */
  const seenClues = useRef(0)
  useEffect(() => {
    const eng = engineRef.current
    const clues = state?.clues
    if (!eng || !clues) return
    if (clues.length < seenClues.current) seenClues.current = 0
    for (const c of clues.slice(seenClues.current)) {
      eng.speak(c.playerId, c.text, 3000)
      eng.spawnNote(c.playerId)
    }
    seenClues.current = clues.length
  }, [state?.clues?.length]) // eslint-disable-line react-hooks/exhaustive-deps

  /* throwables */
  const seenThrows = useRef(new Set<number>())
  useEffect(() => {
    const eng = engineRef.current
    if (!eng) return
    for (const th of throws) {
      if (seenThrows.current.has(th.key)) continue
      seenThrows.current.add(th.key)
      eng.throwItem(th.fromId, th.targetId, th.item)
    }
  }, [throws])

  /* self-expressions: someone waved, laughed, shrugged… */
  const seenExpr = useRef(new Set<number>())
  useEffect(() => {
    const eng = engineRef.current
    if (!eng) return
    for (const ex of expressions) {
      if (seenExpr.current.has(ex.id)) continue
      seenExpr.current.add(ex.id)
      eng.express(ex.playerId, ex.key)
    }
  }, [expressions])

  /* voting: ballots fly when someone has voted */
  const seenVoted = useRef(new Set<string>())
  useEffect(() => {
    const eng = engineRef.current
    if (!eng || !state) return
    if (state.phase !== 'voting') {
      seenVoted.current.clear()
      return
    }
    for (const p of state.players) {
      if (p.hasVoted && !seenVoted.current.has(p.id)) {
        seenVoted.current.add(p.id)
        eng.markVoted(p.id)
      }
    }
  }, [state?.players, state?.phase]) // eslint-disable-line react-hooks/exhaustive-deps

  /* voice rings */
  useEffect(() => {
    engineRef.current?.setSpeaking(voice.speaking)
  }, [voice.speaking])
  /* open mic pins the spotlight on you for the whole hold, like the mockup */
  useEffect(() => {
    engineRef.current?.setMicLive(voice.micOn && !!state?.you.alive)
  }, [voice.micOn, state?.you.alive]) // eslint-disable-line react-hooks/exhaustive-deps

  /* server errors land on the felt */
  useEffect(() => {
    if (!game.error) return
    engineRef.current?.tableNote(tErr(game.error), { kind: 'alert', ms: 2600 })
    setError(null)
  }, [game.error]) // eslint-disable-line react-hooks/exhaustive-deps

  /* timer ticks + Mr. White heartbeat */
  useEffect(() => {
    if (!state) return
    if ((phase === 'voting' || phase === 'discussion' || phase === 'describing') && left > 0 && left <= 5) tick()
    if (phase === 'mrwhite_guess' && left > 0 && left % 2 === 0) engineRef.current?.mrWhiteHeartbeat()
  }, [left, phase]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!confirmLeave) return
    const timer = setTimeout(() => setConfirmLeave(false), 3000)
    return () => clearTimeout(timer)
  }, [confirmLeave])

  if (!state) return null
  const you = state.you
  const me = state.players.find((p) => p.id === you.id)

  /* ================= HUD data ================= */
  const totalSecs =
    phase === 'reveal'
      ? state.settings.revealSecs
      : phase === 'describing'
        ? state.settings.describeSecs
        : phase === 'discussion'
          ? state.settings.discussionSecs
          : phase === 'voting'
            ? state.settings.votingSecs
            : phase === 'mrwhite_guess'
              ? state.settings.guessSecs
              : 60
  const frac = state.phaseEndsAt ? Math.max(0, Math.min(1, left / Math.max(1, totalSecs))) : 0
  const speaker = state.players.find((p) => p.id === speakerId)


  const shareRoom = async () => {
    const url = `${location.origin}/r/${state.code}`
    if (navigator.share) await navigator.share({ title: 'Undercover', text: t('share_text'), url }).catch(() => {})
    else {
      await navigator.clipboard.writeText(url)
      engineRef.current?.tableNote(t('copied'), { kind: 'good', ms: 1500 })
    }
  }

  const pickConvo = (m: ConvoMode) => {
    setConvoMode(m)
    engineRef.current?.setConvoMode(m)
  }

  return (
    <div id="stage" className="p-lobby" data-env="meadow" data-weather="sunny" ref={stageRef} onPointerDown={primeAudio}>
      <div id="room">
        {/* the diorama: sky › far › mid › ground › set › surface › cast › air › light › fore.
            Every layer is painted by world.ts; React only owns the skeleton. */}
        <div className="layer" id="l-sky">
          <div id="sky" />
          <div id="sun" />
          <div id="stars" />
          <div id="clouds" />
        </div>
        <div className="layer" id="l-far">
          <div id="far" />
          <div id="fogfar" />
        </div>
        <div className="layer" id="l-mid">
          <div id="mid" />
          <div id="fogmid" />
        </div>
        <div className="layer" id="l-ground">
          <div id="ground">
            <div id="groundtex" />
            <div id="wet" />
            <div id="snowlay" />
          </div>
        </div>
        <div className="layer" id="l-set" />
        <div className="layer" id="l-surface">
          <div id="surface">
            <div id="surfaceart" />
            <div id="tray">
              <span className="tray-label">{t('vote_tray')}</span>
            </div>
            <div id="splats" />
            <div id="props" />
          </div>
        </div>
        <div className="layer" id="l-cast" />

        <div id="seats" />

        <div className="layer" id="l-air">
          <canvas id="wfx" />
          <div id="critters" />
        </div>
        <div className="layer" id="l-light">
          <div id="keywash" />
          <div id="fillwash" />
          <div id="shafts" />
          <div id="foglay" />
          <div id="gradelay" />
          <div id="vig" />
          <div id="lightning" />
        </div>
        <div className="layer" id="l-fore" />

        <div id="scoreboard" role="button" tabIndex={0} aria-label={t('standings')}>
          <span className="sbhook" />
          <div className="sbframe">
            <div className="sbface">
              <div className="sbtitle">{t('standings')}</div>
              <div id="sbrows" />
            </div>
          </div>
        </div>

        <div id="sbdim" />
        <div id="spotdim" />
        <div id="spotshaft" />
        <div id="spotpool" />
        <div id="mood" />
        <div id="tint" />
        <div id="blackout" />
        <div id="whitespot" />
      </div>

      {/* overlays outside room so board-dolly doesn't blur them */}
      <div id="fx" />
      {/* radial spotlight: the room dims to a hole around the chosen character */}
      <div id="rdim" />
      <div id="radial" />

      <DossierCard />

      <div id="verdictwrap">
        <div id="tallyrace" />
        <div id="verdictfile">
          <div className="vface" />
          <div className="vname" />
          <div id="stamp" />
        </div>
        <div id="skipnote">{t('tap_continue')}</div>
      </div>

      <MrWhiteCard left={left} />

      <GameOverCard />

      {/* HUD */}
      <div id="hud">
        <button className="roomtag" onClick={shareRoom} style={{ border: 'none' }} title={t('code_tip')} aria-label={t('room_code')}>
          <i />
          <span>{state.code}</span>
          <svg viewBox="0 0 24 24">
            <rect x="9" y="9" width="11" height="11" rx="2" />
            <path d="M5 15V6a2 2 0 0 1 2-2h9" />
          </svg>
        </button>
        {phase !== 'lobby' && phase !== 'reveal' && phase !== 'game_over' && (
          /* the word stays covered on the table: tap to peek, tap to hide again */
          <button id="wordchip" className={wordOpen ? 'open' : ''} onClick={() => setWordOpen((v) => !v)} title={t('word_peek')}>
            <span>{t('your_word')}</span>
            <b>{wordOpen ? (you.role === 'mrwhite' ? t('mrwhite_card') : (you.word ?? '…')) : '••••••'}</b>
          </button>
        )}
        <div id="phasechip">
          <span id="phasename">{t(PHASE_KEY[phase])}</span>
          <div id="turnchip" className={speaker ? 'on' : ''}>
            <span className="tface" dangerouslySetInnerHTML={{ __html: speaker ? agentSVG(speaker.avatarIdx, { coat: false }) : '' }} />
            <b>{speaker ? (speaker.id === you.id ? t('you') : speaker.nickname) : ''}</b>
            <span>{t('turn_now')}</span>
          </div>
        </div>
        <div className="hudbtns">
          <button className="hudbtn" id="helpbtn" aria-label={t('how_title')} onClick={() => setHowOpen(true)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M9 9a3 3 0 1 1 4.6 2.5c-1 .7-1.6 1.3-1.6 2.5" />
              <circle cx="12" cy="18" r=".6" fill="currentColor" />
            </svg>
          </button>
          <button
            className={`hudbtn ${calmOn ? 'on' : ''}`}
            id="calmbtn"
            aria-label={t('calm_mode')}
            aria-pressed={calmOn}
            title={t('calm_mode')}
            onClick={() =>
              setCalmOn((c) => {
                engineRef.current?.setCalm(!c)
                return !c
              })
            }
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M3 12h4l3-8 4 16 3-8h4" />
            </svg>
          </button>
          <div id="timerwrap">
            <svg viewBox="0 0 34 34" width="34" height="34">
              <circle cx="17" cy="17" r="14.5" fill="rgba(11,14,26,.6)" stroke="rgba(255,255,255,.12)" strokeWidth="2.5" />
              <circle
                id="timerarc"
                cx="17"
                cy="17"
                r="14.5"
                fill="none"
                stroke={left <= 10 ? '#FF4D5E' : '#FFB454'}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray={ARC}
                strokeDashoffset={ARC * (1 - frac)}
              />
            </svg>
            <span id="timertext">{left}</span>
          </div>
          <button className="hudbtn text" id="langbtn" aria-label="Language" onClick={() => setLang(lang === 'vi' ? 'en' : 'vi')}>
            {lang === 'vi' ? 'EN' : 'VI'}
          </button>
          <button
            className="hudbtn"
            id="soundbtn"
            aria-label="Sound"
            onClick={() => {
              primeAudio()
              setSoundOn(toggleSound())
            }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M11 5 6 9H3v6h3l5 4V5z" fill="currentColor" stroke="none" />
              <path id="soundwaves" d="M15.5 8.5a5 5 0 0 1 0 7 M18 6a8.5 8.5 0 0 1 0 12" opacity={soundOn ? 1 : 0.25} />
            </svg>
          </button>
          <MicButton />
          <button
            className="hudbtn"
            aria-label={confirmLeave ? t('leave_confirm') : t('leave_room')}
            title={confirmLeave ? t('leave_confirm') : t('leave_room')}
            style={confirmLeave ? { color: '#FF4D5E', borderColor: 'rgba(255,77,94,.5)' } : undefined}
            onClick={() => {
              if (confirmLeave) return leave()
              setConfirmLeave(true)
              engineRef.current?.flashHint(t('leave_confirm'), 3000)
            }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
            </svg>
          </button>
        </div>
      </div>

      <div id="tablenote">
        <div className="tnkick" />
        <div className="tnbody" />
        <div id="readydots" />
      </div>

      <div id="toast" />

      <CallVote />

      <LobbyUi openSetup={() => setSetupOpen(true)} />

      <ActionBar myTurn={myTurn} unread={unread} openChat={() => setSheetOpen(true)} />

      <ConvoRail open={sheetOpen} close={() => setSheetOpen(false)} myTurn={myTurn} />
      <div id="convoscrim" className={sheetOpen ? 'on' : ''} onClick={() => setSheetOpen(false)} />

      <StageModals
        setupOpen={setupOpen}
        closeSetup={() => setSetupOpen(false)}
        picking={picking}
        closePicker={() => setPicking(false)}
        howOpen={howOpen}
        closeHow={() => {
          setHowOpen(false)
          try {
            localStorage.setItem('uc_how_seen', '1')
          } catch {
            /* private mode: they'll see it again, which is the safe failure */
          }
        }}
        convoMode={convoMode}
        pickConvo={pickConvo}
      />
    </div>
  )
}

/* the overlay cards own the screen while open; the thumb dock stands down */
function StageModals({
  setupOpen,
  closeSetup,
  picking,
  closePicker,
  howOpen,
  closeHow,
  convoMode,
  pickConvo,
}: {
  setupOpen: boolean
  closeSetup: () => void
  picking: boolean
  closePicker: () => void
  howOpen: boolean
  closeHow: () => void
  convoMode: ConvoMode
  pickConvo: (m: ConvoMode) => void
}) {
  const open = setupOpen || picking || howOpen
  useEffect(() => {
    document.documentElement.dataset.modal = open ? 'on' : ''
  }, [open])
  const dismiss = () => {
    if (setupOpen) closeSetup()
    else if (picking) closePicker()
    else if (howOpen) closeHow()
  }
  /* Escape closes whichever card is open, as in the prototype */
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Modal open={open} dismiss={dismiss}>
      {setupOpen && <SetupCard close={closeSetup} convoMode={convoMode} pickConvo={pickConvo} />}
      {picking && <CastingCall close={closePicker} />}
      {howOpen && <HowToPlay close={closeHow} />}
    </Modal>
  )
}

function mapPlayers(
  players: { id: string; nickname: string; avatarIdx: number; alive: boolean; connected: boolean; ready: boolean; isHost: boolean; score: number }[],
  youId: string,
): StagePlayer[] {
  return players.map((p) => ({
    id: p.id,
    name: p.nickname,
    avatarIdx: p.avatarIdx,
    self: p.id === youId,
    alive: p.alive,
    connected: p.connected,
    ready: p.ready,
    isHost: p.isHost,
    score: p.score,
  }))
}

/* ================= dossier (word reveal) ================= */
function DossierCard() {
  const { state, send } = useGame()
  const { t } = useT()
  if (!state) return null
  const you = state.you
  const isMrWhite = you.role === 'mrwhite'
  const rerolls = state.rerollsLeft ?? 0
  const word = isMrWhite ? t('mrwhite_card') : (you.word ?? '…')

  return (
    <div id="dossier">
      <div className="folder">
        <span className="stampclassified">{t('classified')}</span>
        <h3>{t('dossier_title')}</h3>
        <div className="docsheet">
          <div className="agentline">{t('agent_line')}</div>
          <div id="wordzone" className="revealed">
            <span id="secretword">{word}</span>
          </div>
        </div>
        {you.isHost && rerolls > 0 && (
          <div id="rerollrow">
            <button id="rerollbtn" onClick={() => void send('game:rerollWord')}>
              ↺ {t('reroll_word')} ({t('rerolls_left', { n: rerolls })})
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

/* ================= Mr. White card ================= */
function MrWhiteCard({ left }: { left: number }) {
  const { state, send } = useGame()
  const { t } = useT()
  const [word, setWord] = useState('')
  const [sent, setSent] = useState(false)
  useEffect(() => {
    if (state?.phase !== 'mrwhite_guess') {
      setWord('')
      setSent(false)
    }
  }, [state?.phase])
  if (!state) return null
  const isGuesser = state.guesserId === state.you.id
  const submit = () => {
    const v = word.trim()
    if (!v || sent) return
    setSent(true)
    void send('mrwhite:guess', { word: v }).catch(() => setSent(false))
  }
  return (
    <div id="whiteui">
      <div id="whitecard">
        <div className="wtitle">{t('white_title')}</div>
        <div className="wsub">{isGuesser ? t('white_sub_you') : t('white_sub')}</div>
        <div id="typezone">
          {isGuesser ? (
            <input
              autoFocus
              value={word}
              maxLength={50}
              disabled={sent}
              placeholder=""
              style={{ background: 'none', border: 'none', outline: 'none', font: 'inherit', color: 'inherit', textAlign: 'center', width: '100%' }}
              onChange={(e) => setWord(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation()
                if (e.key === 'Enter') submit()
              }}
            />
          ) : (
            <span id="typed" />
          )}
          {!isGuesser && <span className="caret" />}
        </div>
        {isGuesser && (
          <button
            onClick={submit}
            disabled={!word.trim() || sent}
            style={{
              marginTop: 12,
              fontFamily: 'var(--disp)',
              fontWeight: 800,
              fontSize: 14,
              color: '#1D1233',
              background: 'linear-gradient(180deg,#B48CFF,#8F62E8)',
              padding: '9px 22px',
              borderRadius: 12,
              boxShadow: '0 6px 18px rgba(180,140,255,.35)',
              opacity: !word.trim() || sent ? 0.5 : 1,
            }}
          >
            {t('mrw_guess_btn')}
          </button>
        )}
        <div id="whitetimer">00:{String(Math.max(0, left)).padStart(2, '0')}</div>
      </div>
    </div>
  )
}

/* ================= game over ================= */
function GameOverCard() {
  const { state, send } = useGame()
  const { t } = useT()
  if (!state) return null
  const winner = state.winner
  const civWord = state.revealAll?.find((r) => r.role === 'civilian')?.word
  const undWord = state.revealAll?.find((r) => r.role === 'undercover')?.word
  return (
    <div id="gameoverui">
      <div id="gobanner">
        <h2 style={winner === 'undercover' ? { color: '#FF4D5E' } : winner === 'mrwhite' ? { color: '#B48CFF' } : undefined}>
          {winner ? t(`win_${winner}`) : ''}
        </h2>
        <p>{winner ? t(`win_sub_${winner}`) : ''}</p>
      </div>
      <div id="wordreveal">
        {civWord && (
          <div className="wchip">
            <small>{t('civ_word')}</small>
            <span>{civWord}</span>
          </div>
        )}
        {undWord && (
          <div className="wchip und">
            <small>{t('und_word')}</small>
            <span>{undWord}</span>
          </div>
        )}
      </div>
      {state.you.isHost ? (
        <button id="replaybtn" onClick={() => void send('game:playAgain')}>
          {t('play_again')}
        </button>
      ) : (
        <p style={{ fontSize: 13, color: 'var(--txt-dim)', fontWeight: 700 }}>{t('wait_host_replay')}</p>
      )}
    </div>
  )
}

/* ================= lobby (proto-v3) =================
   The bottom dock is exactly the prototype's: one quiet game-plan row — what
   game are we about to play — and THE button. Every other status lives on the
   felt (tablenote), so the stack can never climb over your seat. */
function LobbyUi({ openSetup }: { openSetup: () => void }) {
  const { state, send } = useGame()
  const { t } = useT()
  const primaryRef = useRef<HTMLButtonElement>(null)
  if (!state) return null
  const { you, players, settings } = state
  const me = players.find((p) => p.id === you.id)
  const guests = players.filter((p) => !p.isHost)
  const readyN = guests.filter((p) => p.ready).length
  const badMax = maxUndercoversFor(Math.max(players.length, MIN_PLAYERS), settings.mrWhites)
  const badCount = settings.undercovers
  const impCount = settings.undercovers + settings.mrWhites /* game-plan chip: every impostor, both factions */
  const lockedMin = players.length < MIN_PLAYERS
  const lockedBad = !lockedMin && badCount > badMax
  const lockedReady = !lockedMin && !lockedBad && readyN < guests.length
  const locked = lockedMin || lockedBad || lockedReady
  const sub = you.isHost
    ? lockedMin
      ? t('start_locked_min', { n: MIN_PLAYERS })
      : lockedBad
        ? t('too_many_bad_for', { max: badMax, n: players.length })
        : lockedReady
          ? t('start_locked_ready', { n: guests.length - readyN })
          : ''
    : me?.ready
      ? t('ready_hint')
      : ''
  const world = settings.place && settings.place !== 'random' ? t(`place_${settings.place}`) : t('random_pick')

  const ringAndStart = () => {
    const btn = primaryRef.current
    if (locked) return
    if (btn) {
      btn.classList.remove('ring')
      void btn.offsetWidth
      btn.classList.add('ring')
      setTimeout(() => btn.classList.remove('ring'), 700)
    }
    void send('lobby:start')
  }
  const toggleReady = () => {
    const btn = primaryRef.current
    if (btn && !me?.ready) {
      const r = document.createElement('span')
      r.className = 'pring'
      btn.appendChild(r)
      setTimeout(() => r.remove(), 650)
    }
    void send('lobby:ready', { ready: !me?.ready })
  }

  return (
    <div id="lobbyui">
      <button id="gameplan" className={you.isHost ? 'hostable' : ''} title={t('plan_tip')} onClick={openSetup}>
        <span className="pl pl-imp">
          <svg viewBox="0 0 24 24" fill="none" stroke="#FF4D5E" strokeWidth="2" strokeLinecap="round">
            <circle cx="12" cy="9" r="4" />
            <path d="M3 10h5M16 10h5M12 2v3" />
            <path d="M6 21c1-3.5 3.2-5 6-5s5 1.5 6 5" />
          </svg>
          <b>{impCount}</b>&nbsp;<span className="pltxt">{t('plan_imp')}</span>
        </span>
        <span className="sep" />
        <span className="pl pl-pack">
          <b>{settings.wordPack === 'vi' ? '🇻🇳' : '🇬🇧'}</b>
        </span>
        <span className="sep" />
        <span className="pl pl-world">
          <svg viewBox="0 0 24 24" fill="none" stroke="#6EC1FF" strokeWidth="2" strokeLinecap="round">
            <circle cx="12" cy="12" r="9" />
            <path d="M3 12h18M12 3c2.6 3 2.6 15 0 18M12 3c-2.6 3-2.6 15 0 18" />
          </svg>
          <span className="pltxt">&nbsp;{world}</span>
        </span>
        <span className="gear">
          <svg viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1" />
          </svg>
        </span>
      </button>
      {you.isHost ? (
        <button
          id="primary"
          ref={primaryRef}
          className={locked ? 'locked' : 'armed'}
          aria-disabled={locked}
          onClick={ringAndStart}
        >
          <span className="plabel">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3c3.5 0 6 2.6 6 6v3.3c0 .9.3 1.8 1 2.5l.6.7H4.4l.6-.7c.7-.7 1-1.6 1-2.5V9c0-3.4 2.5-6 6-6z" />
              <path d="M10 18.5a2 2 0 0 0 4 0" />
            </svg>
            {t('ring_bell')}
          </span>
        </button>
      ) : (
        <button id="primary" ref={primaryRef} className={me?.ready ? 'isready' : ''} onClick={toggleReady}>
          <span className="plabel">
            {me?.ready ? (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                <path d="M4 12.5 10 18 20 6" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                <path d="M5 11h14l-1 9H6l-1-9z" />
              </svg>
            )}
            {me?.ready ? t('ready_done_label') : t('ready_label')}
          </span>
        </button>
      )}
      {sub && (
        <div className="subline" id="primsub">
          {sub}
        </div>
      )}
    </div>
  )
}

/* ================= setup card (proto-v3 progressive disclosure) ================= */
function SetupCard({ close, convoMode, pickConvo }: { close: () => void; convoMode: ConvoMode; pickConvo: (m: ConvoMode) => void }) {
  const { state, send } = useGame()
  const { t } = useT()
  const [timersOpen, setTimersOpen] = useState(false)
  if (!state) return null
  const { you, players, settings: s } = state
  const canEdit = you.isHost && state.phase === 'lobby'
  const host = players.find((p) => p.isHost)
  const badMax = maxUndercoversFor(Math.max(players.length, MIN_PLAYERS), s.mrWhites)
  const badCount = s.undercovers
  const patch = (p: Partial<RoomSettings>) => void send('lobby:updateSettings', p)

  const step = (key: keyof typeof SETTINGS_LIMITS, val: number, inc: number, suffix = '') => {
    const [lo, hi] = SETTINGS_LIMITS[key]
    return (
      <div className="step">
        <button disabled={!canEdit || val <= lo} onClick={() => patch({ [key]: Math.max(lo, val - inc) })}>
          −
        </button>
        <b>
          {val}
          {suffix}
        </b>
        <button disabled={!canEdit || val >= hi} onClick={() => patch({ [key]: Math.min(hi, val + inc) })}>
          +
        </button>
      </div>
    )
  }

  return (
    <div className="modalcard on" id="setupcard" role="dialog" aria-label={t('setup_title')}>
      <div className="modalcard-head">
        <div>
          <h3>{t('setup_title')}</h3>
          <div className="sub">{canEdit ? t('setup_sub_host') : t('setup_sub_guest', { host: host?.nickname ?? '?' })}</div>
        </div>
        <button className="modalcard-x" onClick={close} aria-label={t('close')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
            <path d="M5 5l14 14M19 5L5 19" />
          </svg>
        </button>
      </div>
      <div className="modalcard-body">
        <h4>{t('sec_roles')}</h4>
        <div className="rolerow">
          <span className="rico">
            <svg viewBox="0 0 24 24" fill="none" stroke="#FF4D5E" strokeWidth="2" strokeLinecap="round">
              <circle cx="12" cy="9" r="4" />
              <path d="M3 10h5M16 10h5M12 2v3" />
              <path d="M6 21c1-3.5 3.2-5 6-5s5 1.5 6 5" />
            </svg>
          </span>
          <span className="rtxt">
            <b>{t('rg_und')}</b>
            <span>{t('undercover_sub')}</span>
          </span>
          {step('undercovers', s.undercovers, 1)}
        </div>
        <div className="rolerow">
          <span className="rico">
            <svg viewBox="0 0 24 24" fill="none" stroke="#B48CFF" strokeWidth="2" strokeLinecap="round">
              <path d="M4 7c2.5-2 13.5-2 16 0 .6 4.5-1 10-8 13C5 17 3.4 11.5 4 7z" />
              <path d="M8.5 11.2c.5-.8 1.7-.8 2.2 0M13.3 11.2c.5-.8 1.7-.8 2.2 0M9 15c1.8 1.4 4.2 1.4 6 0" />
            </svg>
          </span>
          <span className="rtxt">
            <b>Mr. White</b>
            <span>{t('mrwhite_sub')}</span>
          </span>
          {step('mrWhites', s.mrWhites, 1)}
        </div>
        <div className={`rolewarn ${badCount > badMax ? 'on' : ''}`}>{t('role_warn', { max: badMax, n: Math.max(players.length, MIN_PLAYERS) })}</div>
        <div className="chips">
          <button
            className={`chip ${s.whiteNeverFirst ? 'on' : ''}`}
            disabled={!canEdit || s.mrWhites === 0}
            onClick={() => patch({ whiteNeverFirst: !s.whiteNeverFirst })}
          >
            {t('set_white_not_first')}
          </button>
        </div>
        <h4>{t('sec_words')}</h4>
        <div className="chips">
          {WORD_PACKS.map((wp) => (
            <button key={wp} className={`chip ${s.wordPack === wp ? 'on' : ''}`} disabled={!canEdit} onClick={() => patch({ wordPack: wp })}>
              {t(`pack_${wp}`)}
            </button>
          ))}
        </div>
        <h4>{t('sec_world')}</h4>
        <div className="chips" style={{ marginBottom: 8 }}>
          {['random', ...PLACES].map((k) => (
            <button
              key={k}
              className={`chip ${(s.place ?? 'random') === k ? 'on' : ''}`}
              disabled={!canEdit}
              onClick={() => patch({ place: k as RoomSettings['place'] })}
            >
              {t(k === 'random' ? 'random_pick' : `place_${k}`)}
            </button>
          ))}
        </div>
        <div className="chips">
          {['random', ...WEATHER_THEMES].map((k) => (
            <button
              key={k}
              className={`chip ${(s.weather ?? 'random') === k ? 'on' : ''}`}
              disabled={!canEdit}
              onClick={() => patch({ weather: k as RoomSettings['weather'] })}
            >
              {t(k === 'random' ? 'random_pick' : `weather_${k}`)}
            </button>
          ))}
        </div>
        <button id="timershead" className={timersOpen ? 'open' : ''} onClick={() => setTimersOpen((v) => !v)}>
          <b>{t('sec_timers')}</b>
          <svg className="chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
        <div id="timersbody" className={timersOpen ? 'open' : ''}>
          <div className="trow">
            <span>{t('set_describe')}</span>
            {step('describeSecs', s.describeSecs, 10, 's')}
          </div>
          <div className="trow">
            <span>{t('set_discussion')}</span>
            {step('discussionSecs', s.discussionSecs, 30, 's')}
          </div>
          <div className="trow">
            <span>{t('set_voting')}</span>
            {step('votingSecs', s.votingSecs, 15, 's')}
          </div>
          <div className="trow">
            <span>{t('set_guess')}</span>
            {step('guessSecs', s.guessSecs, 5, 's')}
          </div>
        </div>
        <h4>{t('wp_convo')}</h4>
        <div className="chips">
          {CONVO_MODES.map((k) => (
            <button key={k} className={`chip ${k === convoMode ? 'on' : ''}`} onClick={() => pickConvo(k)}>
              {t(`convo_${k}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="modalcard-foot">
        {canEdit ? (
          <button
            className="linkbtn"
            onClick={() =>
              patch({
                undercovers: DEFAULT_SETTINGS.undercovers,
                mrWhites: DEFAULT_SETTINGS.mrWhites,
                whiteNeverFirst: DEFAULT_SETTINGS.whiteNeverFirst,
                describeSecs: DEFAULT_SETTINGS.describeSecs,
                discussionSecs: DEFAULT_SETTINGS.discussionSecs,
                votingSecs: DEFAULT_SETTINGS.votingSecs,
                guessSecs: DEFAULT_SETTINGS.guessSecs,
                wordPack: DEFAULT_SETTINGS.wordPack,
                place: DEFAULT_SETTINGS.place,
                weather: DEFAULT_SETTINGS.weather,
              })
            }
          >
            {t('reset_defaults')}
          </button>
        ) : (
          <span />
        )}
        <span className="hostnote">{canEdit ? t('foot_host') : t('foot_guest')}</span>
      </div>
    </div>
  )
}

/* the engine publishes the layout tier on <html>; React needs to see it too,
   because below the wide tier the composer belongs to the chat sheet */
function useTier() {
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
function Composer({ myTurn, autoFocus = false }: { myTurn: boolean; autoFocus?: boolean }) {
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
    <div id="cluewrap" className={`${myTurn ? 'yourturn' : ''} ${!canSend ? 'locked' : ''}`}>
      <span id="inputmode" className={myTurn ? 'clue' : ''}>
        {myTurn ? t('mode_clue') : t('mode_chat')}
      </span>
      <input
        id="chatinput"
        placeholder={placeholder}
        autoComplete="off"
        autoFocus={autoFocus}
        disabled={!canSend}
        maxLength={myTurn ? 120 : 300}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && submit()}
      />
      <button id="sendbtn" aria-label={t('send')} disabled={!canSend || !text.trim()} onClick={submit}>
        <svg viewBox="0 0 24 24">
          <path d="M3 11.5 21 3l-8.5 18-2.4-7.1L3 11.5z" />
        </svg>
      </button>
    </div>
  )
}

/* ================= start vote (shared, centre of the surface) =================
   Any living player may call the vote; a strict majority of the living opens it
   immediately. The token sits on the social surface where everyone is looking. */
function CallVote() {
  const { state, send } = useGame()
  const { t } = useT()
  if (!state || state.phase !== 'discussion' || !state.you.alive) return null
  const alive = state.players.filter((p) => p.alive).length
  const calls = state.voteCalls ?? []
  const need = Math.floor(alive / 2) + 1
  const called = calls.includes(state.you.id)
  return (
    <button
      id="callvote"
      className={called ? 'called' : ''}
      aria-pressed={called}
      title={called ? t('vote_called') : t('start_vote')}
      onClick={() => {
        if (!called) void send('game:callVote')
      }}
    >
      <svg viewBox="0 0 24 24">
        <path d="M5 12l5 5L19 7" />
      </svg>
      <span className="cvlabel">{t('start_vote')}</span>
      <b className="cvcount">
        {calls.length}/{need}
      </b>
    </button>
  )
}

/* ================= action bar ================= */
function ActionBar({ myTurn, unread, openChat }: { myTurn: boolean; unread: number; openChat: () => void }) {
  const { state, send } = useGame()
  const { t } = useT()
  const tier = useTier()
  if (!state) return null
  const you = state.you
  const phase = state.phase
  /* the chat input lives in the conversation rail/sheet (proto-v3); the dock
     only carries the composer on your own clue turn, when it must be at hand */
  const dockComposer = myTurn

  return (
    <div id="actionbar">
      {tier !== 'wide' && (
        <button id="chatpill" onClick={openChat} aria-label={t('chat_header')}>
          <svg viewBox="0 0 24 24">
            <path d="M21 12a8 8 0 0 1-8 8H7l-4 3v-5.5A8 8 0 0 1 11 4h2a8 8 0 0 1 8 8Z" />
          </svg>
          <span className={`badge ${unread > 0 ? 'on' : ''}`}>{unread > 9 ? '9+' : unread}</span>
        </button>
      )}
      {/* the server has always accepted a skip; there was simply no way to say it */}
      {phase === 'voting' && you.alive && !state.players.find((p) => p.id === you.id)?.hasVoted && (
        <button
          id="skipvote"
          /* the button disappears the moment the vote lands, which is the
             confirmation — hasVoted comes straight back in the room state */
          onClick={() => void send('vote:cast', { target: 'skip' })}
        >
          {t('skip_vote')}
        </button>
      )}
      {dockComposer && <Composer myTurn={myTurn} />}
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

function MicButton() {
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
      className={`hudbtn ${blocked || !supported ? 'off' : mode} ${live ? 'live' : ''}`}
      id="micbtn"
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

/* ================= conversation rail ================= */
function ConvoRail({ open, close, myTurn }: { open: boolean; close: () => void; myTurn: boolean }) {
  const tier = useTier()
  const { state, chat } = useGame()
  const { t } = useT()
  const listRef = useRef<HTMLDivElement>(null)

  /* a round owns its conversation: chat from earlier rounds does not carry over */
  const roundStartTs = useRef(0)
  const seenRound = useRef<number | undefined>(undefined)
  if (state && seenRound.current !== state.round) {
    seenRound.current = state.round
    /* round 0 is the lobby: keep the whole waiting-room conversation, including
       what was said before you joined */
    roundStartTs.current = state.round === 0 ? 0 : Date.now()
  }

  const entries = useMemo(() => {
    if (!state) return []
    /* clues persist across rounds; a divider marks each round's group */
    const clues: Array<
      | { kind: 'clue'; id: string; playerId: string; text: string }
      | { kind: 'round'; id: string; n: number }
    > = []
    let lastRound = 0
    for (const c of state.clues ?? []) {
      if (c.round !== lastRound) {
        lastRound = c.round
        clues.push({ kind: 'round', id: `round-${c.round}`, n: c.round })
      }
      clues.push({ kind: 'clue', id: `clue-${c.round}-${c.playerId}`, playerId: c.playerId, text: c.text })
    }
    const msgs = chat
      .filter((m) => m.playerId !== 'system' && m.ts >= roundStartTs.current)
      .map((m) => ({ kind: 'chat' as const, id: m.id, playerId: m.playerId, text: m.text }))
    return [...clues, ...msgs]
  }, [state?.clues, state?.round, chat, state?.players]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [entries.length])

  if (!state) return null
  const avatarIdx = (pid: string) => state.players.find((p) => p.id === pid)?.avatarIdx ?? 0
  const nameOf = (pid: string) => (pid === state.you.id ? t('you') : (state.players.find((p) => p.id === pid)?.nickname ?? '?'))

  return (
    <aside id="convo" className={open ? 'open' : ''}>
      <div id="convograb" onClick={close} role="button" tabIndex={0} aria-label={t('close')}>
        <i />
      </div>
      <div id="convohead" className="railhead">
        <b>{t('chat_header')}</b>
      </div>
      <div id="convolist" ref={listRef}>
        {entries.map((e) => e.kind === 'round' ? (
          <div key={e.id} className="crounddiv">{t('round_n', { n: e.n })}</div>
        ) : (
          <div
            key={e.id}
            className={`centry ${e.kind === 'clue' ? 'cluecard' : ''} ${e.playerId === state.you.id ? 'me' : ''}`}
            style={{ ['--pc' as string]: agentColor(avatarIdx(e.playerId)) }}
          >
            <div className="cface" dangerouslySetInnerHTML={{ __html: agentSVG(avatarIdx(e.playerId), { coat: false }) }} />
            <div className="cbody">
              <div className="cname" data-clue={e.kind === 'clue' ? t('clue_label') : undefined}>
                {nameOf(e.playerId)}
              </div>
              <div className="ctext">{e.text}</div>
            </div>
          </div>
        ))}
      </div>
      {/* the chat input lives at the rail's foot (proto-v3 #chatrow); during your
          clue turn the clue box takes over in the thumb dock instead */}
      {!myTurn && <Composer myTurn={false} autoFocus={open && tier !== 'wide'} />}
    </aside>
  )
}

/* A card is a modal on the stage, not a child of whatever opened it — nested
   inside the lobby stack its own box became the containing block and clipped it. */
function Modal({ open, dismiss, children }: { open: boolean; dismiss: () => void; children: React.ReactNode }) {
  /* #stage is this component's own ancestor, so it does not exist yet on the
     first render — read it after mount, or the card silently fails to open and
     then ambushes you at whatever state change re-renders next */
  const [host, setHost] = useState<HTMLElement | null>(null)
  useEffect(() => setHost(document.getElementById('stage')), [])
  if (!host) return null
  return createPortal(
    <>
      <div id="cardscrim" className={open ? 'on' : ''} onClick={dismiss} />
      {children}
    </>,
    host,
  )
}

/* ================= character picker: a casting call ================= */
function CastingCall({ close }: { close: () => void }) {
  const { state, send } = useGame()
  const { t } = useT()
  const you = state?.you
  const [idx, setIdx] = useState(() => state?.players.find((p) => p.id === you?.id)?.avatarIdx ?? 0)
  if (!state || !you) return null
  const taken = new Map(state.players.map((p) => [p.avatarIdx, p.id]))
  const owner = taken.get(idx)
  const mine = owner === you.id
  const key = CHARACTERS[idx % CHARACTERS.length].k

  return (
    <div className="modalcard on" id="avacard" role="dialog" aria-label={t('ava_title')}>
      <div className="modalcard-head">
        <div>
          <h3>{t('ava_title')}</h3>
          <div className="sub">{t('ava_sub')}</div>
        </div>
        <button className="modalcard-x" onClick={close} aria-label={t('close')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
            <path d="M5 5l14 14M19 5L5 19" />
          </svg>
        </button>
      </div>
      <div className="modalcard-body">
        <div id="avastage">
          {/* the full figure, lit — you pick a character, not an icon */}
          <div id="avaspot">
            <div className="agent" key={idx} dangerouslySetInnerHTML={{ __html: agentSVG(idx) }} />
          </div>
          <div id="avainfo">
            <h2>{t('char_' + key)}</h2>
            <p>{t('tag_' + key)}</p>
            <button
              id="avapick"
              className={`navbtn ${!owner ? 'go' : ''}`}
              disabled={!!owner}
              onClick={() => {
                if (!mine) void send('lobby:setAvatar', { avatarIdx: idx })
                close()
              }}
            >
              {mine ? t('ava_yours') : owner ? t('ava_taken') : t('ava_pick')}
            </button>
          </div>
        </div>
        <div id="pickgrid">
          {CHARACTERS.map((c, i) => {
            const held = taken.get(i)
            return (
              <button
                key={c.k}
                className={`pickbtn ${i === idx ? 'sel' : ''} ${held === you.id ? 'mine' : held !== undefined ? 'taken' : ''}`}
                onClick={() => setIdx(i)}
                aria-label={t('char_' + c.k)}
                dangerouslySetInnerHTML={{ __html: agentSVG(i) }}
              />
            )
          })}
        </div>
      </div>
    </div>
  )
}

/* ================= how to play (proto-v3, with the step scenes) ================= */
const HOW_STEPS = [1, 2, 3, 4, 5, 6]
/** the six illustrated scenes from the approved prototype; characters use the real rig */
function howScene(n: number, t: ReturnType<typeof useT>['t']): string {
  const agent = (i: number) => agentSVG(i).replace('<svg ', '<svg width="100" height="166" ')
  switch (n) {
    case 1:
      return `<svg viewBox="0 0 300 150">
   <g transform="translate(58 30)"><rect width="72" height="92" rx="7" fill="#F2E7C9"/><text x="36" y="34" text-anchor="middle" font-family="Baloo 2" font-weight="800" font-size="11" fill="#8A7A5E">${t('how_yours')}</text><text x="36" y="60" text-anchor="middle" font-family="Baloo 2" font-weight="800" font-size="16" fill="#241C15">${t('how_w_civ')}</text></g>
   <g transform="translate(140 22) rotate(5)"><rect width="72" height="92" rx="7" fill="#FFD9DD"/><text x="36" y="34" text-anchor="middle" font-family="Baloo 2" font-weight="800" font-size="11" fill="#B26A72">${t('how_diff')}</text><text x="36" y="60" text-anchor="middle" font-family="Baloo 2" font-weight="800" font-size="16" fill="#8A1F2B">${t('how_w_und')}</text></g>
   <g transform="translate(216 32) rotate(12)"><rect width="66" height="86" rx="7" fill="#2A2140" stroke="#B48CFF" stroke-width="2"/><text x="33" y="50" text-anchor="middle" font-family="Baloo 2" font-weight="800" font-size="26" fill="#B48CFF">?</text></g>
  </svg>`
    case 2:
      return `<svg viewBox="0 0 300 150">
   <g transform="translate(30 42) scale(.6)">${agent(2)}</g>
   <g transform="translate(120 30)"><rect width="150" height="46" rx="14" fill="#F2E7C9"/><path d="M18 46 l-8 12 18-4z" fill="#F2E7C9"/><text x="75" y="29" text-anchor="middle" font-family="Nunito" font-weight="800" font-size="13" fill="#241C15">${t('how_clue_sample')}</text></g>
  </svg>`
    case 3:
      return `<svg viewBox="0 0 300 150">
   <g transform="translate(16 52) scale(.55)">${agent(3)}</g>
   <g transform="translate(228 52) scale(.55)">${agent(1)}</g>
   <g transform="translate(88 24)"><rect width="96" height="36" rx="12" fill="#F2E7C9"/><text x="48" y="24" text-anchor="middle" font-family="Nunito" font-weight="800" font-size="13" fill="#241C15">${t('how_sus')}</text></g>
   <g transform="translate(150 74)"><rect width="118" height="36" rx="12" fill="#FFD9DD"/><text x="59" y="24" text-anchor="middle" font-family="Nunito" font-weight="800" font-size="13" fill="#8A1F2B">${t('how_defend')}</text></g>
  </svg>`
    case 4:
      return `<svg viewBox="0 0 300 150">
   <ellipse cx="150" cy="112" rx="86" ry="26" fill="#1A2140" stroke="#2B3765" stroke-width="3"/>
   <g transform="translate(128 30) rotate(-8)"><rect width="44" height="44" rx="7" fill="#6B5232" stroke="#2E2114"/><circle cx="22" cy="22" r="8" fill="rgba(255,196,110,.4)"/></g>
   <path d="M150 84 l0 14" stroke="#FFB454" stroke-width="3" stroke-linecap="round" stroke-dasharray="2 6"/>
  </svg>`
    case 5:
      return `<svg viewBox="0 0 300 150">
   <circle cx="150" cy="66" r="52" fill="rgba(180,140,255,.14)"/>
   <g transform="translate(150 60)"><text text-anchor="middle" font-family="Baloo 2" font-weight="800" font-size="40" fill="#B48CFF">?</text></g>
   <g transform="translate(96 96)"><rect width="108" height="34" rx="9" fill="#0E0A1E" stroke="rgba(180,140,255,.5)" stroke-dasharray="5 4"/><text x="54" y="23" text-anchor="middle" font-family="Baloo 2" font-weight="800" font-size="15" fill="#EDE6FF">${t('how_guess_sample')}</text></g>
  </svg>`
    default:
      return `<svg viewBox="0 0 300 150">
   <g transform="translate(150 76)"><path d="M-26 -34 h52 v14 a26 26 0 0 1 -52 0 z" fill="#FFB454"/><path d="M-26 -30 c-16 0 -16 22 2 24 M26 -30 c16 0 16 22 -2 24" stroke="#FFB454" stroke-width="5" fill="none"/><rect x="-7" y="4" width="14" height="16" fill="#E89A3C"/><rect x="-20" y="20" width="40" height="9" rx="3" fill="#B57427"/></g>
   ${[[-90, -38, '#FF4D5E'], [-58, 22, '#3DDC97'], [66, -30, '#B48CFF'], [96, 18, '#6EC1FF'], [10, -58, '#F2E7C9']]
     .map(([x, y, c], i) => `<rect x="${150 + (x as number)}" y="${66 + (y as number)}" width="8" height="12" rx="2" fill="${c}" transform="rotate(${20 + i * 40} ${150 + (x as number)} ${66 + (y as number)})"/>`)
     .join('')}
  </svg>`
  }
}
function HowToPlay({ close }: { close: () => void }) {
  const { t } = useT()
  const [step, setStep] = useState(0)
  const n = HOW_STEPS[step]
  return (
    <div className="modalcard on" id="howcard" role="dialog" aria-label={t('how_title')}>
      <div className="modalcard-head">
        <div>
          <h3>{t('how_title')}</h3>
          <div className="sub">{t('how_sub')}</div>
        </div>
        <button className="modalcard-x" onClick={close} aria-label={t('close')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
            <path d="M5 5l14 14M19 5L5 19" />
          </svg>
        </button>
      </div>
      <div className="modalcard-body">
        <div className="stepscene">
          <span className="steptag">{t('how_step', { n })}</span>
          <div id="howscene" dangerouslySetInnerHTML={{ __html: howScene(n, t) }} />
        </div>
        <h2 id="howhead">{t(`how_${n}_h`)}</h2>
        <p id="howtext" dangerouslySetInnerHTML={{ __html: t(`how_${n}_p`) }} />
        {n === 1 && (
          <div className="rolegrid">
            {(
              [
                ['🧑‍🌾', t('rg_civ'), t('rg_civ_sub')],
                ['🕵️', t('rg_und'), t('rg_und_sub')],
                ['🎭', t('rg_white'), t('rg_white_sub')],
              ] as const
            ).map(([e, b, d]) => (
              <span className="rolecard" key={b}>
                <span className="remoji">{e}</span>
                <b>{b}</b>
                <span>{d}</span>
              </span>
            ))}
          </div>
        )}
        <div id="hownav">
          <button
            className="navbtn"
            style={step === 0 ? { visibility: 'hidden' } : undefined}
            onClick={() => setStep((v) => Math.max(0, v - 1))}
            aria-label="‹"
          >
            ‹
          </button>
          <div className="dots">
            {HOW_STEPS.map((_, i) => (
              <i key={i} className={i === step ? 'on' : ''} />
            ))}
          </div>
          {step < HOW_STEPS.length - 1 ? (
            <button className="navbtn go" onClick={() => setStep((v) => v + 1)} aria-label="›">
              ›
            </button>
          ) : (
            <button className="navbtn go" onClick={close}>
              {t('how_got')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}


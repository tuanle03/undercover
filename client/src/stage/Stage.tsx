import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Phase, RoomSettings, ThrowItem } from '../../../shared/types'
import { AVATAR_COUNT, MIN_PLAYERS, SETTINGS_LIMITS, WORD_PACKS, PLACES, WEATHER_THEMES } from '../../../shared/types'
import { useGame } from '../game'
import { useT } from '../i18n'
import { useCountdown, usePrevious } from '../hooks'
import { useVoice } from '../voice-context'
import { StageEngine, THROWABLES, CONVO_MODES, type ConvoMode, type StagePlayer } from './engine'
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
  const [worldOpen, setWorldOpen] = useState(false)
  const [soundOn, setSoundOn] = useState(isSoundOn())
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [convoMode, setConvoMode] = useState<ConvoMode>(() => {
    const m = localStorage.getItem('uc_convo')
    return CONVO_MODES.includes(m as ConvoMode) ? (m as ConvoMode) : 'dock'
  })
  const cooldownRef = useRef(0)
  /* below the wide tier the conversation is a bottom sheet, not a rail */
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
        if (st.phase === 'lobby' || st.phase === 'game_over') return
        eng.openRadial(pid)
      },
      onThrow: (target, item) => {
        if (Date.now() < cooldownRef.current) return
        cooldownRef.current = Date.now() + 3000
        void throwItem(target, item)
      },
      onExpress: (key) => void send('express:self', { key }),
    })
    engineRef.current = eng
    const st = stateRef.current
    if (st) {
      eng.setPlayers(mapPlayers(st.players, st.you.id), { arrive: false })
      eng.setEnv(st.place ?? 'meadow')
      eng.setWeather(st.weather ?? 'sunny')
      eng.setPhase(PHASE_CLASS[st.phase])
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
    eng.setPhase(PHASE_CLASS[phase])
    if (phase === 'lobby') {
      /* the lobby-status effect below owns the felt note */
    } else if (phase === 'reveal') {
      eng.clearNote() /* the dossier's own label carries the hint, as in the mockup */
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
      const whiteId = state.lastResult?.eliminatedId
      if (whiteId) eng.enterMrWhite(whiteId)
      eng.tableNote(t('hint_mrwhite'), { ms: 0 })
    } else if (phase === 'game_over') {
      eng.clearNote()
      const winner = state.winner
      const winners =
        state.revealAll
          ?.filter((r) =>
            winner === 'civilian' ? r.role === 'civilian' : winner === 'mrwhite' ? r.role === 'mrwhite' : r.role !== 'civilian',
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

  /* lobby status lives on the felt — the central announcement zone, never a row
     in the lobby stack where it would climb over your character */
  useEffect(() => {
    if (phase !== 'lobby' || !state) return
    const err = state.you.isHost ? startErrorOf(state, t) : null
    const eng = engineRef.current
    if (!eng) return
    if (err) eng.tableNote(err, { ms: 0 })
    else if (state.you.isHost) eng.tableNote(t('all_set'), { ms: 0, kind: 'good' })
    else eng.tableNote(t('hint_lobby'), { ms: 0 })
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
        <button className="roomtag" onClick={shareRoom} style={{ border: 'none' }}>
          <i />
          <span>{t('room_label')}&nbsp;·&nbsp;{state.code}</span>
        </button>
        {phase !== 'lobby' && phase !== 'reveal' && phase !== 'game_over' && (
          <div id="wordchip">
            <span>{t('your_word')}</span>
            <b>{you.role === 'mrwhite' ? t('mrwhite_card') : (you.word ?? '…')}</b>
          </div>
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
          <button className="hudbtn" id="worldbtn" aria-label={t('wp_place')} onClick={() => setWorldOpen((o) => !o)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M3 12h18M12 3c2.6 3 2.6 15 0 18M12 3c-2.6 3-2.6 15 0 18" />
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
      </div>

      <LobbyUi shareRoom={shareRoom} />

      <ActionBar myTurn={myTurn} unread={unread} openChat={() => setSheetOpen(true)} />

      <ConvoRail open={sheetOpen} close={() => setSheetOpen(false)} myTurn={myTurn} />
      <div id="convoscrim" className={sheetOpen ? 'on' : ''} onClick={() => setSheetOpen(false)} />

      <WorldPanel open={worldOpen} close={() => setWorldOpen(false)} convoMode={convoMode} pickConvo={pickConvo} />
    </div>
  )
}

function mapPlayers(players: { id: string; nickname: string; avatarIdx: number; alive: boolean; connected: boolean; ready: boolean; score: number }[], youId: string): StagePlayer[] {
  return players.map((p) => ({
    id: p.id,
    name: p.nickname,
    avatarIdx: p.avatarIdx,
    self: p.id === youId,
    alive: p.alive,
    connected: p.connected,
    ready: p.ready,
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
  const isGuesser = state.you.role === 'mrwhite' && state.lastResult?.eliminatedId === state.you.id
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

/* ================= lobby ================= */
/** Why the host can't ring the bell yet — also shown on the felt, never as an extra row. */
function startErrorOf(
  state: NonNullable<ReturnType<typeof useGame>['state']>,
  t: ReturnType<typeof useT>['t'],
): string | null {
  const { players, settings } = state
  const badMax = Math.floor(players.length / 2)
  const badCount = settings.undercovers + settings.mrWhites
  if (players.length < MIN_PLAYERS) return t('need_min_players', { min: MIN_PLAYERS, n: players.length })
  if (badCount > badMax) return t('too_many_bad_for', { max: badMax, n: players.length })
  const guests = players.filter((p) => !p.isHost)
  if (!guests.every((p) => p.ready)) return `${t('waiting_ready')} (${guests.filter((p) => p.ready).length}/${guests.length})`
  return null
}

/* mockup structure: one small info line + the bell. Nothing else — extra status
   lives on the felt (tablenote), so the stack can never climb over your seat. */
function LobbyUi({ shareRoom }: { shareRoom: () => void }) {
  const { state, send } = useGame()
  const { t } = useT()
  const [picking, setPicking] = useState(false)
  const [howOpen, setHowOpen] = useState(() => {
    try {
      return localStorage.getItem('uc_how_seen') !== '1'
    } catch {
      return false
    }
  })
  /* a card owns the screen while it is open, so the thumb dock stands down */
  const modalOpen = picking || howOpen
  useEffect(() => {
    document.documentElement.dataset.modal = modalOpen ? 'on' : ''
  }, [modalOpen])
  const closeHow = () => {
    setHowOpen(false)
    try {
      localStorage.setItem('uc_how_seen', '1')
    } catch {
      /* private mode: they'll see it again, which is the safe failure */
    }
  }
  if (!state) return null
  const { you, players } = state
  const me = players.find((p) => p.id === you.id)
  const startError = startErrorOf(state, t)
  const link = { color: 'var(--lamp)', fontWeight: 800, fontSize: 13 } as const

  return (
    <div id="lobbyui">
      <Modal open={modalOpen} dismiss={() => (picking ? setPicking(false) : closeHow())}>
        {picking && <CastingCall close={() => setPicking(false)} />}
        {howOpen && <HowToPlay close={closeHow} />}
      </Modal>
      <div id="lobbycount">
        <b id="lc">{players.length}</b>/10 <span>{t('agents_in')}</span>
        {' · '}
        <button style={link} onClick={() => setPicking((v) => !v)}>
          {t('change_avatar_short')}
        </button>
        {' · '}
        <button style={link} onClick={shareRoom}>
          {t('invite')}
        </button>
        {' · '}
        <button style={link} onClick={() => setHowOpen(true)}>
          {t('how_title')}
        </button>
      </div>
      {you.isHost ? (
        <button id="bellwrap" disabled={!!startError} style={startError ? { opacity: 0.6 } : undefined} onClick={() => void send('lobby:start')}>
          <span id="belllabel">{t('ring')}</span>
        </button>
      ) : (
        <button id="bellwrap" onClick={() => void send('lobby:ready', { ready: !me?.ready })}>
          <span id="belllabel" style={me?.ready ? { background: 'linear-gradient(180deg,#3DDC97,#2BAB74)', boxShadow: '0 8px 22px rgba(61,220,151,.4),0 3px 0 #1E7A52' } : undefined}>
            {me?.ready ? t('ready_done') : t('ready_bell')}
          </span>
        </button>
      )}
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

/* ================= action bar ================= */
function ActionBar({ myTurn, unread, openChat }: { myTurn: boolean; unread: number; openChat: () => void }) {
  const { state, send } = useGame()
  const { t } = useT()
  const tier = useTier()
  if (!state) return null
  const you = state.you
  const phase = state.phase
  /* One thumb row. Below the wide tier the composer lives in the chat sheet —
     except on your own turn, when the clue box has to be right there. */
  const dockComposer = tier === 'wide' || myTurn

  return (
    <div id="actionbar">
      <MicPill />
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
      {you.isHost && phase === 'discussion' && (
        <button id="startvote" title={t('start_vote')} onClick={() => void send('game:forceVoting')}>
          <svg viewBox="0 0 24 24">
            <path d="M5 12l5 5L19 7" />
          </svg>
          <span className="svlabel">{t('start_vote')}</span>
        </button>
      )}
      {dockComposer && <Composer myTurn={myTurn} />}
    </div>
  )
}

/* ================= mic pill ================= */
function MicPill() {
  const { state } = useGame()
  const { micOn, setMic, releaseMic, speaking, supported } = useVoice()
  const { t } = useT()
  const [latched, setLatched] = useState(false)
  const [muted, setMuted] = useState(false) /* the mockup's mic-icon tap: hard mute */
  const held = useRef(false)
  const keyHeld = useRef(false)
  const meterRef = useRef<HTMLSpanElement>(null)

  const alive = state?.you.alive ?? false
  const phaseLocked = state?.phase === 'reveal' || state?.phase === 'describing'
  const blocked = !alive || phaseLocked || muted
  const live = micOn && speaking.has(state?.you.id ?? '')

  useEffect(() => {
    if (blocked && latched) setLatched(false)
  }, [blocked, latched])

  /* the level meter dances while you are live */
  useEffect(() => {
    const el = meterRef.current
    if (!el) return
    if (!live) {
      el.querySelectorAll('i').forEach((b) => {
        b.style.height = '4px'
        b.style.background = 'rgba(255,255,255,.18)'
      })
      return
    }
    const int = setInterval(() => {
      el.querySelectorAll('i').forEach((b) => {
        const h = 4 + Math.random() * 14
        b.style.height = h + 'px'
        b.style.background = h > 12 ? '#3DDC97' : 'rgba(61,220,151,.6)'
      })
    }, 110)
    return () => clearInterval(int)
  }, [live])

  const press = () => {
    if (blocked || latched) return
    held.current = true
    setMic(true)
  }
  const release = () => {
    if (!held.current) return
    held.current = false
    if (!latched) setMic(false)
  }
  const toggleLatch = () => {
    if (blocked) return
    const next = !latched
    setLatched(next)
    setMic(next)
  }

  /* hold M to talk — the same push-to-talk as holding the pill */
  useEffect(() => {
    const isTyping = (el: EventTarget | null) => {
      const n = el as HTMLElement | null
      return !!n && (/^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName) || n.isContentEditable)
    }
    const down = (e: KeyboardEvent) => {
      if (e.key !== 'm' && e.key !== 'M') return
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return
      if (blocked || latched || keyHeld.current) return
      e.preventDefault()
      keyHeld.current = true
      setMic(true)
    }
    const up = (e: KeyboardEvent) => {
      if (e.key !== 'm' && e.key !== 'M') return
      stopKey()
    }
    /* a lost keyup (tab switch, alt-tab while held) must never leave the mic open */
    const stopKey = () => {
      if (!keyHeld.current) return
      keyHeld.current = false
      if (!latched) setMic(false)
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', stopKey)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', stopKey)
      stopKey()
    }
  }, [blocked, latched]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!supported) {
    return (
      <div id="micpill" className="muted unavailable" aria-disabled="true" title={t('mic_unavailable_hint')}>
        <span className="micicon">
          <svg viewBox="0 0 24 24">
            <rect x="9" y="3" width="6" height="11" rx="3" />
            <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
            <path d="M4 4l16 16" />
          </svg>
        </span>
        <span className="miclabel">{t('mic_unavailable')}</span>
      </div>
    )
  }

  const label = blocked ? t('mic_muted') : live ? t('mic_live') : latched ? t('mic_open') : t('mic_hold')

  return (
    <div
      id="micpill"
      className={`${live ? 'live' : ''} ${blocked ? 'muted' : ''}`}
      role="button"
      tabIndex={0}
      aria-pressed={micOn}
      aria-label={label}
      title={!alive ? t('mic_dead_hint') : phaseLocked ? t('mic_wait_hint') : t('mic_hold_hint')}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('#miclock')) return
        press()
      }}
      onPointerUp={release}
      onPointerLeave={release}
      onPointerCancel={release}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault()
          press()
        }
      }}
      onKeyUp={(e) => {
        if (e.key === ' ' || e.key === 'Enter') release()
      }}
    >
      <span
        className="micicon"
        title={t('mic_muted')}
        onClick={(e) => {
          e.stopPropagation()
          setMuted((m) => {
            const next = !m
            if (next) {
              releaseMic() /* hard mute hands the device back, not just the track */
              setLatched(false)
            }
            return next
          })
        }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <svg viewBox="0 0 24 24">
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
          <path id="micslash" d="M4 4l16 16" style={{ display: blocked ? 'block' : 'none' }} />
        </svg>
      </span>
      <span className="miclabel">{label}</span>
      <span className="meter" ref={meterRef}>
        <i />
        <i />
        <i />
        <i />
        <i />
      </span>
      <button
        id="miclock"
        className={latched ? 'on' : ''}
        disabled={blocked}
        title={t('mic_handsfree')}
        aria-label={t('mic_handsfree')}
        aria-pressed={latched}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation()
          toggleLatch()
        }}
      >
        🔒
      </button>
    </div>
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
        <span className="roundtag" id="roundlabel">
          {t('round_n', { n: Math.max(state.round, 1) })}
        </span>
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
      {tier !== 'wide' && !myTurn && <Composer myTurn={false} autoFocus={open} />}
    </aside>
  )
}

/* A card is a modal on the stage, not a child of whatever opened it — nested
   inside the lobby stack its own box became the containing block and clipped it. */
function Modal({ open, dismiss, children }: { open: boolean; dismiss: () => void; children: React.ReactNode }) {
  const host = document.getElementById('stage')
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
              className="navbtn go"
              disabled={!!owner && !mine}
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

/* ================= how to play ================= */
const HOW_STEPS = [1, 2, 3, 4, 5, 6]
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
        <span className="steptag">{t('how_step', { n })}</span>
        <h2 id="howhead">{t(`how_${n}_h`)}</h2>
        <p id="howtext" dangerouslySetInnerHTML={{ __html: t(`how_${n}_p`) }} />
        <div id="hownav">
          <button className="navbtn" disabled={step === 0} onClick={() => setStep((v) => Math.max(0, v - 1))} aria-label="‹">
            ‹
          </button>
          <div className="dots">
            {HOW_STEPS.map((_, i) => (
              <i key={i} className={i === step ? 'on' : ''} />
            ))}
          </div>
          {step < HOW_STEPS.length - 1 ? (
            <button className="navbtn" onClick={() => setStep((v) => v + 1)} aria-label="›">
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

/* ================= world panel ================= */
function WorldPanel({
  open,
  close,
  convoMode,
  pickConvo,
}: {
  open: boolean
  close: () => void
  convoMode: ConvoMode
  pickConvo: (m: ConvoMode) => void
}) {
  const { state, send } = useGame()
  const { t } = useT()
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      const tgt = e.target as HTMLElement
      if (ref.current && !ref.current.contains(tgt) && !tgt.closest('#worldbtn')) close()
    }
    addEventListener('pointerdown', onDown, true)
    return () => removeEventListener('pointerdown', onDown, true)
  }, [open, close])

  if (!state) return null
  const isHost = state.you.isHost
  const inLobby = state.phase === 'lobby'
  const canEdit = isHost && inLobby
  const s = state.settings
  const patch = (p: Partial<RoomSettings>) => void send('lobby:updateSettings', p)
  const envSw: Record<string, string> = { office: '#273052', beach: '#FF9A62', cabin: '#6B3B33' }

  const stepper = (key: keyof typeof SETTINGS_LIMITS, label: string, step = 1) => {
    const [lo, hi] = SETTINGS_LIMITS[key]
    const v = s[key] as number
    return (
      <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '2px 0' }}>
        <span style={{ flex: 1, fontFamily: 'var(--disp)', fontWeight: 700, fontSize: 12, color: 'var(--txt-dim)' }}>{label}</span>
        <button className="chip" style={{ padding: '2px 9px' }} disabled={!canEdit || v <= lo} onClick={() => patch({ [key]: Math.max(lo, v - step) })}>
          −
        </button>
        <b style={{ fontFamily: 'var(--disp)', fontSize: 12.5, minWidth: 30, textAlign: 'center' }}>{v}</b>
        <button className="chip" style={{ padding: '2px 9px' }} disabled={!canEdit || v >= hi} onClick={() => patch({ [key]: Math.min(hi, v + step) })}>
          +
        </button>
      </div>
    )
  }

  return (
    <div id="worldpanel" className={open ? 'on' : ''} ref={ref}>
      <h4>{t('wp_place')}</h4>
      <div className="chips" id="envchips">
        {['random', ...PLACES].map((k) => (
          <button
            key={k}
            className={`chip ${(s.place ?? 'random') === k ? 'on' : ''}`}
            disabled={!canEdit}
            onClick={() => patch({ place: k as RoomSettings['place'] })}
          >
            {k !== 'random' && <span className="sw" style={{ background: envSw[k] }} />}
            {t(k === 'random' ? 'random_pick' : `place_${k}`)}
          </button>
        ))}
      </div>
      <h4>{t('wp_weather')}</h4>
      <div className="chips" id="wxchips">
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
      <h4>{t('wp_convo')}</h4>
      <div className="chips" id="convochips">
        {CONVO_MODES.map((k) => (
          <button key={k} className={`chip ${k === convoMode ? 'on' : ''}`} onClick={() => pickConvo(k)}>
            {t(`convo_${k}`)}
          </button>
        ))}
      </div>
      {canEdit && (
        <>
          <h4>{t('wp_settings')}</h4>
          {stepper('undercovers', t('set_undercover'))}
          {stepper('mrWhites', t('set_mrwhite'))}
          {stepper('describeSecs', t('set_describe'), 10)}
          {stepper('discussionSecs', t('set_discussion'), 30)}
          {stepper('votingSecs', t('set_voting'), 15)}
          {stepper('guessSecs', t('set_guess'), 5)}
          <div className="chips" style={{ marginTop: 8 }}>
            {WORD_PACKS.map((wp) => (
              <button key={wp} className={`chip ${s.wordPack === wp ? 'on' : ''}`} onClick={() => patch({ wordPack: wp })}>
                {t(`pack_${wp}`)}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

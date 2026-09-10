import { useEffect, useMemo, useRef, useState } from 'react'
import type { RoomSettings } from '../../../shared/types'
import { DEFAULT_SETTINGS, MIN_PLAYERS, SETTINGS_LIMITS, WORD_PACKS, PLACES, WEATHER_THEMES, maxUndercoversFor } from '../../../shared/types'
import { useGame } from '../game'
import { useT } from '../i18n'
import { agentSVG, agentColor } from './rig'
import { Composer, useTier } from './Dock'
import { settingsSummary, railTabsFor, nextRailTab, type RailTab } from './hud-format'

/* ================= conversation rail ================= */
export function ConvoRail({ open, close, myTurn }: { open: boolean; close: () => void; myTurn: boolean }) {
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

  const clueEntries = useMemo(() => {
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
    return clues
  }, [state?.clues, state?.round])

  const chatEntries = useMemo(() => {
    if (!state) return []
    return chat
      .filter((m) => m.playerId !== 'system' && m.ts >= roundStartTs.current)
      .map((m) => ({ kind: 'chat' as const, id: m.id, playerId: m.playerId, text: m.text }))
  }, [chat, state?.round]) // eslint-disable-line react-hooks/exhaustive-deps

  const [tab, setTab] = useState<RailTab>(() => railTabsFor(state?.phase ?? 'lobby')[0])
  const prevPhase = useRef(state?.phase)
  useEffect(() => {
    if (!state) return
    setTab((cur) => nextRailTab(prevPhase.current, state.phase, cur))
    prevPhase.current = state.phase
  }, [state?.phase])

  const visibleLen = tab === 'clues' ? clueEntries.length : tab === 'chat' ? chatEntries.length : 0
  useEffect(() => {
    if (tab !== 'clues' && tab !== 'chat') return
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [tab, visibleLen])

  if (!state) return null
  const avatarIdx = (pid: string) => state.players.find((p) => p.id === pid)?.avatarIdx ?? 0
  const nameOf = (pid: string) => (pid === state.you.id ? t('you') : (state.players.find((p) => p.id === pid)?.nickname ?? '?'))

  const tabs = railTabsFor(state.phase)
  const unreadDot = null

  return (
    <aside id="convo" className={open ? 'open' : ''}>
      <div id="convograb" onClick={close} role="button" tabIndex={0} aria-label={t('close')}>
        <i />
      </div>
      <div className="rail-tabs" role="tablist">
        {tabs.map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {t(`rail_${k}`)}{k === 'chat' && unreadDot}
          </button>
        ))}
      </div>
      <div className="rail-body" ref={listRef}>
        {tab === 'clues' && (clueEntries.length === 0 ? <p className="u-dim">{t('rail_no_clues')}</p> : clueEntries.map((e) => e.kind === 'round' ? (
          <div key={e.id} className="crounddiv">{t('round_n', { n: e.n })}</div>
        ) : (
          <div
            key={e.id}
            className={`centry cluecard ${e.playerId === state.you.id ? 'me' : ''}`}
            style={{ ['--pc' as string]: agentColor(avatarIdx(e.playerId)) }}
          >
            <div className="cface" dangerouslySetInnerHTML={{ __html: agentSVG(avatarIdx(e.playerId), { coat: false }) }} />
            <div className="cbody">
              <div className="cname" data-clue={t('clue_label')}>
                {nameOf(e.playerId)}
              </div>
              <div className="ctext">{e.text}</div>
            </div>
          </div>
        )))}

        {tab === 'chat' && (chatEntries.length === 0 ? <p className="u-dim">{t('rail_no_chat')}</p> : chatEntries.map((e) => (
          <div
            key={e.id}
            className={`centry ${e.playerId === state.you.id ? 'me' : ''}`}
            style={{ ['--pc' as string]: agentColor(avatarIdx(e.playerId)) }}
          >
            <div className="cface" dangerouslySetInnerHTML={{ __html: agentSVG(avatarIdx(e.playerId), { coat: false }) }} />
            <div className="cbody">
              <div className="cname">{nameOf(e.playerId)}</div>
              <div className="ctext">{e.text}</div>
            </div>
          </div>
        )))}

        {tab === 'players' && state.players.map((p) => (
          <div key={p.id} className="player-row">
            <span className="face" dangerouslySetInnerHTML={{ __html: agentSVG(p.avatarIdx, { coat: false }) }} />
            <span>{p.id === state.you.id ? t('you') : p.nickname}</span>
            {p.isHost && <span className="rolechip" style={{ height: 22, fontSize: 11 }}>{t('host')}</span>}
            {state.phase === 'lobby'
              ? <span className={`st ${p.ready || p.isHost ? '' : 'wait'}`}>{p.isHost ? '—' : t(p.ready ? 'ready_label' : 'not_ready')}</span>
              : <span className={`st ${p.alive ? '' : 'out'}`}>{p.alive ? '' : t('eliminated')} <span className="pts">{p.score}</span></span>}
          </div>
        ))}

        {/* the host edits in place; everyone else reads the rules of the coming
            match at a glance, which is what a guest actually wants here */}
        {tab === 'settings' && (state.you.isHost && state.phase === 'lobby' ? <SetupForm /> : (
          <>
            <div className="set-summary">
              {settingsSummary(state.settings, t).map((r) => <div key={r.k}><span className="k">{r.k}</span><span className="v">{r.v}</span></div>)}
            </div>
            <p className="hostnote">{t('setup_sub_guest', { host: state.players.find((p) => p.isHost)?.nickname ?? '?' })}</p>
          </>
        ))}
      </div>
      {/* the chat input lives at the rail's foot (proto-v3 #chatrow); during your
          clue turn the clue box takes over in the thumb dock instead */}
      {!myTurn && tab === 'chat' && <Composer myTurn={false} autoFocus={open && tier !== 'wide'} />}
    </aside>
  )
}

/* ================= room setup, inline in the rail's settings tab =================
   Was a centred modal that covered the scene; the controls are the same and the
   `lobby:updateSettings` payloads are unchanged. Only the host in the lobby ever
   renders it, so nothing here needs a disabled-for-guests branch. */
function SetupForm() {
  const { state, send } = useGame()
  const { t } = useT()
  const [timersOpen, setTimersOpen] = useState(false)
  if (!state) return null
  const { players, settings: s } = state
  const badMax = maxUndercoversFor(Math.max(players.length, MIN_PLAYERS), s.mrWhites)
  const patch = (p: Partial<RoomSettings>) => void send('lobby:updateSettings', p)

  const step = (key: keyof typeof SETTINGS_LIMITS, val: number, inc: number, suffix = '') => {
    const [lo, hi] = SETTINGS_LIMITS[key]
    return (
      <div className="step">
        <button disabled={val <= lo} onClick={() => patch({ [key]: Math.max(lo, val - inc) })}>−</button>
        <b>
          {val}
          {suffix}
        </b>
        <button disabled={val >= hi} onClick={() => patch({ [key]: Math.min(hi, val + inc) })}>+</button>
      </div>
    )
  }

  return (
    <div className="setupform">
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
      <div className={`rolewarn ${s.undercovers > badMax ? 'on' : ''}`}>{t('role_warn', { max: badMax, n: Math.max(players.length, MIN_PLAYERS) })}</div>
      <div className="chips">
        <button className={`chip ${s.whiteNeverFirst ? 'on' : ''}`} disabled={s.mrWhites === 0} onClick={() => patch({ whiteNeverFirst: !s.whiteNeverFirst })}>
          {t('set_white_not_first')}
        </button>
      </div>
      <h4>{t('sec_words')}</h4>
      <div className="chips">
        {WORD_PACKS.map((wp) => (
          <button key={wp} className={`chip ${s.wordPack === wp ? 'on' : ''}`} onClick={() => patch({ wordPack: wp })}>
            {t(`pack_${wp}`)}
          </button>
        ))}
      </div>
      <h4>{t('sec_world')}</h4>
      <div className="chips" style={{ marginBottom: 8 }}>
        {['random', ...PLACES].map((k) => (
          <button key={k} className={`chip ${(s.place ?? 'random') === k ? 'on' : ''}`} onClick={() => patch({ place: k as RoomSettings['place'] })}>
            {t(k === 'random' ? 'random_pick' : `place_${k}`)}
          </button>
        ))}
      </div>
      <div className="chips">
        {['random', ...WEATHER_THEMES].map((k) => (
          <button key={k} className={`chip ${(s.weather ?? 'random') === k ? 'on' : ''}`} onClick={() => patch({ weather: k as RoomSettings['weather'] })}>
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
      <div className="setupform-foot">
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
        <span className="hostnote">{t('foot_host')}</span>
      </div>
    </div>
  )
}

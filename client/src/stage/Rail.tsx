import { useEffect, useMemo, useRef, useState } from 'react'
import { useGame } from '../game'
import { useT } from '../i18n'
import { agentSVG, agentColor } from './rig'
import { Composer, useTier } from './Dock'
import { settingsSummary } from './hud-format'

/* ================= conversation rail ================= */
export function ConvoRail({ open, close, myTurn, openSetup }: { open: boolean; close: () => void; myTurn: boolean; openSetup: () => void }) {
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

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [clueEntries.length, chatEntries.length])

  const [tab, setTab] = useState<'players' | 'settings' | 'chat' | 'clues'>(state?.phase === 'lobby' || !state ? 'players' : 'clues')
  const prevPhase = useRef(state?.phase)
  useEffect(() => {
    if (!state) return
    const wasLobby = prevPhase.current === 'lobby'
    const isLobby = state.phase === 'lobby'
    if (wasLobby && !isLobby) setTab('clues')
    else if (!wasLobby && isLobby) setTab('players')
    prevPhase.current = state.phase
  }, [state?.phase])

  if (!state) return null
  const avatarIdx = (pid: string) => state.players.find((p) => p.id === pid)?.avatarIdx ?? 0
  const nameOf = (pid: string) => (pid === state.you.id ? t('you') : (state.players.find((p) => p.id === pid)?.nickname ?? '?'))

  const tabs = state.phase === 'lobby' ? (['players', 'settings', 'chat'] as const) : (['clues', 'chat', 'players'] as const)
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

        {tab === 'settings' && (
          <>
            <div className="set-summary">
              {settingsSummary(state.settings, t).map((r) => <div key={r.k}><span className="k">{r.k}</span><span className="v">{r.v}</span></div>)}
            </div>
            {state.you.isHost && <button className="btn sm" onClick={openSetup}>{t('edit_settings')}</button>}
          </>
        )}
      </div>
      {/* the chat input lives at the rail's foot (proto-v3 #chatrow); during your
          clue turn the clue box takes over in the thumb dock instead */}
      {!myTurn && tab === 'chat' && <Composer myTurn={false} autoFocus={open && tier !== 'wide'} />}
    </aside>
  )
}

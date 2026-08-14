import { useEffect, useMemo, useRef, useState } from 'react'
import { THROW_EMOJI, THROW_ITEMS, type ThrowItem } from '../../../shared/types'
import { useGame } from '../game'
import { AgentFace } from './AgentSvg'
import { chime } from '../sound'
import { useVoice } from '../voice-context'
import Character from './Character'
import { seatOf } from './seats'
import ThrowLayer, { SPLAT_MS, THROW_COOLDOWN_MS, THROW_FLIGHT_MS } from './ThrowLayer'
import WeatherLayer from './WeatherLayer'
import { useT, renderSysMessage } from '../i18n'

export default function OfficeScene() {
  const { state, chat, typing, lastChatByPlayer, throws, throwItem, send } = useGame()
  const { t } = useT()
  const { speaking, peerState } = useVoice()
  const [systemToast, setSystemToast] = useState<string | null>(null)
  const lastSystem = useMemo(() => {
    for (let i = chat.length - 1; i >= 0; i--) {
      if (chat[i].playerId === 'system') return chat[i]
    }
    return undefined
  }, [chat])

  const [hits, setHits] = useState<Record<string, { item: ThrowItem; key: number }>>({})
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const [cooldownUntil, setCooldownUntil] = useState(0)
  const handled = useRef(new Set<number>())
  const pressTimer = useRef<number | undefined>(undefined)
  const longPressed = useRef(false)

  const [selected, setSelected] = useState<string | null>(null)
  const [voted, setVoted] = useState<string | null>(null)

  useEffect(() => {
    if (state?.phase !== 'voting') {
      setSelected(null)
      setVoted(null)
    }
  }, [state?.phase])

  const castVote = (target: string) => {
    void send('vote:cast', { target }).then(
      () => {
        setVoted(target)
        chime()
        setSelected(null)
      },
      () => {},
    )
  }

  const seatIndexOf = (playerId: string) =>
    Math.max(0, state?.players.findIndex((p) => p.id === playerId) ?? 0)

  useEffect(() => {
    for (const t of throws) {
      if (handled.current.has(t.key)) continue
      handled.current.add(t.key)
      window.setTimeout(() => {
        setHits((h) => ({ ...h, [t.targetId]: { item: t.item, key: t.key } }))
        window.setTimeout(() => {
          setHits((h) => (h[t.targetId]?.key === t.key ? (({ [t.targetId]: _drop, ...rest }) => rest)(h) : h))
        }, SPLAT_MS)
      }, THROW_FLIGHT_MS)
    }
  }, [throws])

  const openMenu = (playerId: string) => {
    if (playerId === state?.you.id) return
    setMenuFor(playerId)
  }

  const onPointerDown = (playerId: string) => {
    longPressed.current = false
    pressTimer.current = window.setTimeout(() => {
      longPressed.current = true
      openMenu(playerId)
    }, 450)
  }
  const onPointerUp = () => clearTimeout(pressTimer.current)

  const doThrow = async (item: ThrowItem) => {
    if (!menuFor || Date.now() < cooldownUntil) return
    setMenuFor(null)
    const ok = await throwItem(menuFor, item)
    if (ok) setCooldownUntil(Date.now() + THROW_COOLDOWN_MS)
  }

  useEffect(() => {
    if (!lastSystem || Date.now() - lastSystem.ts >= 3000) {
      setSystemToast(null)
      return
    }
    setSystemToast(renderSysMessage(t, lastSystem))
    const timer = setTimeout(() => setSystemToast(null), 3000)
    return () => clearTimeout(timer)
  }, [lastSystem?.id])

  if (!state) return null
  return (
    <div className={`scene ${state.weather ? `scene-${state.weather}` : ''}`}>
      <WeatherLayer theme={state.weather} />
      <div className="scene-room">
        <div className="scene-window">
          <span className="scene-moon" />
          <span className="scene-city" />
        </div>
        <div className="scene-garland" aria-hidden>
          {Array.from({ length: 7 }, (_, i) => <i key={i} />)}
        </div>
        <div className="scene-board">{t('round_n', { n: state.round })}</div>
        <div className="scene-plant">🪴</div>
        <div className="scene-desk scene-desk-back" />
        <div className="scene-desk scene-desk-front" />
        {state.phase === 'describing' && state.turnOrder?.[state.turnIndex ?? 0] && (
          <div
            className="lamp-spot"
            style={{
              left: `${seatOf(seatIndexOf(state.turnOrder[state.turnIndex ?? 0])).x}%`,
              top: `${seatOf(seatIndexOf(state.turnOrder[state.turnIndex ?? 0])).y - 16}%`,
            }}
          />
        )}
      </div>
      {state.players.map((p, i) => (
        <Character
          key={p.id}
          player={p}
          seatIndex={i}
          isYou={p.id === state.you.id}
          phase={state.phase}
          bubble={lastChatByPlayer[p.id]}
          isTyping={typing.includes(p.id)}
          hit={hits[p.id]?.item}
          selected={selected === p.id || voted === p.id}
          speaking={speaking.has(p.id)}
          voiceTrouble={peerState[p.id] === 'failed'}
          describing={state.phase === 'describing' && state.turnOrder?.[state.turnIndex ?? 0] === p.id}
          description={state.phase === 'describing' ? state.descriptions?.[p.id] : undefined}
          onPointerDown={() => onPointerDown(p.id)}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerLeave={onPointerUp}
          onClick={() => {
            if (longPressed.current) return
            if (state.phase === 'voting') {
              if (!state.you.alive || !p.alive || p.id === state.you.id) return
              setSelected((s) => (s === p.id ? null : p.id))
            } else {
              openMenu(p.id)
            }
          }}
        />
      ))}
      <ThrowLayer throws={throws} seatIndexOf={seatIndexOf} />
      {menuFor && (
        <div
          className="throw-menu"
          style={{ left: `${seatOf(seatIndexOf(menuFor)).x}%`, top: `${seatOf(seatIndexOf(menuFor)).y - 22}%` }}
        >
          {THROW_ITEMS.map((item) => (
            <button
              key={item}
              className="throw-pick"
              disabled={Date.now() < cooldownUntil}
              onClick={() => doThrow(item)}
            >
              {THROW_EMOJI[item]}
            </button>
          ))}
          <button className="throw-pick close" onClick={() => setMenuFor(null)}>✕</button>
        </div>
      )}
      {state.phase === 'describing' && state.turnOrder && (
        <div className="turn-strip">
          {state.turnOrder.map((pid, i) => {
            const p = state.players.find((x) => x.id === pid)
            const done = state.descriptions?.[pid] !== undefined
            const isCurrent = i === (state.turnIndex ?? 0)
            return (
              <span key={pid} className={`turn-chip ${isCurrent ? 'current' : ''} ${done ? 'done' : ''}`}>
                {p ? <AgentFace idx={p.avatarIdx} size={20} /> : '❔'}
                {done ? '✓' : ''}
              </span>
            )
          })}
        </div>
      )}
      {systemToast && <div className="scene-toast">{systemToast}</div>}
      {state.phase === 'voting' && state.you.alive && (
        <div className="vote-bar">
          {selected ? (
            <button className="btn btn-primary" onClick={() => castVote(selected)}>
              {t('vote_confirm', { name: state.players.find((p) => p.id === selected)?.nickname ?? '?' })}
            </button>
          ) : (
            <span className="muted">{voted ? t('vote_changed_hint') : t('vote_tap_hint')}</span>
          )}
          <button className="btn" onClick={() => castVote('skip')}>{t('vote_skip')}</button>
        </div>
      )}
    </div>
  )
}

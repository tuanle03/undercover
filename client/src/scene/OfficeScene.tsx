import { useEffect, useMemo, useRef, useState } from 'react'
import { THROW_EMOJI, THROW_ITEMS, type ThrowItem } from '../../../shared/types'
import { useGame } from '../game'
import { chime } from '../sound'
import { useVoice } from '../voice-context'
import Character from './Character'
import { seatsFor, type Seat } from './seats'
import ThrowLayer, { SPLAT_MS, THROW_COOLDOWN_MS, THROW_FLIGHT_MS } from './ThrowLayer'
import WeatherLayer from './WeatherLayer'
import Scoreboard from './Scoreboard'
import TableNote from './TableNote'
import { useT } from '../i18n'

/** Rig is 64x84 at scale 1; the spotlight is sized from the drawn body. */
const RIG_W = 110

export default function OfficeScene({ aiming, onAimed }: { aiming: ThrowItem | null; onAimed: () => void }) {
  const { state, typing, lastChatByPlayer, throws, throwItem, send } = useGame()
  const { t } = useT()
  const { speaking, peerState } = useVoice()

  const [hits, setHits] = useState<Record<string, { item: ThrowItem; key: number }>>({})
  const [cooldownUntil, setCooldownUntil] = useState(0)
  const handled = useRef(new Set<number>())

  const [selected, setSelected] = useState<string | null>(null)
  const [voted, setVoted] = useState<string | null>(null)
  const [sbOpen, setSbOpen] = useState(false)

  useEffect(() => {
    if (state?.phase !== 'voting') {
      setSelected(null)
      setVoted(null)
    }
  }, [state?.phase])

  useEffect(() => setSbOpen(false), [state?.phase])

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

  useEffect(() => {
    for (const th of throws) {
      if (handled.current.has(th.key)) continue
      handled.current.add(th.key)
      window.setTimeout(() => {
        setHits((h) => ({ ...h, [th.targetId]: { item: th.item, key: th.key } }))
        window.setTimeout(() => {
          setHits((h) => (h[th.targetId]?.key === th.key ? (({ [th.targetId]: _drop, ...rest }) => rest)(h) : h))
        }, SPLAT_MS)
      }, THROW_FLIGHT_MS)
    }
  }, [throws])

  const players = state?.players ?? []
  const youId = state?.you.id ?? ''
  const seats = useMemo(
    () => seatsFor(players.map((p) => p.id), youId),
    [players.map((p) => p.id).join(','), youId],
  )
  const seatOfId = (id: string): Seat => seats[id] ?? { x: 50, y: 60, scale: 1 }

  // whoever currently holds the floor: the describing player, else nobody
  const speakerId =
    state?.phase === 'describing' ? state.turnOrder?.[state.turnIndex ?? 0] : undefined
  const speakerSeat = speakerId ? seatOfId(speakerId) : undefined

  const doThrow = async (targetId: string) => {
    if (!aiming || Date.now() < cooldownUntil) return
    const ok = await throwItem(targetId, aiming)
    onAimed()
    if (ok) setCooldownUntil(Date.now() + THROW_COOLDOWN_MS)
  }

  if (!state) return null

  const place = state.place ?? 'office'
  const spotStyle = speakerSeat
    ? ({
        ['--spot-x' as string]: `${speakerSeat.x}%`,
        ['--spot-y' as string]: `${speakerSeat.y - 6}%`,
        ['--spot-pool-y' as string]: `${speakerSeat.y - 1}%`,
        ['--spot-rx' as string]: `${Math.round(RIG_W * speakerSeat.scale * 0.5)}px`,
        ['--spot-ry' as string]: `${Math.round(RIG_W * speakerSeat.scale * 0.62)}px`,
        ['--spot-w' as string]: `${Math.round(RIG_W * speakerSeat.scale * 1.4)}px`,
      } as React.CSSProperties)
    : undefined

  const sceneCls = [
    'scene',
    `scene-${place}`,
    state.weather ? `scene-${state.weather}` : '',
    speakerSeat ? 'spot-on' : '',
    aiming ? 'aiming' : '',
    state.phase === 'voting' ? 'is-voting' : '',
    sbOpen ? 'sb-open' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={sceneCls} style={spotStyle}>
      <div className="scene-room">
        <div className="scene-wall" />
        <div className="scene-window">
          <span className="scene-celestial" />
          <span className="scene-horizon" />
          <span className="scene-citylights" />
          <span className="scene-glassfx" />
          <span className="scene-mullion-v" />
          <span className="scene-mullion-h" />
        </div>
        <div className="scene-clock">
          <i className="h" />
          <i className="m" />
        </div>
        <Scoreboard open={sbOpen} onToggle={() => setSbOpen((o) => !o)} />
        <div className="scene-wainscot" />
        <div className="scene-garland" aria-hidden>
          {Array.from({ length: 7 }, (_, i) => (
            <i key={i} />
          ))}
        </div>
        <div className="scene-lamp">
          <div className="scene-lamp-swing">
            <div className="scene-cord" />
            <div className="scene-shade">
              <span className="scene-bulb" />
            </div>
          </div>
        </div>
        <div className="scene-pool" />
        <div className="scene-table">
          <div className="table-rim" />
          <div className="table-felt" />
          <div className="table-glow" />
          <div className="table-tray" />
        </div>
      </div>

      <div className="scene-sunshaft" />
      <div className="scene-fogbank" />
      <div className="scene-envtint" />
      <WeatherLayer theme={state.weather} />
      <div className="spot-dim" />
      <div className="spot-shaft" />
      <div className="spot-pool" />

      {players.map((p) => (
        <Character
          key={p.id}
          player={p}
          seat={seatOfId(p.id)}
          isYou={p.id === state.you.id}
          phase={state.phase}
          bubble={lastChatByPlayer[p.id]}
          isTyping={typing.includes(p.id)}
          hit={hits[p.id]?.item}
          selected={selected === p.id || voted === p.id}
          speaking={speaking.has(p.id)}
          voiceTrouble={peerState[p.id] === 'failed'}
          describing={speakerId === p.id}
          description={state.phase === 'describing' ? state.descriptions?.[p.id] : undefined}
          lookAtX={speakerSeat && speakerId !== p.id ? speakerSeat.x : undefined}
          onClick={() => {
            if (!p.alive) return
            if (aiming) {
              if (p.id === state.you.id) return
              void doThrow(p.id)
              return
            }
            if (state.phase === 'voting') {
              if (!state.you.alive || p.id === state.you.id) return
              setSelected((s) => (s === p.id ? null : p.id))
            }
          }}
        />
      ))}

      <ThrowLayer throws={throws} seatOf={seatOfId} />
      <TableNote />

      {sbOpen && <button className="sb-scrim" aria-label={t('close')} onClick={() => setSbOpen(false)} />}

      {state.phase === 'voting' && state.you.alive && (
        <div className="vote-bar">
          {selected ? (
            <button className="btn btn-primary" onClick={() => castVote(selected)}>
              {t('vote_confirm', { name: players.find((p) => p.id === selected)?.nickname ?? '?' })}
            </button>
          ) : (
            <span className="muted">{voted ? t('vote_changed_hint') : t('vote_tap_hint')}</span>
          )}
          <button className="btn" onClick={() => castVote('skip')}>
            {t('vote_skip')}
          </button>
        </div>
      )}
    </div>
  )
}

export { THROW_ITEMS, THROW_EMOJI }

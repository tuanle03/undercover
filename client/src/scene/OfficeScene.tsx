import { useEffect, useMemo, useRef, useState } from 'react'
import { THROW_EMOJI, THROW_ITEMS, type ThrowItem } from '../../../shared/types'
import { useGame } from '../game'
import { chime } from '../sound'
import { useVoice } from '../voice-context'
import Character from './Character'
import { seatsFor, type Seat, type SceneBox } from './seats'
import ThrowLayer, { SPLAT_MS, THROW_COOLDOWN_MS, THROW_FLIGHT_MS } from './ThrowLayer'
import WeatherLayer from './WeatherLayer'
import Scoreboard from './Scoreboard'
import TableNote from './TableNote'
import WallProps from './WallProps'
import { useT } from '../i18n'

/** Fixed star field on the night wall — placed, not random, so it never jitters. */
const STARS: [number, number, number][] = [
  [36, 6, 0],
  [56, 11, 0.8],
  [66, 5, 1.6],
  [30, 16, 2.2],
]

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

  // the ring is laid out against the measured room, exactly as the mockup does:
  // its radius is capped in pixels, which a percentage-only layout cannot express
  const roomRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<SceneBox>({ w: 1200, h: 700, phone: false })
  useEffect(() => {
    const el = roomRef.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect()
      if (r.width > 0) setBox({ w: r.width, h: r.height, phone: r.width < 1000 })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const seats = useMemo(
    () => seatsFor(players.map((p) => p.id), youId, box),
    [players.map((p) => p.id).join(','), youId, box.w, box.h, box.phone],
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
    <div className={sceneCls} style={spotStyle} ref={roomRef}>
      <div className="scene-room">
        <div className="scene-wall" />
        {STARS.map((s, i) => (
          <span key={i} className="scene-star" style={{ left: `${s[0]}%`, top: `${s[1]}%`, animationDelay: `${s[2]}s` }} />
        ))}
        <div className="scene-window">
          <span className="scene-celestial" />
          <span className="scene-horizon" />
          <span className="scene-citylights" />
          <span className="scene-glassfx" />
          <span className="scene-mullion-v" />
          <span className="scene-mullion-h" />
        </div>
        <WallProps place={place} />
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
        <div className="scene-cone" />
        <div className="scene-pool" />
        <div className="scene-table">
          <div className="table-rim" />
          <div className="table-felt" />
          <div className="table-glow" />
          <span className="table-scatter" style={{ left: '23%', top: '40%', width: 34, height: 24, transform: 'rotate(-9deg)' }} />
          <span className="table-scatter" style={{ left: '70%', top: '52%', width: 28, height: 20, transform: 'rotate(14deg)' }} />
          <span
            className="table-scatter note"
            style={{ left: '31%', top: '64%', width: 30, height: 22, transform: 'rotate(4deg)' }}
          />
          <div className="table-tray">
            <span className="tray-label">{t('vote_tray')}</span>
          </div>
        </div>
      </div>

      <div className="scene-sunshaft" />
      <div className="scene-fogbank" />
      <div className="scene-envtint" />
      <WeatherLayer theme={state.weather} />
      <div className="scene-blackout" />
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

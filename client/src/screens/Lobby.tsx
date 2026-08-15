import { useEffect, useRef, useState } from 'react'
import { MAX_PLAYERS } from '../../../shared/types'
import { AVATAR_COUNT, MIN_PLAYERS, SETTINGS_LIMITS, WEATHER_THEMES, WORD_PACKS, type RoomSettings } from '../../../shared/types'
import { useGame } from '../game'
import { AgentFace } from '../scene/AgentSvg'
import SettingRow from '../components/SettingRow'
import { useT } from '../i18n'
import { useVoice } from '../voice-context'

export default function Lobby() {
  const { state, send, leave } = useGame()
  const { micOn, toggleMic, supported } = useVoice()
  const { t } = useT()
  const [copied, setCopied] = useState(false)
  const [pickingAvatar, setPickingAvatar] = useState(false)
  const [toasts, setToasts] = useState<{ id: number; text: string }[]>([])
  const prevRoster = useRef<Map<string, string> | null>(null)
  const roster = state?.players ?? []
  useEffect(() => {
    const cur = new Map(roster.map((p) => [p.id, p.nickname]))
    const prev = prevRoster.current
    prevRoster.current = cur
    if (!prev) return
    const push = (text: string) => {
      const id = Date.now() + Math.random()
      setToasts((ts) => [...ts.slice(-2), { id, text }])
      setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), 2400)
    }
    for (const [id, nick] of cur) if (!prev.has(id)) push(t('lobby_joined', { name: nick }))
    for (const [id, nick] of prev) if (!cur.has(id)) push(t('lobby_left', { name: nick }))
  }, [roster]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!state) return null
  const { you, players, settings, code } = state
  const me = players.find((p) => p.id === you.id)
  const allReady = players.every((p) => p.ready)
  const badMax = Math.floor(players.length / 2)
  const badCount = settings.undercovers + settings.mrWhites
  const startError =
    players.length < MIN_PLAYERS
      ? t('need_min_players', { min: MIN_PLAYERS, n: players.length })
      : badCount > badMax
        ? t('too_many_bad_for', { max: badMax, n: players.length })
        : !allReady
          ? t('waiting_ready')
          : null

  const share = async () => {
    const url = `${location.origin}/r/${code}`
    if (navigator.share) {
      await navigator.share({ title: 'Undercover', text: t('share_text'), url }).catch(() => {})
    } else {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }
  }

  const patch = (k: keyof RoomSettings) => (v: number) => void send('lobby:updateSettings', { [k]: v })
  const lim = SETTINGS_LIMITS

  return (
    <div className="screen">
      <div className="lobby-toasts">
        {toasts.map((x) => <div key={x.id} className="lobby-toast">{x.text}</div>)}
      </div>
      <div className="card" style={{ textAlign: 'center' }}>
        <p className="muted">{t('room_code')}</p>
        <button className="btn" style={{ fontSize: 32, letterSpacing: 10, width: '100%' }} onClick={share}>
          {copied ? t('copied') : code}
        </button>
      </div>

      <div className="card">
        <p className="muted" style={{ marginBottom: 8 }}>{t('players_n', { n: players.length })}</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 10 }}>
          {players.map((p) => (
            <div key={p.id} className="lobby-cell" style={{ opacity: p.connected ? 1 : 0.4 }}>
              <button
                className={`avatar ${p.ready ? 'ready-pop' : ''} ${p.id === you.id ? 'avatar-mine' : ''}`}
                style={{ margin: '0 auto', border: 0 }}
                disabled={p.id !== you.id}
                onClick={() => setPickingAvatar((v) => !v)}
              >
                <AgentFace idx={p.avatarIdx} size={38} />
              </button>
              {p.micOn && <span style={{ fontSize: 11 }}>🎙️</span>}
              <p style={{ fontSize: 12, marginTop: 4 }}>
                {p.isHost && '👑'}{p.nickname}
              </p>
            </div>
          ))}
          {players.length < MAX_PLAYERS && (
            <button className="lobby-invite" onClick={share} aria-label={t('room_code')}>+</button>
          )}
        </div>
        {pickingAvatar ? (
          <div className="avatar-picker">
            {Array.from({ length: AVATAR_COUNT }, (_, i) => {
              const owner = players.find((p) => p.avatarIdx === i)
              const mine = owner?.id === you.id
              return (
                <button
                  key={i}
                  className={`avatar ${mine ? 'avatar-mine' : ''}`}
                  style={{ border: 0, opacity: owner && !mine ? 0.3 : 1 }}
                  disabled={!!owner && !mine}
                  onClick={() => {
                    if (!mine) void send('lobby:setAvatar', { avatarIdx: i })
                    setPickingAvatar(false)
                  }}
                >
                  <AgentFace idx={i} size={34} />
                </button>
              )
            })}
          </div>
        ) : (
          <p className="muted" style={{ fontSize: 11, marginTop: 8, textAlign: 'center' }}>{t('change_avatar')}</p>
        )}
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <p className="muted">{t('settings')} {you.isHost ? '' : t('settings_host_only')}</p>
        <SettingRow label={t('set_undercover')} value={settings.undercovers} min={lim.undercovers[0]} max={lim.undercovers[1]} disabled={!you.isHost} onChange={patch('undercovers')} />
        <SettingRow label={t('set_mrwhite')} value={settings.mrWhites} min={lim.mrWhites[0]} max={lim.mrWhites[1]} disabled={!you.isHost} onChange={patch('mrWhites')} />
        <SettingRow label={t('set_discussion')} value={settings.discussionSecs} min={lim.discussionSecs[0]} max={lim.discussionSecs[1]} step={30} suffix="s" disabled={!you.isHost} onChange={patch('discussionSecs')} />
        <SettingRow label={t('set_voting')} value={settings.votingSecs} min={lim.votingSecs[0]} max={lim.votingSecs[1]} step={15} suffix="s" disabled={!you.isHost} onChange={patch('votingSecs')} />
        <SettingRow label={t('set_guess')} value={settings.guessSecs} min={lim.guessSecs[0]} max={lim.guessSecs[1]} step={5} suffix="s" disabled={!you.isHost} onChange={patch('guessSecs')} />
        <SettingRow label={t('set_describe')} value={settings.describeSecs} min={lim.describeSecs[0]} max={lim.describeSecs[1]} step={10} suffix="s" disabled={!you.isHost} onChange={patch('describeSecs')} />
        <SettingRow label={t('set_reveal')} value={settings.revealSecs} min={lim.revealSecs[0]} max={lim.revealSecs[1]} step={1} suffix="s" disabled={!you.isHost} onChange={patch('revealSecs')} />
        <SettingRow label={t('set_result')} value={settings.resultSecs} min={lim.resultSecs[0]} max={lim.resultSecs[1]} step={1} suffix="s" disabled={!you.isHost} onChange={patch('resultSecs')} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ flexBasis: '100%' }}>{t('set_weather')}</span>
          {(['random', ...WEATHER_THEMES] as const).map((w) => (
            <button
              key={w}
              className="btn"
              disabled={!you.isHost}
              style={{
                padding: '6px 10px',
                fontSize: 12,
                border: settings.weather === w ? '2px solid var(--accent)' : '2px solid transparent',
              }}
              onClick={() => void send('lobby:updateSettings', { weather: w })}
            >
              {t(`weather_${w}`)}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ flexBasis: '100%' }}>{t('set_wordpack')}</span>
          {WORD_PACKS.map((wp) => (
            <button
              key={wp}
              className="btn"
              disabled={!you.isHost}
              style={{
                padding: '6px 10px',
                fontSize: 12,
                border: settings.wordPack === wp ? '2px solid var(--accent)' : '2px solid transparent',
              }}
              onClick={() => void send('lobby:updateSettings', { wordPack: wp })}
            >
              {t(`pack_${wp}`)}
            </button>
          ))}
        </div>
      </div>

      <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {supported && (
          <button className={`btn mic-btn ${micOn ? 'on' : ''}`} onClick={toggleMic}>
            {micOn ? t('mic_on') : t('mic_enable')}
          </button>
        )}
        {you.isHost ? (
          <>
            {startError && <p className="muted" style={{ textAlign: 'center' }}>{startError}</p>}
            <button className="btn" onClick={() => void send('lobby:ready', { ready: !me?.ready })}>
              {me?.ready ? t('unready') : t('ready')}
            </button>
            <button
              className={`btn ${startError ? 'btn-primary' : 'btn-good pulse'}`}
              disabled={!!startError}
              onClick={() => void send('lobby:start')}
            >
              {t('start_game')}
            </button>
          </>
        ) : (
          <button
            className={me?.ready ? 'btn' : 'btn btn-primary'}
            onClick={() => void send('lobby:ready', { ready: !me?.ready })}
          >
            {me?.ready ? t('ready_done') : t('ready')}
          </button>
        )}
        <button className="btn" style={{ background: 'transparent', color: 'var(--muted)' }} onClick={leave}>
          {t('leave_room')}
        </button>
      </div>
    </div>
  )
}

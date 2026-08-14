import { useState } from 'react'
import { MIN_PLAYERS, SETTINGS_LIMITS, WEATHER_THEMES, type RoomSettings } from '../../../shared/types'
import { AVATARS, useGame } from '../game'
import SettingRow from '../components/SettingRow'
import { WEATHER_LABEL } from '../scene/WeatherLayer'
import { useVoice } from '../voice-context'

export default function Lobby() {
  const { state, send, leave } = useGame()
  const { micOn, toggleMic, supported } = useVoice()
  const [copied, setCopied] = useState(false)
  if (!state) return null
  const { you, players, settings, code } = state
  const me = players.find((p) => p.id === you.id)
  const allReady = players.every((p) => p.ready)
  const badMax = Math.floor(players.length / 2)
  const badCount = settings.undercovers + settings.mrWhites
  const startError =
    players.length < MIN_PLAYERS
      ? `Cần ít nhất ${MIN_PLAYERS} người (đang có ${players.length})`
      : badCount > badMax
        ? `Tối đa ${badMax} phe xấu với ${players.length} người`
        : !allReady
          ? 'Chờ mọi người sẵn sàng…'
          : null

  const share = async () => {
    const url = `${location.origin}/r/${code}`
    if (navigator.share) {
      await navigator.share({ title: 'Undercover', text: 'Vào chơi Undercover!', url }).catch(() => {})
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
      <div className="card" style={{ textAlign: 'center' }}>
        <p className="muted">Mã phòng — chạm để chia sẻ</p>
        <button className="btn" style={{ fontSize: 32, letterSpacing: 10, width: '100%' }} onClick={share}>
          {copied ? 'Đã copy! ✓' : code}
        </button>
      </div>

      <div className="card">
        <p className="muted" style={{ marginBottom: 8 }}>Người chơi ({players.length}/10)</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 10 }}>
          {players.map((p) => (
            <div key={p.id} style={{ textAlign: 'center', opacity: p.connected ? 1 : 0.4 }}>
              <div className="avatar" style={{ margin: '0 auto', outline: p.ready ? '2px solid var(--good)' : 'none' }}>
                {AVATARS[p.avatarIdx]}
              </div>
              {p.micOn && <span style={{ fontSize: 11 }}>🎙️</span>}
              <p style={{ fontSize: 12, marginTop: 4 }}>
                {p.isHost && '👑'}{p.nickname}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <p className="muted">Cài đặt {you.isHost ? '' : '(host chỉnh)'}</p>
        <SettingRow label="🕵️ Undercover" value={settings.undercovers} min={lim.undercovers[0]} max={lim.undercovers[1]} disabled={!you.isHost} onChange={patch('undercovers')} />
        <SettingRow label="🎭 Mr. White" value={settings.mrWhites} min={lim.mrWhites[0]} max={lim.mrWhites[1]} disabled={!you.isHost} onChange={patch('mrWhites')} />
        <SettingRow label="💬 Thảo luận" value={settings.discussionSecs} min={lim.discussionSecs[0]} max={lim.discussionSecs[1]} step={30} suffix="s" disabled={!you.isHost} onChange={patch('discussionSecs')} />
        <SettingRow label="🗳️ Vote" value={settings.votingSecs} min={lim.votingSecs[0]} max={lim.votingSecs[1]} step={15} suffix="s" disabled={!you.isHost} onChange={patch('votingSecs')} />
        <SettingRow label="🔮 Đoán từ" value={settings.guessSecs} min={lim.guessSecs[0]} max={lim.guessSecs[1]} step={5} suffix="s" disabled={!you.isHost} onChange={patch('guessSecs')} />
        <SettingRow label="✍️ Mô tả" value={settings.describeSecs} min={lim.describeSecs[0]} max={lim.describeSecs[1]} step={10} suffix="s" disabled={!you.isHost} onChange={patch('describeSecs')} />
        <SettingRow label="🃏 Xem từ" value={settings.revealSecs} min={lim.revealSecs[0]} max={lim.revealSecs[1]} step={1} suffix="s" disabled={!you.isHost} onChange={patch('revealSecs')} />
        <SettingRow label="📣 Kết quả" value={settings.resultSecs} min={lim.resultSecs[0]} max={lim.resultSecs[1]} step={1} suffix="s" disabled={!you.isHost} onChange={patch('resultSecs')} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ flexBasis: '100%' }}>🌦 Thời tiết</span>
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
              {WEATHER_LABEL[w]}
            </button>
          ))}
        </div>
      </div>

      <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {supported && (
          <button className={`btn mic-btn ${micOn ? 'on' : ''}`} onClick={toggleMic}>
            {micOn ? '🎙️ Mic đang bật' : '🎙️ Bật mic'}
          </button>
        )}
        {you.isHost ? (
          <>
            {startError && <p className="muted" style={{ textAlign: 'center' }}>{startError}</p>}
            <button className="btn" onClick={() => void send('lobby:ready', { ready: !me?.ready })}>
              {me?.ready ? 'Bỏ sẵn sàng' : 'Sẵn sàng ✋'}
            </button>
            <button className="btn btn-primary" disabled={!!startError} onClick={() => void send('lobby:start')}>
              Bắt đầu 🚀
            </button>
          </>
        ) : (
          <button
            className={me?.ready ? 'btn' : 'btn btn-primary'}
            onClick={() => void send('lobby:ready', { ready: !me?.ready })}
          >
            {me?.ready ? 'Đã sẵn sàng ✓ (bấm để hủy)' : 'Sẵn sàng ✋'}
          </button>
        )}
        <button className="btn" style={{ background: 'transparent', color: 'var(--muted)' }} onClick={leave}>
          Rời phòng
        </button>
      </div>
    </div>
  )
}

import { useState } from 'react'
import { AVATARS, useGame } from '../game'

const savedName = () => localStorage.getItem('undercover-nick') ?? ''
const codeFromUrl = () => location.pathname.match(/^\/r\/([a-z]{4})$/i)?.[1].toUpperCase() ?? ''

export default function Home() {
  const { send, error, setError } = useGame()
  const [nickname, setNickname] = useState(savedName)
  const [avatarIdx, setAvatarIdx] = useState(0)
  const [code, setCode] = useState(codeFromUrl)
  const [joining, setJoining] = useState(!!codeFromUrl())
  const [busy, setBusy] = useState(false)

  const go = async (action: () => Promise<unknown>) => {
    if (!nickname.trim()) return setError('Nhập tên đã!')
    localStorage.setItem('undercover-nick', nickname.trim())
    setBusy(true)
    try {
      await action()
    } catch {
      /* error already set by send */
    } finally {
      setBusy(false)
    }
  }

  const create = () =>
    go(async () => {
      const r = await send<{ code: string }>('room:create', { nickname, avatarIdx })
      history.replaceState(null, '', `/r/${r.code}`)
    })

  const join = () =>
    go(async () => {
      await send('room:join', { code, nickname, avatarIdx })
      history.replaceState(null, '', `/r/${code.toUpperCase()}`)
    })

  return (
    <div className="screen" style={{ justifyContent: 'center' }}>
      <h1 style={{ textAlign: 'center' }}>🕵️ Undercover</h1>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <input
          placeholder="Tên của bạn"
          maxLength={20}
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
        />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 8 }}>
          {AVATARS.map((a, i) => (
            <button
              key={a}
              className="avatar"
              style={{ border: i === avatarIdx ? '2px solid var(--accent)' : '2px solid transparent' }}
              onClick={() => setAvatarIdx(i)}
            >
              {a}
            </button>
          ))}
        </div>
        {joining ? (
          <>
            <input
              placeholder="MÃ PHÒNG"
              maxLength={4}
              value={code}
              style={{ textTransform: 'uppercase', textAlign: 'center', letterSpacing: 8, fontSize: 24 }}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
            />
            <button className="btn btn-primary" disabled={busy || code.length !== 4} onClick={join}>
              Vào phòng
            </button>
            <button className="btn" onClick={() => setJoining(false)}>← Quay lại</button>
          </>
        ) : (
          <>
            <button className="btn btn-primary" disabled={busy} onClick={create}>Tạo phòng</button>
            <button className="btn" onClick={() => setJoining(true)}>Nhập mã phòng</button>
          </>
        )}
        {error && <p style={{ color: 'var(--accent)' }}>{error}</p>}
      </div>
    </div>
  )
}

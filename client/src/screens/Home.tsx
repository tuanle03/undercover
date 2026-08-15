import { useState } from 'react'
import { useGame } from '../game'
import { AVATAR_COUNT } from '../../../shared/types'
import { Face } from '../stage/Face'
import { useT, type Lang } from '../i18n'

const savedName = () => localStorage.getItem('undercover-nick') ?? ''
const codeFromUrl = () => location.pathname.match(/^\/r\/([a-z]{4})$/i)?.[1].toUpperCase() ?? ''

export default function Home() {
  const { send, setError } = useGame()
  const { t, lang, setLang } = useT()
  const [nickname, setNickname] = useState(savedName)
  const [avatarIdx, setAvatarIdx] = useState(0)
  const [code, setCode] = useState(codeFromUrl)
  const [joining, setJoining] = useState(!!codeFromUrl())
  const [busy, setBusy] = useState(false)

  const go = async (action: () => Promise<unknown>) => {
    if (!nickname.trim()) return setError('ENTER_NAME')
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
      <div className="lang-switch">
        {(['vi', 'en'] as Lang[]).map((l) => (
          <button key={l} className={lang === l ? 'on' : ''} onClick={() => setLang(l)}>
            {l.toUpperCase()}
          </button>
        ))}
      </div>
      <h1 style={{ textAlign: 'center' }}>🕵️ {t('app_title')}</h1>
      <p className="muted" style={{ textAlign: 'center', marginTop: -8 }}>{t('tagline')}</p>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <input
          placeholder={t('your_name')}
          maxLength={20}
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
        />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 8 }}>
          {Array.from({ length: AVATAR_COUNT }, (_, i) => (
            <button
              key={i}
              className="avatar"
              style={{ border: i === avatarIdx ? '2px solid var(--accent)' : '2px solid transparent' }}
              onClick={() => setAvatarIdx(i)}
            >
              <Face idx={i} size={34} />
            </button>
          ))}
        </div>
        {joining ? (
          <>
            <input
              placeholder={t('room_code_ph')}
              maxLength={4}
              value={code}
              style={{ textTransform: 'uppercase', textAlign: 'center', letterSpacing: 8, fontSize: 24 }}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
            />
            <button className="btn btn-primary" disabled={busy || code.length !== 4} onClick={join}>
              {t('join_room')}
            </button>
            <button className="btn" onClick={() => setJoining(false)}>{t('back')}</button>
          </>
        ) : (
          <>
            <button className="btn btn-primary" disabled={busy} onClick={create}>{t('create_room')}</button>
            <button className="btn" onClick={() => setJoining(true)}>{t('enter_code')}</button>
          </>
        )}
      </div>
    </div>
  )
}

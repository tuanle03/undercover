import { useState } from 'react'
import { useGame } from '../game'
import { useAuth } from '../auth'
import { Face } from '../stage/Face'
import { useT, type Lang } from '../i18n'
import { navigate } from '../router'
import Profile from './Profile'

const codeFromUrl = () => location.pathname.match(/^\/r\/([a-z]{4})$/i)?.[1].toUpperCase() ?? ''

export default function Home() {
  const { send } = useGame()
  const { me } = useAuth()
  const { t, lang, setLang } = useT()
  const [showProfile, setShowProfile] = useState(false)
  const [code, setCode] = useState(codeFromUrl)
  const [joining, setJoining] = useState(!!codeFromUrl())
  const [busy, setBusy] = useState(false)
  if (showProfile) return <Profile onClose={() => setShowProfile(false)} />

  const go = async (action: () => Promise<unknown>) => {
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
      const r = await send<{ code: string }>('room:create', {
        nickname: me!.displayName, avatarIdx: me!.avatarIdx,
      })
      navigate(`/r/${r.code}`, { replace: true })
    })

  const join = () =>
    go(async () => {
      await send('room:join', { code, nickname: me!.displayName, avatarIdx: me!.avatarIdx })
      navigate(`/r/${code.toUpperCase()}`, { replace: true })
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
        <button className="profile-chip" onClick={() => setShowProfile(true)}>
          <Face idx={me!.avatarIdx} size={32} />
          <span>{me!.displayName}</span>
          <span className="coins">🪙 {me!.coins}</span>
        </button>
        {joining ? (
          <>
            <input
              className="input"
              placeholder={t('room_code_ph')}
              maxLength={4}
              value={code}
              style={{ textTransform: 'uppercase', textAlign: 'center', letterSpacing: 8, fontSize: 24 }}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
            />
            <button className="btn pri" disabled={busy || code.length !== 4} onClick={join}>
              {t('join_room')}
            </button>
            <button className="btn" onClick={() => setJoining(false)}>{t('back')}</button>
          </>
        ) : (
          <>
            <button className="btn pri" disabled={busy} onClick={create}>{t('create_room')}</button>
            <button className="btn" onClick={() => setJoining(true)}>{t('enter_code')}</button>
          </>
        )}
      </div>
    </div>
  )
}

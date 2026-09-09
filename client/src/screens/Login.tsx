import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth'
import { useT, type Lang } from '../i18n'

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined

declare global {
  interface Window {
    google?: { accounts: { id: { initialize: (o: unknown) => void; renderButton: (el: HTMLElement, o: unknown) => void } } }
  }
}

export default function Login() {
  const { loginGoogle, loginGuest } = useAuth()
  const { t, lang, setLang } = useT()
  const btn = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [guestName, setGuestName] = useState('')

  useEffect(() => {
    if (!CLIENT_ID || !btn.current) return
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.onload = () => {
      window.google?.accounts.id.initialize({
        client_id: CLIENT_ID,
        callback: (r: { credential: string }) =>
          loginGoogle(r.credential).catch(() => setError(t('login_failed'))),
      })
      window.google?.accounts.id.renderButton(btn.current!, { theme: 'filled_black', size: 'large', shape: 'pill' })
    }
    document.head.appendChild(script)
    return () => script.remove()
  }, [loginGoogle, t])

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
      <p className="muted" style={{ textAlign: 'center', marginTop: -8 }}>{t('login_pitch')}</p>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}>
        {CLIENT_ID ? (
          <div ref={btn} />
        ) : (
          <>
            <p className="muted">{t('login_guest_hint')}</p>
            <input
              className="input"
              placeholder={t('your_name')}
              maxLength={20}
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
            />
            <button
              className="btn pri"
              disabled={guestName.trim().length < 2}
              onClick={() => loginGuest(guestName.trim()).catch(() => setError(t('login_failed')))}
            >
              {t('login_guest')}
            </button>
          </>
        )}
        {error && <p className="muted">{error}</p>}
      </div>
    </div>
  )
}

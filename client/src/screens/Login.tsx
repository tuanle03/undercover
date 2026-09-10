import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth'
import { LangSwitch } from '../components/AppShell'
import { useT } from '../i18n'

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined

declare global {
  interface Window {
    google?: { accounts: { id: { initialize: (o: unknown) => void; renderButton: (el: HTMLElement, o: unknown) => void } } }
  }
}

export default function Login() {
  const { loginGoogle, loginGuest } = useAuth()
  const { t } = useT()
  const btn = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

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

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    const trimmed = name.trim()
    if (trimmed.length < 2) return setError(t('login_name_short'))
    setBusy(true)
    setError(null)
    loginGuest(trimmed).catch(() => setError(t('login_failed'))).finally(() => setBusy(false))
  }

  return (
    <div className="login">
      <header className="login-top">
        <span className="brand"><span className="mark">U</span>{t('app_title')}</span>
        <LangSwitch />
      </header>

      <div className="login-body">
        <section className="login-pitch">
          <div className="u-label">{t('login_eyebrow')}</div>
          <h1>{t('login_headline')}</h1>
          <p className="u-dim">{t('login_pitch')}</p>
          <div className="roles3">
            <div className="civ"><b>{t('rg_civ')}</b><span className="u-small u-dim">{t('role_civ_blurb')}</span></div>
            <div className="uc"><b>{t('rg_und')}</b><span className="u-small u-dim">{t('role_uc_blurb')}</span></div>
            <div className="mw"><b>{t('rg_white')}</b><span className="u-small u-dim">{t('role_mw_blurb')}</span></div>
          </div>
        </section>

        <div className="card login-card stack">
          <h2>{t('login_enter')}</h2>
          {CLIENT_ID && <><div ref={btn} /><div className="divider">{t('login_or_guest')}</div></>}
          <form className="stack" onSubmit={submit}>
            <label className="field">
              <span className="u-label">{t('login_name_label')}</span>
              <input className="input" placeholder={t('your_name')} maxLength={20}
                     value={name} onChange={(e) => { setName(e.target.value); setError(null) }} />
            </label>
            <button className="btn pri lg wide" type="submit" disabled={busy}>{t('login_cta')}</button>
            {/* Inside the form on purpose: it is true of a guest account only, and
                with Google offered above the divider it would otherwise read as a
                caveat on the Google account too, where it is exactly wrong. */}
            <p className="info-row">
              <span aria-hidden="true">ⓘ</span>
              <span><b>{t('login_storage_lead')}</b> {t('login_storage_note')}</span>
            </p>
          </form>
          {error && <p className="u-small login-err">{error}</p>}
        </div>
      </div>
    </div>
  )
}

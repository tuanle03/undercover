import type { ReactNode } from 'react'
import { useAuth } from '../auth'
import { useT, type Lang } from '../i18n'
import { navigate, useRoute } from '../router'
import { Face } from '../stage/Face'

const TABS = [
  { name: 'home', path: '/', key: 'nav_play' },
  { name: 'rank', path: '/rank', key: 'nav_rank' },
  { name: 'me', path: '/me', key: 'nav_profile' },
] as const
/* The bars diverge here: the top bars reach Profile through the user chip, so they
   drop that link, but the phone tab bar keeps all three — a chip nobody notices must
   not be a phone's only way in. TABS stays the tab bar's list, not both bars'. */
const NAVLINKS = TABS.filter((tab) => tab.name !== 'me')

export function LangSwitch() {
  const { lang, setLang } = useT()
  return (
    <div className="tabs sm">
      {(['vi', 'en'] as Lang[]).map((l) => (
        <button key={l} aria-selected={lang === l} onClick={() => setLang(l)}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  )
}

export default function AppShell({ title, children }: { title: string; children: ReactNode }) {
  const { me } = useAuth()
  const { t } = useT()
  const route = useRoute()
  const go = (e: React.MouseEvent, path: string) => {
    e.preventDefault()
    navigate(path)
  }
  /* /me/history/:id parses to `replay`, not `me` — so clicking a history row,
     the primary action on Profile, used to leave every tab unlit. */
  const on = (tab: string) => route.name === tab || (tab === 'me' && route.name === 'replay')

  /* An anchor, so it is a real link: pointer, keyboard focus and Enter for free.
     aria-label because the visible name and coin count never say where this goes.
     No account signed in renders nothing — both bars push their right-hand group
     with margin-left:auto / .grow, so the language switch does not move. */
  const chip = (withName: boolean) =>
    me && (
      <a href="/me" className={`userchip${on('me') ? ' on' : ''}`}
         aria-current={on('me') ? 'page' : undefined}
         aria-label={`${t('nav_profile')} — ${me.displayName}`}
         onClick={(e) => go(e, '/me')}>
        <Face idx={me.avatarIdx} size={withName ? 32 : 26} />
        {withName && <span className="name">{me.displayName}</span>}
        <span className="coin sm"><i />{me.coins}</span>
      </a>
    )

  return (
    <div className="shell">
      <nav className="topnav">
        <span className="brand">{t('app_title')}</span>
        {NAVLINKS.map((tab) => (
          <a key={tab.name} href={tab.path} className={on(tab.name) ? 'on' : ''}
             onClick={(e) => go(e, tab.path)}>{t(tab.key)}</a>
        ))}
        <div className="me">
          <LangSwitch />
          {chip(true)}
        </div>
      </nav>

      <div className="mtop">
        <h1>{title}</h1>
        <div className="grow" />
        <LangSwitch />
        {chip(false)}
      </div>

      <main className="shell-body">{children}</main>

      <nav className="tabbar">
        {TABS.map((tab) => (
          <a key={tab.name} href={tab.path} className={on(tab.name) ? 'on' : ''}
             onClick={(e) => go(e, tab.path)}>{t(tab.key)}</a>
        ))}
      </nav>
    </div>
  )
}

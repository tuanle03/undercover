import type { ReactNode } from 'react'
import { useAuth } from '../auth'
import { useT, type Lang } from '../i18n'
import { navigate, useRoute } from '../router'
import { Face } from '../stage/Face'
import { tierFor } from '../../../shared/tier'

const TABS = [
  { name: 'home', path: '/', key: 'nav_play' },
  { name: 'rank', path: '/rank', key: 'nav_rank' },
  { name: 'me', path: '/me', key: 'nav_profile' },
] as const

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

  return (
    <div className="shell">
      <nav className="topnav">
        <span className="brand">{t('app_title')}</span>
        {TABS.map((tab) => (
          <a key={tab.name} href={tab.path} className={on(tab.name) ? 'on' : ''}
             onClick={(e) => go(e, tab.path)}>{t(tab.key)}</a>
        ))}
        <div className="me">
          <LangSwitch />
          {me && (
            <>
              <Face idx={me.avatarIdx} size={28} />
              <span>{me.displayName}</span>
              <span className={`tier ${tierFor(me.coins)}`}>{t(`tier_${tierFor(me.coins)}`)}</span>
              <span className="coin"><i />{me.coins}</span>
            </>
          )}
        </div>
      </nav>

      <div className="mtop">
        <h1>{title}</h1>
        <div className="grow" />
        <LangSwitch />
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

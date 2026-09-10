import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { useGame } from '../game'
import { useAuth } from '../auth'
import { Face } from '../stage/Face'
import { HowToPlay } from '../stage/Stage'
import { useT } from '../i18n'
import { navigate, useRoute } from '../router'
import { winRate, formatMatchDate } from '../profile-format'
import { tierFor } from '../../../shared/tier'
import { normalizeCode } from './code-input'
import AppShell from '../components/AppShell'
import type { Role } from '../../../shared/types'

type Stats = { played: number; won: number; coins: number; streak: number }
type MatchRow = {
  id: string; roomCode: string; endedAt: number; rounds: number
  role: Role; word: string | null; won: boolean; coins: number
}

const roleClass = (r: Role) => (r === 'civilian' ? 'civ' : r === 'undercover' ? 'uc' : 'mw')

/** COIN_TABLE.daily on the server. Duplicated rather than imported: the client
    does not build against server/. */
const DAILY_COINS = 25

export default function Home() {
  const { send } = useGame()
  const { me } = useAuth()
  const { t, lang } = useT()
  const route = useRoute()
  const [code, setCode] = useState(() => route.params.code ?? '')
  const [busy, setBusy] = useState(false)
  const [how, setHow] = useState(false)
  const [stats, setStats] = useState<Stats | null>(null)
  const [last, setLast] = useState<MatchRow | null>(null)
  const [rank, setRank] = useState<number | null>(null)
  const boxes = useRef<(HTMLInputElement | null)[]>([])

  useEffect(() => {
    // Three independent panels — one failing endpoint must not blank the screen.
    api<Stats>('/api/me/stats').then(setStats).catch(() => {})
    api<MatchRow[]>('/api/me/matches?limit=1').then((r) => setLast(r[0] ?? null)).catch(() => {})
    api<{ me?: { rank: number } }>('/api/leaderboard').then((b) => setRank(b.me?.rank ?? null)).catch(() => {})
  }, [])

  const go = async (action: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await action()
    } catch {
      /* error already surfaced by send */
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
      navigate(`/r/${code}`, { replace: true })
    })

  const onBox = (i: number, v: string) => {
    const ch = v.toUpperCase().replace(/[^A-Z]/g, '').slice(-1)
    // Typing into a box past the end appends instead of leaving a hole.
    const at = Math.min(i, code.length)
    setCode((code.slice(0, at) + ch + code.slice(at + 1)).slice(0, 4))
    if (ch) boxes.current[at + 1]?.focus()
  }

  const tier = tierFor(me!.coins)

  return (
    <AppShell title={t('nav_play')}>
      <div className="home">
        <section className="stack">
          <div className="card hero stack">
            <h1>{t('app_title')}</h1>
            <p className="u-dim">{t('home_rules_line')}</p>
            <button className="btn pri lg" disabled={busy} onClick={create}>{t('home_create')}</button>
            <div className="row">
              <div className="code-boxes">
                {[0, 1, 2, 3].map((i) => (
                  <input key={i} ref={(el) => { boxes.current[i] = el }} maxLength={1} inputMode="text"
                         aria-label={`${t('home_go')} ${i + 1}`}
                         value={code[i] ?? ''} onChange={(e) => onBox(i, e.target.value)}
                         onPaste={(e) => { e.preventDefault(); setCode(normalizeCode(e.clipboardData.getData('text'))) }}
                         onKeyDown={(e) => { if (e.key === 'Backspace' && !code[i]) boxes.current[i - 1]?.focus() }} />
                ))}
              </div>
              <button className="btn" disabled={busy || code.length !== 4} onClick={join}>{t('home_go')}</button>
            </div>
          </div>

          {last && (
            <>
              <span className="u-label">{t('home_last_match')}</span>
              <button className="card flat last-match row" onClick={() => navigate(`/me/history/${last.id}`)}>
                <span className={`rolechip ${last.won ? 'win' : 'lose'}`}>{t(last.won ? 'res_you_won' : 'res_you_lost')}</span>
                <span className={`rolechip ${roleClass(last.role)}`}>{t(`role_${last.role}`)}</span>
                <span className="u-dim">{last.word ?? '—'}</span>
                <span className="grow" />
                <span className="u-small u-dim">{formatMatchDate(last.endedAt, lang)} · {last.roomCode} · {t('round_n', { n: last.rounds })}</span>
                <span className="coin"><i />+{last.coins}</span>
              </button>
            </>
          )}
        </section>

        <aside className="stack">
          <div className="card stack you-card">
            <button className="row you-head" onClick={() => navigate('/me')}>
              <Face idx={me!.avatarIdx} size={44} />
              <span className="stack gap4">
                <b>{me!.displayName}</b>
                <span className="row gap6">
                  <span className={`tier ${tier}`}>{t(`tier_${tier}`)}</span>
                  {rank !== null && <span className="u-small u-dim">#{rank}</span>}
                </span>
              </span>
            </button>
            <div className="tiles">
              {[
                ['stat_played', stats ? stats.played : '—'],
                ['stat_winrate', stats ? `${winRate(stats.played, stats.won)}%` : '—'],
                ['stat_streak', stats ? stats.streak : '—'],
                ['stat_coins', me!.coins],
              ].map(([key, n]) => (
                <div className="tile" key={key as string}>
                  <div className="n">{n}</div>
                  <div className="k">{t(key as string)}</div>
                </div>
              ))}
            </div>
          </div>

          <button className="card paper howto stack" onClick={() => setHow(true)}>
            <b>{t('home_howto')}</b>
            <span className="u-small u-dim">{t('how_sub')}</span>
          </button>

          {/* Neutral by design: the server has no endpoint that reports whether
              today's bonus is still there, so this states what it is worth and
              claims no state. */}
          <div className="card flat daily row">
            <span className="coin lg"><i />+{DAILY_COINS}</span>
            <span className="stack gap4">
              <b>{t('home_daily')}</b>
              <span className="u-small u-dim">{t('home_daily_hint')}</span>
            </span>
          </div>
        </aside>
      </div>

      {how && (
        <div className="howover">
          <div id="scrim" className="on" onClick={() => setHow(false)} />
          <HowToPlay close={() => setHow(false)} />
        </div>
      )}
    </AppShell>
  )
}

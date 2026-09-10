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
import { normalizeCode, setSlot, toSlots } from './code-input'
import AppShell from '../components/AppShell'
import type { Role } from '../../../shared/types'
import type { LeaderboardResult, MatchListRow, Stats } from '../../../shared/wire'

const roleClass = (r: Role) => (r === 'civilian' ? 'civ' : r === 'undercover' ? 'uc' : 'mw')

/** COIN_TABLE.daily on the server. Duplicated rather than imported: the client
    does not build against server/. */
const DAILY_COINS = 25

export default function Home() {
  const { send } = useGame()
  const { me } = useAuth()
  const { t, lang } = useT()
  const route = useRoute()
  const [slots, setSlots] = useState(() => toSlots(route.params.code ?? ''))
  const [busy, setBusy] = useState(false)
  const [how, setHow] = useState(false)
  const [stats, setStats] = useState<Stats | null>(null)
  const [last, setLast] = useState<MatchListRow | null>(null)
  const [rank, setRank] = useState<number | null>(null)
  const boxes = useRef<(HTMLInputElement | null)[]>([])
  const goBtn = useRef<HTMLButtonElement | null>(null)
  const code = slots.join('')

  useEffect(() => {
    // Three independent panels — one failing endpoint must not blank the screen.
    api<Stats>('/api/me/stats').then(setStats).catch(() => {})
    api<MatchListRow[]>('/api/me/matches?limit=1').then((r) => setLast(r[0] ?? null)).catch(() => {})
    api<LeaderboardResult>('/api/leaderboard').then((b) => setRank(b.me?.rank ?? null)).catch(() => {})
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
    const next = setSlot(slots, i, v)
    setSlots(next)
    // Advance only when a letter actually landed in this slot, and do it now:
    // a deferred hop drops the next keystroke of a fast typist.
    if (next[i]) boxes.current[i + 1]?.focus()
  }

  // Focus Go once the fourth letter lands. It cannot happen in onBox — the
  // button is still disabled, so unfocusable, until this render commits — and
  // the activeElement guard keeps it from stealing focus from a prefilled URL.
  useEffect(() => {
    if (code.length === 4 && boxes.current.includes(document.activeElement as HTMLInputElement)) {
      goBtn.current?.focus()
    }
  }, [code])

  const tier = tierFor(me!.coins)

  return (
    <AppShell title={t('nav_play')}>
      <div className="home">
        <section className="stack">
          <div className="card hero stack">
            <div className="u-label">{t('home_eyebrow')}</div>
            <h1>{t('home_headline')}</h1>
            <p className="u-dim">{t('home_rules_line')}</p>
            <div className="row hero-actions">
              <button className="btn pri lg" disabled={busy} onClick={create}>{t('home_create')}</button>
              <span className="u-dim or">{t('home_or')}</span>
              <div className="row">
              <div className="code-boxes">
                {[0, 1, 2, 3].map((i) => (
                  <input key={i} ref={(el) => { boxes.current[i] = el }} maxLength={1} inputMode="text"
                         aria-label={t('home_code_box', { n: i + 1 })}
                         value={slots[i]} onChange={(e) => onBox(i, e.target.value)}
                         onFocus={(e) => e.target.select()}
                         onPaste={(e) => { e.preventDefault(); setSlots(toSlots(normalizeCode(e.clipboardData.getData('text')))) }}
                         onKeyDown={(e) => { if (e.key === 'Backspace' && !slots[i]) boxes.current[i - 1]?.focus() }} />
                ))}
              </div>
              <button className="btn" ref={goBtn} disabled={busy || code.length !== 4} onClick={join}>{t('home_go')}</button>
              </div>
            </div>
          </div>

          {last && (
            <div className="card stack">
              <div className="row between">
                <h3>{t('home_last_match')}</h3>
                <button className="seeall u-small" onClick={() => navigate('/me')}>{t('home_see_all')} →</button>
              </div>
              <button className="last-match row" onClick={() => navigate(`/me/history/${last.id}`)}>
                <span className={`rolechip ${last.won ? 'win' : 'lose'}`}>{t(last.won ? 'res_you_won' : 'res_you_lost')}</span>
                <span className={`rolechip ${roleClass(last.role)}`}>{t(`role_${last.role}`)}</span>
                <span className="grow word">
                  {t('home_last_word')} <b>{last.word ?? '—'}</b> · {t('home_last_room', { code: last.roomCode })} · {t('round_n', { n: last.rounds })}
                </span>
                <span className="coin"><i />+{last.coins}</span>
                <span className="u-small u-dim">{formatMatchDate(last.endedAt, lang)}</span>
              </button>
            </div>
          )}
        </section>

        <aside className="stack">
          <div className="card stack you-card">
            <button className="row you-head" onClick={() => navigate('/me')}>
              <Face idx={me!.avatarIdx} size={44} />
              <span className="stack">
                <b>{me!.displayName}</b>
                <span className="row">
                  <span className={`tier ${tier}`}>{t(`tier_${tier}`)}</span>
                  {rank !== null && <span className="u-small u-dim">{t('home_rank', { n: rank })}</span>}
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

          <div className="card paper howto row between">
            <span className="stack">
              <b>{t('home_howto')}</b>
              <span className="u-small u-dim">{t('home_howto_sub')}</span>
            </span>
            <button className="btn sm howto-btn" onClick={() => setHow(true)}>{t('home_howto_view')}</button>
          </div>

          {/* Neutral by design: the server has no endpoint that reports whether
              today's bonus is still there, so this states what it is worth and
              claims no state. */}
          <div className="card flat daily stack">
            <span className="u-label">{t('home_daily')}</span>
            <span className="row between">
              <span>{t('home_daily_hint')}</span>
              <span className="coin"><i />+{DAILY_COINS}</span>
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

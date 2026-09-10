import { useEffect, useState } from 'react'
import { api } from '../api'
import { useAuth } from '../auth'
import { useT } from '../i18n'
import { navigate, useRoute } from '../router'
import { Face } from '../stage/Face'
import { relativeDay, winRate } from '../profile-format'
import { tierFor } from '../../../shared/tier'
import AppShell from '../components/AppShell'
import EditProfile from './EditProfile'
import type { Role, Winner } from '../../../shared/types'

type Stats = {
  played: number; won: number; coins: number; streak: number; bestStreak: number
  byRole: { role: Role; played: number; won: number }[]
}
type MatchRow = {
  id: string; roomCode: string; endedAt: number; winner: Winner; rounds: number
  role: Role; word: string | null; survived: boolean; won: boolean; coins: number
}
type Summary = {
  players: { userId: string; nickname: string; avatarIdx: number; role: Role; word?: string; survived: boolean }[]
  rounds: {
    round: number
    clues: { userId: string; text: string }[]
    votes: { voterId: string; target: string }[]
    counts: Record<string, number>
    eliminatedId: string | null
    revealedRole?: Role
  }[]
  mrWhiteGuess?: { userId: string; word: string; correct: boolean }
}

const ROLES: Role[] = ['civilian', 'undercover', 'mrwhite']
const roleClass = (r: Role) => (r === 'civilian' ? 'civ' : r === 'undercover' ? 'uc' : 'mw')

/** 899px is ui.css's own shell breakpoint. The tabs need JS, not a media query:
    the spec asks for only the active panel to exist, not for the other to be hidden. */
function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => matchMedia('(max-width:899px)').matches)
  useEffect(() => {
    const mq = matchMedia('(max-width:899px)')
    const sync = () => setNarrow(mq.matches)
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])
  return narrow
}

export default function Profile() {
  const { me, logout } = useAuth()
  const { t, lang } = useT()
  const route = useRoute()
  const narrow = useNarrow()
  const [tab, setTab] = useState<'stats' | 'history'>('stats')
  const [stats, setStats] = useState<Stats | null>(null)
  // null is "not known yet / the fetch failed", [] is "no matches". A failed
  // request must not render as a fact about the player's record.
  const [matches, setMatches] = useState<MatchRow[] | null>(null)
  const [rank, setRank] = useState<number | null>(null)
  const [summary, setSummary] = useState<Summary | null>(null)
  const [editing, setEditing] = useState(false)

  useEffect(() => {
    // Three independent panels — one failing endpoint must not blank the screen.
    api<Stats>('/api/me/stats').then(setStats).catch(() => {})
    api<MatchRow[]>('/api/me/matches?limit=20').then(setMatches).catch(() => {})
    api<{ me?: { rank: number } }>('/api/leaderboard').then((b) => setRank(b.me?.rank ?? null)).catch(() => {})
  }, [])

  /* /me/history/:id keeps the phase-2 replay overlay alive until phase 4 gives
     it a screen of its own — history rows navigate rather than open a dialog. */
  const replayId = route.name === 'replay' ? route.params.id : null
  useEffect(() => {
    setSummary(null)
    if (!replayId) return
    api<Summary>(`/api/matches/${replayId}`).then(setSummary).catch(() => navigate('/me', { replace: true }))
  }, [replayId])

  const tier = tierFor(me!.coins)
  const joined = new Date(me!.createdAt).toLocaleDateString(lang === 'vi' ? 'vi-VN' : 'en-GB', {
    day: 'numeric', month: 'short', year: 'numeric',
  })
  const now = Date.now()
  const nameOf = (id: string, s: Summary) =>
    s.players.find((p) => p.userId === id)?.nickname ?? t('skip_vote')
  const replayRow = matches?.find((m) => m.id === replayId)

  const statsPanel = (
    <section className="stack">
      <div className="tiles">
        <div className="tile"><div className="n">{stats ? stats.played : '—'}</div><div className="k">{t('stat_played')}</div></div>
        <div className="tile"><div className="n">{stats ? `${winRate(stats.played, stats.won)}%` : '—'}</div><div className="k">{t('stat_winrate')}</div></div>
        <div className="tile">
          <div className="n">{stats ? stats.streak : '—'}</div>
          <div className="k">{t('stat_streak')}{stats && ` · ${t('prof_best_streak', { n: stats.bestStreak })}`}</div>
        </div>
        <div className="tile coins"><div className="n">{me!.coins}</div><div className="k">{t('stat_coins')}</div></div>
      </div>

      {/* Gated on `stats`: without it a zeroed bar would declare the player has
          never won as a Civilian, next to tiles honestly rendering `—` from the
          very same null. */}
      {stats && (
        <div className="card stack">
          <h3>{t('prof_by_role')}</h3>
          {ROLES.map((r) => {
            const { played, won } = stats.byRole.find((b) => b.role === r) ?? { played: 0, won: 0 }
            const rate = winRate(played, won)
            return (
              <div key={r} className="rolebar">
                <div className="row between u-small">
                  <span className={`rolechip ${roleClass(r)}`}>{t(`role_${r}`)}</span>
                  <span>{t('prof_role_line', { n: played, rate })}</span>
                </div>
                <div className={`bar ${roleClass(r)}`}><i style={{ width: `${rate}%` }} /></div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )

  const historyPanel = (
    <div className="card stack">
      <h3>{t('tab_history')}</h3>
      {/* Three states, not two: `—` is "we don't know", history_empty is a claim
          that they have played nothing and needs the list to have actually arrived. */}
      {matches === null ? (
        <p className="u-dim">—</p>
      ) : matches.length === 0 ? (
        <p className="u-dim">{t('history_empty')}</p>
      ) : (
        <div className="list">
          {matches.map((m) => (
            <button key={m.id} className="it" onClick={() => navigate(`/me/history/${m.id}`)}>
              <span className={`rolechip ${m.won ? 'win' : 'lose'}`}>{t(m.won ? 'res_you_won' : 'res_you_lost')}</span>
              <span className={`rolechip ${roleClass(m.role)}`}>{t(`role_${m.role}`)}</span>
              {/* Mr. White never had a word and the list endpoint carries no guess,
                  so an em dash is the honest cell here — not "null", not blank. */}
              <span className="grow word">
                {m.word ?? '—'}{' '}
                <span className="u-dim u-small">· {m.roomCode} · {t('round_n', { n: m.rounds })}</span>
              </span>
              <span className="coin"><i />+{m.coins}</span>
              <span className="u-dim u-small when">{relativeDay(m.endedAt, now, lang)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )

  return (
    <AppShell title={t('nav_profile')}>
      <div className="prof">
        <header className="phead">
          <Face idx={me!.avatarIdx} size={72} />
          <div className="grow stack">
            <div className="row">
              <h2>{me!.displayName}</h2>
              <span className={`tier ${tier}`}>{t(`tier_${tier}`)}</span>
            </div>
            <span className="u-dim u-small">
              {t('prof_joined', { date: joined })}{rank !== null && ` · #${rank}`}
            </span>
          </div>
          <button className="btn" onClick={() => setEditing(true)}>{t('edit_profile')}</button>
        </header>

        {narrow && (
          <div className="tabs">
            {(['stats', 'history'] as const).map((k) => (
              <button key={k} aria-selected={tab === k} onClick={() => setTab(k)}>
                {t(k === 'stats' ? 'tab_stats' : 'tab_history')}
              </button>
            ))}
          </div>
        )}

        <div className="cols">
          {(!narrow || tab === 'stats') && statsPanel}
          {(!narrow || tab === 'history') && historyPanel}
        </div>

        <div className="row foot">
          <button className="btn ghost" onClick={logout}>{t('logout')}</button>
          <span className="u-dim u-small">{t('prof_guest_caveat')}</span>
        </div>
      </div>

      {editing && <EditProfile close={() => setEditing(false)} />}

      {summary && (
        <div className="replay" onClick={() => navigate('/me', { replace: true })}>
          <div className="card" onClick={(e) => e.stopPropagation()}>
            {/* The room code is not in MatchSummary, so on a deep link into a match
                older than the 20 rows fetched there is no title to render — better
                none than "Phòng ". The word comes from the summary, which always has it. */}
            {replayRow && <h3>{t('replay_title', { code: replayRow.roomCode })}</h3>}
            <p className="u-dim">
              {t('replay_word', { word: summary.players.find((p) => p.userId === me!.id)?.word ?? '—' })}
            </p>
            {summary.rounds.map((r) => (
              <section key={r.round}>
                <h4>{t('round_n', { n: r.round })}</h4>
                {r.clues.map((c, i) => (
                  <p key={i}><b>{nameOf(c.userId, summary)}:</b> {c.text}</p>
                ))}
                <p className="u-dim">
                  {r.eliminatedId
                    ? t('replay_out', {
                        name: nameOf(r.eliminatedId, summary),
                        role: t(`role_${r.revealedRole ?? 'civilian'}`),
                      })
                    : t('replay_nobody')}
                </p>
              </section>
            ))}
            {summary.mrWhiteGuess && (
              <p>{t('replay_guess', {
                name: nameOf(summary.mrWhiteGuess.userId, summary),
                word: summary.mrWhiteGuess.word,
                result: summary.mrWhiteGuess.correct ? '✅' : '❌',
              })}</p>
            )}
            <div className="reveal-list">
              {summary.players.map((p) => (
                <p key={p.userId}>{p.nickname} — {t(`role_${p.role}`)} {p.word ? `(${p.word})` : ''}</p>
              ))}
            </div>
            <button className="btn" onClick={() => navigate('/me', { replace: true })}>{t('close')}</button>
          </div>
        </div>
      )}
    </AppShell>
  )
}

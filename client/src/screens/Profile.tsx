import { useEffect, useState } from 'react'
import { api } from '../api'
import { useAuth } from '../auth'
import { useT } from '../i18n'
import { Face } from '../stage/Face'
import { formatMatchDate, winRate } from '../profile-format'
import { AVATAR_COUNT, type Role, type Winner } from '../../../shared/types'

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
type Leader = { userId: string; displayName: string; avatarIdx: number; coins: number; wins: number; played: number }

export default function Profile({ onClose }: { onClose: () => void }) {
  const { me, logout, refresh } = useAuth()
  const { t, lang } = useT()
  const [tab, setTab] = useState<'stats' | 'history' | 'board'>('stats')
  const [stats, setStats] = useState<Stats | null>(null)
  const [matches, setMatches] = useState<MatchRow[]>([])
  const [board, setBoard] = useState<Leader[]>([])
  const [open, setOpen] = useState<{ row: MatchRow; summary: Summary } | null>(null)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(me?.displayName ?? '')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api<Stats>('/api/me/stats').then(setStats).catch(() => {})
    api<MatchRow[]>('/api/me/matches?limit=20').then(setMatches).catch(() => {})
    api<{ rows: Leader[] }>('/api/leaderboard').then((b) => setBoard(b.rows)).catch(() => {})
  }, [])

  const openMatch = async (row: MatchRow) => {
    const summary = await api<Summary>(`/api/matches/${row.id}`)
    setOpen({ row, summary })
  }

  const save = async (patch: { displayName?: string; avatarIdx?: number }) => {
    try {
      await api('/api/me', { method: 'PATCH', body: JSON.stringify(patch) })
      await refresh()
      setEditing(false)
      setError(null)
    } catch (e) {
      setError(t(`err_${(e as Error).message}`))
    }
  }

  const nameOf = (id: string, s: Summary) =>
    s.players.find((p) => p.userId === id)?.nickname ?? t('skip_vote')

  return (
    <div className="screen profile">
      <header className="profile-head">
        <button className="btn" onClick={onClose}>{t('back')}</button>
        <span className="coins">🪙 {me?.coins ?? 0}</span>
      </header>

      <div className="card profile-card">
        <Face idx={me?.avatarIdx ?? 0} size={64} />
        {editing ? (
          <>
            <input className="input" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} />
            <div className="avatar-grid">
              {Array.from({ length: AVATAR_COUNT }, (_, i) => (
                <button key={i} className="avatar" onClick={() => save({ avatarIdx: i })}>
                  <Face idx={i} size={28} />
                </button>
              ))}
            </div>
            <button className="btn pri" onClick={() => save({ displayName: name.trim() })}>
              {t('save')}
            </button>
          </>
        ) : (
          <>
            <h2>{me?.displayName}</h2>
            <button className="btn" onClick={() => setEditing(true)}>{t('edit_profile')}</button>
          </>
        )}
        {error && <p className="muted">{error}</p>}
        <button className="btn" onClick={logout}>{t('logout')}</button>
      </div>

      <nav className="tabs">
        {(['stats', 'history', 'board'] as const).map((k) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {t(`tab_${k}`)}
          </button>
        ))}
      </nav>

      {tab === 'stats' && stats && (
        <div className="card">
          <p>{t('stat_played', { n: stats.played })} · {t('stat_winrate', { n: winRate(stats.played, stats.won) })}</p>
          <p>{t('stat_streak', { n: stats.streak, best: stats.bestStreak })}</p>
          <table className="stat-table">
            <tbody>
              {stats.byRole.map((r) => (
                <tr key={r.role}>
                  <td>{t(`role_${r.role}`)}</td>
                  <td>{r.played}</td>
                  <td>{winRate(r.played, r.won)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'history' && (
        <div className="card list">
          {matches.length === 0 && <p className="muted">{t('history_empty')}</p>}
          {matches.map((m) => (
            <button key={m.id} className="it" onClick={() => void openMatch(m)}>
              <span>{formatMatchDate(m.endedAt, lang)}</span>
              <span>{t(`role_${m.role}`)}</span>
              <span>{m.won ? '🏆' : '—'}</span>
              <span>🪙 {m.coins}</span>
            </button>
          ))}
        </div>
      )}

      {tab === 'board' && (
        <div className="card list">
          {board.map((r, i) => (
            <div key={r.userId} className={`it ${r.userId === me?.id ? 'me' : ''}`}>
              <span>{i + 1}</span>
              <Face idx={r.avatarIdx} size={24} />
              <span>{r.displayName}</span>
              <span>🪙 {r.coins}</span>
              <span>{r.wins}/{r.played}</span>
            </div>
          ))}
        </div>
      )}

      {open && (
        <div className="replay" onClick={() => setOpen(null)}>
          <div className="card" onClick={(e) => e.stopPropagation()}>
            <h3>{t('replay_title', { code: open.row.roomCode })}</h3>
            <p className="muted">{t('replay_word', { word: open.row.word ?? '—' })}</p>
            {open.summary.rounds.map((r) => (
              <section key={r.round}>
                <h4>{t('round_n', { n: r.round })}</h4>
                {r.clues.map((c, i) => (
                  <p key={i}><b>{nameOf(c.userId, open.summary)}:</b> {c.text}</p>
                ))}
                <p className="muted">
                  {r.eliminatedId
                    ? t('replay_out', {
                        name: nameOf(r.eliminatedId, open.summary),
                        role: t(`role_${r.revealedRole ?? 'civilian'}`),
                      })
                    : t('replay_nobody')}
                </p>
              </section>
            ))}
            {open.summary.mrWhiteGuess && (
              <p>{t('replay_guess', {
                name: nameOf(open.summary.mrWhiteGuess.userId, open.summary),
                word: open.summary.mrWhiteGuess.word,
                result: open.summary.mrWhiteGuess.correct ? '✅' : '❌',
              })}</p>
            )}
            <div className="reveal-list">
              {open.summary.players.map((p) => (
                <p key={p.userId}>{p.nickname} — {t(`role_${p.role}`)} {p.word ? `(${p.word})` : ''}</p>
              ))}
            </div>
            <button className="btn" onClick={() => setOpen(null)}>{t('close')}</button>
          </div>
        </div>
      )}
    </div>
  )
}

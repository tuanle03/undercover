import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { useT } from '../i18n'
import { Face } from '../stage/Face'
import { tierFor } from '../../../shared/tier'
import AppShell from '../components/AppShell'
import type { LeaderboardResult, LeaderRow } from '../../../shared/wire'

export default function Rank() {
  const { t } = useT()
  // Three states, not two: null is "still loading", failed is "the request
  // died", { rows: [] } is "the board really is empty". A dead request must
  // render as neither an empty leaderboard nor a spinner that never ends.
  const [board, setBoard] = useState<LeaderboardResult | null>(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(() => {
    setFailed(false)
    api<LeaderboardResult>('/api/leaderboard').then(setBoard).catch(() => setFailed(true))
  }, [])
  useEffect(load, [load])

  const rows = board?.rows ?? []
  /* The server's rank is 1-based position under the same ordering the list uses,
     so it is the only correct number for someone off the list — never derive one
     from an index. In-list highlight and pinned row are the two arms of this one
     ternary, so exactly one of them can ever render. */
  const pinned = board?.me && !rows.some((r) => r.userId === board.me!.userId) ? board.me : null

  const row = (r: LeaderRow, n: number, mine: boolean) => (
    <div key={r.userId} className={`it${mine ? ' me' : ''}`}>
      <span className={`n${n <= 3 ? ' top' : ''}`}>{n}</span>
      <Face idx={r.avatarIdx} size={28} />
      <span className="grow">{r.displayName}</span>
      <span className={`tier ${tierFor(r.coins)}`}>{t(`tier_${tierFor(r.coins)}`)}</span>
      <span className="w">{r.wins}</span>
      <span className="p">{r.played}</span>
      <span className="coin c"><i />{r.coins}</span>
    </div>
  )

  return (
    <AppShell title={t('nav_rank')}>
      <div className="card stack rankcard">
        <div>
          <h1>{t('rank_title')}</h1>
          {/* The endpoint returns no population, so the subtitle names the list
              ("top 50") rather than asserting a player count it cannot back. */}
          <p className="u-dim u-small">{board ? t('rank_sub') : failed ? t('rank_failed') : '—'}</p>
        </div>
        {/* Gated on `board`: an empty table under column headers reads as
            "nobody is ranked", which a dead request has not earned. */}
        {board && <div className="list rank">
          <div className="it head u-label">
            <span className="n">#</span>
            <span className="grow">{t('rank_player')}</span>
            <span className="tierpad" aria-hidden="true" />
            <span className="w">{t('rank_wins')}</span>
            <span className="p">{t('rank_played')}</span>
            <span className="c">{t('stat_coins')}</span>
          </div>
          {rows.map((r, i) => {
            // My own number comes from the server even here, where i + 1 would
            // agree: no player ever reads a rank this client worked out.
            const mine = r.userId === board.me?.userId
            return row(r, mine ? board.me!.rank : i + 1, mine)
          })}
        </div>}
        {pinned && <div className="list rank pinned">{row(pinned, pinned.rank, true)}</div>}
        {/* A failed fetch used to look exactly like a slow one, forever. The
            retry is the point: the screen is reachable from a nav tab. */}
        {failed && <button className="btn" onClick={load}>{t('rank_retry')}</button>}
      </div>
    </AppShell>
  )
}

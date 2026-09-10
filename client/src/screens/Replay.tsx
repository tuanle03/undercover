import { useEffect, useState } from 'react'
import { api } from '../api'
import { useT } from '../i18n'
import { navigate } from '../router'
import { Face } from '../stage/Face'
import { guessLine, nameOf, replayHeadline, replayReason, verdictLine } from './replay-format'
import type { Role } from '../../../shared/types'
import type { ReplayView } from '../../../shared/wire'

const roleClass = (r: Role) => (r === 'civilian' ? 'civ' : r === 'undercover' ? 'uc' : 'mw')

export default function Replay({ id }: { id: string }) {
  const { t } = useT()
  /* Four states, not two: `v` null with no error is "still loading"; 'gone' is
     the endpoint's 404; 'failed' is a request that died. A dead request must not
     render as "that match could not be found" — it is not a statement about the
     match at all. Same shape as /rank's board/failed pair. */
  const [v, setV] = useState<ReplayView | null>(null)
  const [err, setErr] = useState<'gone' | 'failed' | null>(null)

  useEffect(() => {
    setV(null)
    setErr(null)
    /* The endpoint 404s both for a match that does not exist and for one this
       player did not sit in — it is seat-gated, and deliberately says no more
       than that. The client cannot tell the two apart, so one message covers
       both rather than guessing which happened. */
    api<ReplayView>(`/api/matches/${id}`)
      .then(setV)
      .catch((e: Error) => setErr(e.message === 'NOT_FOUND' ? 'gone' : 'failed'))
  }, [id])

  const back = (
    <button className="btn ghost sm" onClick={() => navigate('/me', { replace: true })}>{t('back')}</button>
  )

  if (!v) {
    return (
      <div className="replaydrawer">
        <div className="card paper stack">
          {back}
          <p className="u-dim">{err === 'gone' ? t('replay_gone') : err === 'failed' ? t('replay_failed') : '—'}</p>
        </div>
      </div>
    )
  }

  const head = replayHeadline(v, t)
  const guess = guessLine(v.summary, t)
  /* undefined, not 0: an author with no seat in the record is unknown, and
     nameOf already says so with a dash. Avatar 0 is a real player's face. */
  const avatarOf = (uid: string) => v.summary.players.find((p) => p.userId === uid)?.avatarIdx

  return (
    <div className="replaydrawer">
      <div className="card paper stack">
        {back}
        <div className={`big-res ${head.won ? 'win' : 'lose'}`}>{head.text}</div>
        {/* resultReason returns the side line alone when the match recorded no
            reason — matches older than this phase have none, and there is no
            dangling separator to trim here. */}
        <div className="u-dim u-small">{replayReason(v, t)}</div>
        <div className="row between">
          <span className="u-label">{t('replay_earned')}</span>
          <span className="coin lg"><i />+{v.me.coins}</span>
        </div>
        <div className="reveal">
          {v.summary.players.map((p) => (
            <div key={p.userId} className={roleClass(p.role)}>
              <Face idx={p.avatarIdx} size={40} />
              <span>{p.nickname}</span>
              <span className="rl">{t(`role_${p.role}`)}</span>
              {p.word && <span className="u-dim">{p.word}</span>}
            </div>
          ))}
        </div>
      </div>

      {v.summary.rounds.map((r) => (
        <section key={r.round} className="card stack">
          <h3>{t('round_n', { n: r.round })}</h3>
          {r.clues.map((c, i) => (
            <div key={i} className="cluebubble">
              {avatarOf(c.userId) === undefined
                ? <span className="noface" />
                : <Face idx={avatarOf(c.userId)!} size={28} />}
              {/* The clue is what the player typed. The name goes above it, not
                  prefixed into the sentence, which would change what they said. */}
              <div>
                <div className="u-small u-dim">{nameOf(c.userId, v.summary)}</div>
                <p>{c.text}</p>
              </div>
            </div>
          ))}
          <div className="rolechip">{verdictLine(r, v.summary, t)}</div>
        </section>
      ))}
      {guess && <p className="u-dim">{guess}</p>}
    </div>
  )
}

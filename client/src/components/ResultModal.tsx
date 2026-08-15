import { useEffect, useRef, useState } from 'react'
import { useGame } from '../game'
import { chime, thud, tick } from '../sound'
import { useT } from '../i18n'
import { AgentFace } from '../scene/AgentSvg'

const ROLE_COLOR = { civilian: 'var(--good)', undercover: 'var(--accent)', mrwhite: 'var(--mrwhite)' } as const

/**
 * The Verdict — one orchestrated beat, ~4-6s on the normal path:
 * tallies race (staggered) -> conditional suspense hold (only when the top
 * two are within one vote) -> ELIMINATED stamp -> role flip. Tap anywhere
 * to fast-forward your own view; server pacing is unaffected. A tie/skip
 * round collapses to a single quiet card: no ritual when nothing happened.
 */
export default function ResultModal() {
  const { state } = useGame()
  const { t } = useT()
  // steps: 0 bars racing · 1 suspense hold · 2 stamp · 3 role flip / done
  const [step, setStep] = useState(0)
  const timers = useRef<number[]>([])

  const lr = state?.lastResult
  const eliminatedId = lr?.eliminatedId

  useEffect(() => {
    if (!lr || !eliminatedId) return
    const byTarget = new Map<string, number>()
    for (const v of lr.votes) byTarget.set(v.target, (byTarget.get(v.target) ?? 0) + 1)
    const counts = [...byTarget.entries()]
      .filter(([k]) => k !== 'skip')
      .map(([, n]) => n)
      .sort((a, b) => b - a)
    const close = counts.length >= 2 && counts[0] - counts[1] <= 1
    const hold = close ? 1100 : 0
    const at = (ms: number, s: number, fx?: () => void) =>
      timers.current.push(window.setTimeout(() => { setStep(s); fx?.() }, ms))
    if (close) at(1500, 1, tick)
    at(1500 + hold, 2, thud)
    at(2050 + hold, 3, chime)
    const cleanup = timers.current
    return () => cleanup.forEach(clearTimeout)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lr])

  if (!state || !lr) return null
  const revealedRole = lr.revealedRole
  const { players } = state
  const name = (id: string) => players.find((p) => p.id === id)?.nickname ?? '?'
  const face = (id: string, size = 22) => {
    const p = players.find((x) => x.id === id)
    return p ? <AgentFace idx={p.avatarIdx} size={size} /> : <span>❔</span>
  }

  // tie / skip round: one quiet card, no ritual
  if (!eliminatedId) {
    return (
      <div className="result card" style={{ textAlign: 'center' }}>
        <h2>{t('nobody_out')}</h2>
      </div>
    )
  }

  const byTarget = new Map<string, string[]>()
  for (const v of lr.votes) byTarget.set(v.target, [...(byTarget.get(v.target) ?? []), v.voterId])
  const rows = [...byTarget.entries()].filter(([k]) => k !== 'skip').sort((a, b) => b[1].length - a[1].length)
  const skipVoters = byTarget.get('skip') ?? []
  const maxVotes = Math.max(1, ...rows.map(([, v]) => v.length))

  const skipAhead = () => {
    timers.current.forEach(clearTimeout)
    setStep(3)
  }

  return (
    <div className={`result card verdict-card ${step === 1 ? 'tense' : ''}`} onClick={skipAhead}>
      <h2 style={{ textAlign: 'center' }}>{t('vote_result')}</h2>
      <div className="result-rows">
        {rows.map(([target, voters], i) => (
          <div key={target} className="tally-row" style={{ animationDelay: `${i * 0.15}s` }}>
            {face(target)}
            <span className="tally-name">{name(target)}</span>
            <span
              className={`tally-bar ${i === 0 ? 'hot' : ''}`}
              style={{ width: `${(voters.length / maxVotes) * 50}%`, transitionDelay: `${0.2 + i * 0.15}s` }}
            />
            <strong className="tally-n">{voters.length}</strong>
          </div>
        ))}
        {skipVoters.length > 0 && (
          <div className="tally-row" style={{ animationDelay: `${rows.length * 0.15}s` }}>
            <span className="tally-name muted">{t('skip_label')}</span>
            <span className="tally-bar dim" style={{ width: `${(skipVoters.length / maxVotes) * 50}%` }} />
            <strong className="tally-n">{skipVoters.length}</strong>
          </div>
        )}
      </div>
      {step === 1 && <p className="suspense-hint">{t('wait_last')}</p>}
      {step >= 2 && (
        <div className="verdict-final">
          {face(eliminatedId, 52)}
          <div className="verdict-name">{name(eliminatedId)}</div>
          <span className="stamp">{t('eliminated_stamp')}</span>
          {step >= 3 && revealedRole && (
            <div className="role-flip">
              <div className="role-flip-inner">
                <i className="rf-front">TOP SECRET</i>
                <i className="rf-back" style={{ background: ROLE_COLOR[revealedRole] }}>{t(`role_${revealedRole}`)}</i>
              </div>
            </div>
          )}
        </div>
      )}
      {step < 3 && <p className="tap-skip">{t('tap_continue')}</p>}
    </div>
  )
}

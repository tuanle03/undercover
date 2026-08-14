import { useGame } from '../game'
import { useT } from '../i18n'
import { AgentFace } from '../scene/AgentSvg'

const ROLE_COLOR = { civilian: 'var(--good)', undercover: 'var(--accent)', mrwhite: 'var(--mrwhite)' } as const

export default function ResultModal() {
  const { state } = useGame()
  const { t } = useT()
  if (!state?.lastResult) return null
  const { votes, eliminatedId, revealedRole } = state.lastResult
  const { players } = state
  const name = (id: string) => players.find((p) => p.id === id)?.nickname ?? '?'
  const avatar = (id: string, size = 22) => {
    const p = players.find((x) => x.id === id)
    return p ? <AgentFace idx={p.avatarIdx} size={size} style={{ verticalAlign: -5 }} /> : '❔'
  }
  const byTarget = new Map<string, string[]>()
  for (const v of votes) byTarget.set(v.target, [...(byTarget.get(v.target) ?? []), v.voterId])
  const rows = [...byTarget.entries()].sort((a, b) => b[1].length - a[1].length)

  return (
    <div className="result card">
      <h2 style={{ textAlign: 'center' }}>{t('vote_result')}</h2>
      <div className="result-rows">
        {rows.map(([target, voters], i) => (
          <div key={target} className="result-row" style={{ animationDelay: `${i * 0.2}s` }}>
            <span style={{ flex: 1 }}>{target === 'skip' ? t('skip_label') : <>{avatar(target)} {name(target)}</>}</span>
            <span style={{ display: 'flex', gap: 2 }}>{voters.map((v) => <span key={v}>{avatar(v, 18)}</span>)}</span>
            <strong>{voters.length}</strong>
          </div>
        ))}
      </div>
      <div className="verdict" style={{ animationDelay: `${rows.length * 0.2 + 0.3}s` }}>
        {eliminatedId && revealedRole ? (
          <>
            <span style={{ display: 'inline-block' }}>{avatar(eliminatedId, 56)}</span>
            <h2>
              {name(eliminatedId)} {t('is_label')}{' '}
              <span style={{ color: ROLE_COLOR[revealedRole] }}>{t(`role_${revealedRole}`)}</span>
            </h2>
          </>
        ) : (
          <h2>{t('nobody_out')}</h2>
        )}
      </div>
    </div>
  )
}

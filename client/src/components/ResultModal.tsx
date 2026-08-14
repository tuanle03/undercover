import { AVATARS, useGame } from '../game'

const ROLE_LABEL = { civilian: 'Dân thường 🧑‍🌾', undercover: 'Undercover 🕵️', mrwhite: 'Mr. White 🎭' } as const
const ROLE_COLOR = { civilian: 'var(--good)', undercover: 'var(--accent)', mrwhite: 'var(--mrwhite)' } as const

export default function ResultModal() {
  const { state } = useGame()
  if (!state?.lastResult) return null
  const { votes, eliminatedId, revealedRole } = state.lastResult
  const { players } = state
  const name = (id: string) => players.find((p) => p.id === id)?.nickname ?? '?'
  const avatar = (id: string) => {
    const p = players.find((x) => x.id === id)
    return p ? AVATARS[p.avatarIdx] : '❔'
  }
  const byTarget = new Map<string, string[]>()
  for (const v of votes) byTarget.set(v.target, [...(byTarget.get(v.target) ?? []), v.voterId])
  const rows = [...byTarget.entries()].sort((a, b) => b[1].length - a[1].length)

  return (
    <div className="result card">
      <h2 style={{ textAlign: 'center' }}>Kết quả vote</h2>
      <div className="result-rows">
        {rows.map(([target, voters], i) => (
          <div key={target} className="result-row" style={{ animationDelay: `${i * 0.2}s` }}>
            <span style={{ flex: 1 }}>{target === 'skip' ? '⏭️ Skip' : `${avatar(target)} ${name(target)}`}</span>
            <span>{voters.map((v) => avatar(v)).join(' ')}</span>
            <strong>{voters.length}</strong>
          </div>
        ))}
      </div>
      <div className="verdict" style={{ animationDelay: `${rows.length * 0.2 + 0.3}s` }}>
        {eliminatedId && revealedRole ? (
          <>
            <span style={{ fontSize: 48 }}>{avatar(eliminatedId)}</span>
            <h2>
              {name(eliminatedId)} là{' '}
              <span style={{ color: ROLE_COLOR[revealedRole] }}>{ROLE_LABEL[revealedRole]}</span>
            </h2>
          </>
        ) : (
          <h2>Không ai bị loại 😶</h2>
        )}
      </div>
    </div>
  )
}

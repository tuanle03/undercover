import { useGame } from '../game'
import { useT } from '../i18n'
import { agentColor } from './AgentSvg'

/**
 * Standings as an object on the wall. Compact by default — leaders plus your own
 * line — and the full table only when you bring it closer.
 */
export default function Scoreboard({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { state } = useGame()
  const { t } = useT()
  if (!state) return null

  const ranked = [...state.players].sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
  const top = ranked[0] ? (ranked[0].score ?? 0) : 0

  // narrow wall space: show the leaders, then your line if you rank below them
  const limit = open ? ranked.length : 4
  const lead = ranked.slice(0, limit)
  const meIdx = ranked.findIndex((p) => p.id === state.you.id)
  const showGap = !open && meIdx >= limit
  const rows = showGap ? [...lead, null, ranked[meIdx]] : lead

  return (
    <button
      className="scoreboard"
      onClick={(e) => {
        e.stopPropagation()
        onToggle()
      }}
      aria-label={t('standings')}
      aria-expanded={open}
    >
      <span className="sb-hook" />
      <div className="sb-frame">
        <div className="sb-face">
          <div className="sb-title">{t('standings')}</div>
          {rows.map((p, i) =>
            p === null ? (
              <div key="gap" className="sb-gap">
                ···
              </div>
            ) : (
              <div
                key={p.id}
                className={`sb-row ${p.id === state.you.id ? 'me' : ''} ${(p.score ?? 0) === top ? 'lead' : ''}`}
              >
                <span className="sb-rank">{ranked.indexOf(p) + 1}</span>
                <span className="sb-dot" style={{ background: agentColor(p.avatarIdx) }} />
                <span className="sb-name">{p.nickname}</span>
                <span className="sb-pts">{p.score ?? 0}</span>
              </div>
            ),
          )}
        </div>
      </div>
    </button>
  )
}

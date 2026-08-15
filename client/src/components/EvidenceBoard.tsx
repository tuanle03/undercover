import { useLayoutEffect, useRef, useState } from 'react'
import { useGame } from '../game'
import { useT } from '../i18n'
import { pop } from '../sound'
import { AgentFace } from '../scene/AgentSvg'

/**
 * The evidence board: external memory of the conversation. Clues auto-pin
 * under their author grouped by round; each player may point one red
 * suspicion thread (visible to all, no rule effect, reset when voting opens).
 * Mobile: bottom sheet over the game. Wide screens: right-side panel (CSS).
 */
export default function EvidenceBoard({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, send } = useGame()
  const { t } = useT()
  const boardRef = useRef<HTMLDivElement>(null)
  const cardRefs = useRef(new Map<string, HTMLDivElement>())
  const dockRefs = useRef(new Map<string, HTMLSpanElement>())
  const [paths, setPaths] = useState<{ from: string; d: string }[]>([])

  const threads = state?.threads ?? {}
  const clues = state?.clues ?? []
  const threadCount = Object.keys(threads).length

  useLayoutEffect(() => {
    if (!open || !boardRef.current) return
    const compute = () => {
      const board = boardRef.current
      if (!board) return
      const b = board.getBoundingClientRect()
      const next: { from: string; d: string }[] = []
      for (const [from, to] of Object.entries(threads)) {
        const fromEl = dockRefs.current.get(from)
        const toEl = cardRefs.current.get(to)
        if (!fromEl || !toEl) continue
        const fr = fromEl.getBoundingClientRect()
        const tr = toEl.getBoundingClientRect()
        const x1 = fr.left - b.left + fr.width / 2
        const y1 = fr.top - b.top
        const x2 = tr.left - b.left + tr.width / 2
        const y2 = tr.top - b.top + tr.height - 6
        const mx = (x1 + x2) / 2
        const my = Math.max(y1, y2) - Math.abs(y1 - y2) * 0.25 + 14
        next.push({ from, d: `M${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}` })
      }
      setPaths(next)
    }
    compute()
    window.addEventListener('resize', compute)
    return () => window.removeEventListener('resize', compute)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, JSON.stringify(threads), clues.length, state?.players.length])

  if (!state) return null
  const { players, you, phase } = state
  const canThread = you.alive && (phase === 'describing' || phase === 'discussion')
  const myThread = threads[you.id]

  const tapSuspect = (targetId: string) => {
    if (!canThread || targetId === you.id) return
    // server toggles when re-targeting the same player
    void send('thread:set', { target: targetId }).then(() => pop(), () => {})
  }

  const cluesOf = (playerId: string) =>
    clues.filter((c) => c.playerId === playerId).slice(-3).reverse()

  return (
    <div className={`board-sheet ${open ? 'open' : ''}`} aria-hidden={!open}>
      <div className="board-scrim" onClick={onClose} />
      <div className="board-panel">
        <div className="board-grab" />
        <div className="board-head">
          <b>📌 {t('board_title')}</b>
          <span className="board-round">{t('round_n', { n: state.round })}</span>
          <button className="board-x" onClick={onClose} aria-label="close">✕</button>
        </div>
        <div className="board-cork" ref={boardRef}>
          <svg className="board-threads" aria-hidden>
            {paths.map((p) => (
              <path key={p.from} d={p.d} className={p.from === you.id ? 'mine' : ''} />
            ))}
          </svg>
          <div className="board-grid">
            {players.map((p) => (
              <div
                key={p.id}
                ref={(el) => { if (el) cardRefs.current.set(p.id, el); else cardRefs.current.delete(p.id) }}
                className={`suspect-card ${!p.alive ? 'out' : ''} ${myThread === p.id ? 'my-target' : ''}`}
                onClick={() => p.alive && tapSuspect(p.id)}
                role={canThread && p.alive && p.id !== you.id ? 'button' : undefined}
              >
                <div className="mugshot"><AgentFace idx={p.avatarIdx} size={44} /></div>
                <div className="suspect-name">{p.nickname}{p.id === you.id ? t('you_suffix') : ''}</div>
                {!p.alive && <span className="out-tag">✗</span>}
                <div className="clue-stack">
                  {cluesOf(p.id).map((c, i) => (
                    <div key={`${c.round}-${i}`} className="clue-note" style={{ rotate: `${((i * 7 + p.avatarIdx) % 5) - 2}deg` }}>
                      <span className="pin" />
                      <em>R{c.round}</em> “{c.text}”
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="board-dock">
            {players.filter((p) => p.alive).map((p) => (
              <span
                key={p.id}
                ref={(el) => { if (el) dockRefs.current.set(p.id, el); else dockRefs.current.delete(p.id) }}
                className={threads[p.id] ? 'threading' : ''}
              >
                <AgentFace idx={p.avatarIdx} size={24} />
              </span>
            ))}
          </div>
        </div>
        <p className="board-hint">
          {clues.length === 0
            ? t('board_empty')
            : canThread
              ? myThread
                ? t('board_hint_set', { name: players.find((p) => p.id === myThread)?.nickname ?? '?' })
                : t('board_hint')
              : threadCount > 0
                ? t('board_watch')
                : t('board_memory')}
        </p>
      </div>
    </div>
  )
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { useGame } from '../game'
import { usePrevious } from '../hooks'
import { useT, renderSysMessage } from '../i18n'

type Note = { text: string; kick?: string; kind?: 'good' | 'alert'; big?: boolean; ms: number }

/**
 * Every instruction, phase call and system beat lands in the middle of the table,
 * where players are already looking — not in a screen corner.
 */
export default function TableNote() {
  const { state, chat } = useGame()
  const { t } = useT()
  const [note, setNote] = useState<Note | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const prevPhase = usePrevious(state?.phase)
  const prevRound = usePrevious(state?.round)

  const show = (n: Note) => {
    window.clearTimeout(timer.current)
    setNote(n)
    if (n.ms > 0) timer.current = window.setTimeout(() => setNote(null), n.ms)
  }

  const lastSystem = useMemo(() => {
    for (let i = chat.length - 1; i >= 0; i--) if (chat[i].playerId === 'system') return chat[i]
    return undefined
  }, [chat])

  // a new round announces itself on the felt
  useEffect(() => {
    if (!state || prevRound === undefined || state.round === prevRound) return
    show({ text: t('round_n', { n: state.round }), big: true, ms: 1900 })
  }, [state?.round]) // eslint-disable-line react-hooks/exhaustive-deps

  // phase changes carry their own instruction
  useEffect(() => {
    if (!state || !prevPhase || prevPhase === state.phase) return
    if (state.phase === 'voting') show({ text: t('vote_tap_hint'), kick: t('phase_voting'), ms: 4000 })
    else if (state.phase === 'discussion') show({ text: t('phase_discussion'), ms: 1600 })
    else if (state.phase === 'describing') show({ text: t('phase_describing'), ms: 1600 })
  }, [state?.phase]) // eslint-disable-line react-hooks/exhaustive-deps

  // system beats (joins, eliminations, results) surface here too
  useEffect(() => {
    if (!lastSystem || Date.now() - lastSystem.ts >= 3000) return
    show({ text: renderSysMessage(t, lastSystem), ms: 3000 })
  }, [lastSystem?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => window.clearTimeout(timer.current), [])

  if (!note) return <div className="table-note" aria-hidden />
  return (
    <div
      className={`table-note on ${note.big ? 'big' : ''} ${note.kind ?? ''}`}
      role="status"
      aria-live="polite"
    >
      {note.kick && <div className="tn-kick">{note.kick}</div>}
      <div className="tn-body">{note.text}</div>
    </div>
  )
}

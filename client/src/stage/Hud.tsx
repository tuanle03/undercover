import { useEffect, useState } from 'react'
import type { Phase } from '../../../shared/types'
import { useGame } from '../game'
import { useT } from '../i18n'
import { fmtClock, phaseSub } from './hud-format'

export const PHASE_KEY: Record<Phase, string> = {
  lobby: 'phase_lobby',
  reveal: 'phase_reveal',
  describing: 'phase_describing',
  discussion: 'phase_discussion',
  voting: 'phase_voting',
  result: 'phase_result',
  mrwhite_guess: 'phase_mrwhite',
  game_over: 'phase_gameover',
}
/* reveal is on a real server timer too (settings.revealSecs) and the dossier has no
   clock of its own; mrwhite_guess is absent because MrWhiteCard draws #whitetimer. */
const TIMED: Phase[] = ['reveal', 'describing', 'discussion', 'voting']

/* one toast for the whole stage; anything may raise it */
export const toast = (msg: string) => window.dispatchEvent(new CustomEvent('uc:toast', { detail: msg }))

export async function copyInvite(code: string, t: (k: string) => string): Promise<void> {
  const url = `${location.origin}/r/${code}`
  if (navigator.share) {
    await navigator.share({ title: 'Undercover', text: t('share_text'), url }).catch(() => {})
    return
  }
  try {
    await navigator.clipboard.writeText(url)
    toast(t('copied_link'))
  } catch {
    toast(url)
  }
}

function Toast() {
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => {
    let timer = 0
    const on = (e: Event) => {
      setMsg((e as CustomEvent<string>).detail)
      clearTimeout(timer)
      timer = window.setTimeout(() => setMsg(null), 2000)
    }
    window.addEventListener('uc:toast', on)
    return () => {
      window.removeEventListener('uc:toast', on)
      clearTimeout(timer)
    }
  }, [])
  return <div className={`toast ${msg ? 'on' : ''}`} role="status">{msg}</div>
}

export function HudTop({ left, onMenu, connected }: { left: number; onMenu: () => void; connected: boolean }) {
  const { state } = useGame()
  const { t } = useT()
  if (!state) return null
  const sub = phaseSub(state, t)
  const timed = TIMED.includes(state.phase) && !!state.phaseEndsAt
  return (
    <>
      <div className="hud-top">
        <button className="roomchip" onClick={() => void copyInvite(state.code, t)} title={t('code_tip')} aria-label={t('room_code')}>
          <span className={`dot ${connected ? '' : 'off'}`} />
          {state.code}
          <svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></svg>
        </button>
        <div className="phasepill">
          <span>
            <span className="label">{t(PHASE_KEY[state.phase])}</span>
            {sub && <span className="sub">{sub}</span>}
            {timed && <span className={`timer ${left <= 10 ? 'hot' : ''}`}>{fmtClock(left)}</span>}
          </span>
        </div>
        <button className="menubtn" onClick={onMenu} aria-label={t('menu')} aria-haspopup="dialog">⋯</button>
      </div>
      <Toast />
    </>
  )
}

import { useEffect, useState } from 'react'
import type { Phase } from '../../../shared/types'
import { LangSwitch } from '../components/AppShell'
import { useGame } from '../game'
import { useT } from '../i18n'
import { bannerFor, fmtClock, phaseSub, wordPillText } from './hud-format'
import { CONVO_MODES, type ConvoMode } from './engine'
import { useTier } from './Dock'
import { Modal } from './Modal'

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

export function MenuSheet(p: {
  open: boolean; close: () => void
  soundOn: boolean; toggleSound: () => void
  calmOn: boolean; toggleCalm: () => void
  openHow: () => void
  convoMode: ConvoMode; pickConvo: (m: ConvoMode) => void
}) {
  const { t } = useT()
  const tier = useTier()
  const { leave } = useGame()
  const [confirm, setConfirm] = useState(false)
  const row = (label: string, icon: JSX.Element, onClick: () => void, val?: string, cls = '') => (
    <button className={`row ${cls}`} onClick={onClick}>{icon}{label}{val && <span className="val">{val}</span>}</button>
  )
  return (
    <>
      <Modal open={p.open && !confirm} dismiss={p.close}>
        <div className="sheet" role="dialog" aria-label={t('menu')}>
          <div className="grab" />
          {row(t('how_title'), <svg viewBox="0 0 24 24"><path d="M9 9a3 3 0 1 1 4.6 2.5c-1 .7-1.6 1.3-1.6 2.5M12 18h.01" /></svg>, () => { p.close(); p.openHow() })}
          {row(t('menu_sound'), <svg viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4V5zM15.5 8.5a5 5 0 0 1 0 7" /></svg>, p.toggleSound, t(p.soundOn ? 'on' : 'off'))}
          {row(t('calm_mode'), <svg viewBox="0 0 24 24"><path d="M3 12h4l3-8 4 16 3-8h4" /></svg>, p.toggleCalm, t(p.calmOn ? 'on' : 'off'))}
          {/* rail layout is a per-client display preference, and only the wide
              tier has a rail to lay out — below it the conversation is a sheet */}
          {tier === 'wide' && row(
            t('wp_convo'),
            <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M15 4v16" /></svg>,
            () => p.pickConvo(CONVO_MODES[(CONVO_MODES.indexOf(p.convoMode) + 1) % CONVO_MODES.length]),
            t(`convo_${p.convoMode}`),
          )}
          <div className="row">
            <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.6 3 2.6 15 0 18M12 3c-2.6 3-2.6 15 0 18" /></svg>
            {t('menu_lang')}
            <div className="grow" />
            <LangSwitch />
          </div>
          {row(t('leave_room'), <svg viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></svg>, () => setConfirm(true), undefined, 'danger')}
        </div>
      </Modal>
      <Modal open={confirm} dismiss={() => setConfirm(false)}>
        <div className="dialog" role="alertdialog" aria-labelledby="leave-title">
          <h3 id="leave-title">{t('leave_title')}</h3>
          <p>{t('leave_body')}</p>
          <div className="actions">
            <button className="btn" onClick={() => setConfirm(false)}>{t('leave_stay')}</button>
            <button className="btn danger" onClick={() => { setConfirm(false); p.close(); leave() }}>{t('leave_room')}</button>
          </div>
        </div>
      </Modal>
    </>
  )
}

export function Banner({ override }: { override: { text: string; alert?: boolean } | null }) {
  const { state, connected } = useGame()
  const { t } = useT()
  if (!state) return null
  const b = !connected ? { text: t('banner_reconnecting'), alert: true } : (override ?? bannerFor(state, t))
  return <div className={`banner ${b?.alert ? 'alert' : ''}`} aria-live="polite">{b?.text ?? ''}</div>
}

export function WordPill() {
  const { state } = useGame()
  const { t } = useT()
  const [held, setHeld] = useState(false)
  const [pinned, setPinned] = useState(false)
  useEffect(() => { setPinned(false); setHeld(false) }, [state?.phase, state?.round])
  if (!state) return null
  const txt = wordPillText(state, t, held || pinned)
  if (!txt) return null
  const touch = matchMedia('(hover: none)').matches
  return (
    <button
      className="wordpill"
      title={t('word_peek')}
      aria-pressed={held || pinned}
      onPointerDown={() => touch && setHeld(true)}
      onPointerUp={() => touch && setHeld(false)}
      onPointerCancel={() => setHeld(false)}
      onPointerLeave={() => setHeld(false)}
      onClick={() => !touch && setPinned((v) => !v)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {txt.k && <span className="k">{txt.k}</span>}
      <span className={`w ${txt.masked ? 'mask' : ''}`}>{txt.w}</span>
      {txt.masked && <svg viewBox="0 0 24 24"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>}
    </button>
  )
}

import type { ClientRoomState, Phase, RoomSettings } from '../../../shared/types'
import { MIN_PLAYERS, MAX_PLAYERS, maxUndercoversFor } from '../../../shared/types'

type T = (key: string, params?: Record<string, string | number>) => string

export const fmtClock = (secs: number): string => {
  const s = Math.max(0, Math.floor(secs))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

const speakerOf = (st: ClientRoomState) =>
  st.phase === 'describing' ? st.players.find((p) => p.id === st.turnOrder?.[st.turnIndex ?? 0]) : undefined
const nameOf = (st: ClientRoomState, id: string | undefined, t: T) =>
  id === st.you.id ? t('you') : (st.players.find((p) => p.id === id)?.nickname ?? '?')

export function phaseSub(st: ClientRoomState, t: T): string {
  if (st.phase === 'lobby') return t('sub_players', { n: st.players.length, max: MAX_PLAYERS })
  if (st.phase === 'describing') {
    const sp = speakerOf(st)
    if (!sp) return ''
    return sp.id === st.you.id ? t('sub_turn_you') : t('sub_turn_of', { name: sp.nickname })
  }
  if (st.phase === 'voting') {
    const alive = st.players.filter((p) => p.alive)
    return t('sub_voted', { a: alive.filter((p) => p.hasVoted).length, b: alive.length })
  }
  return ''
}

export function bannerFor(st: ClientRoomState, t: T): { text: string; alert?: boolean } | null {
  switch (st.phase) {
    case 'lobby': {
      const guests = st.players.filter((p) => !p.isHost)
      const readyN = guests.filter((p) => p.ready).length
      if (st.players.length < MIN_PLAYERS) return { text: t('banner_need_more', { n: MIN_PLAYERS - st.players.length }) }
      const n = Math.max(st.players.length, MIN_PLAYERS)
      const badMax = maxUndercoversFor(n, st.settings.mrWhites)
      if (st.settings.undercovers > badMax) return { text: t('too_many_bad_for', { n, max: badMax }), alert: true }
      if (readyN < guests.length) return { text: t('banner_ready_count', { a: readyN, b: guests.length }) }
      return { text: t(st.you.isHost ? 'banner_all_ready_host' : 'banner_all_ready_guest') }
    }
    case 'describing': {
      const sp = speakerOf(st)
      if (!sp) return null
      return { text: sp.id === st.you.id ? t('banner_your_turn') : t('banner_turn_of', { name: sp.nickname }) }
    }
    case 'discussion':
      return { text: t('banner_discussion') }
    case 'voting': {
      const alive = st.players.filter((p) => p.alive)
      const me = alive.find((p) => p.id === st.you.id)
      if (me?.hasVoted) return { text: t('banner_voted', { n: alive.filter((p) => !p.hasVoted).length }) }
      return { text: t('banner_voting') }
    }
    case 'mrwhite_guess':
      return { text: st.guesserId === st.you.id ? t('banner_mrwhite_you') : t('banner_mrwhite', { name: nameOf(st, st.guesserId, t) }) }
    default:
      return null
  }
}

export function wordPillText(st: ClientRoomState, t: T, revealed: boolean): { k: string; w: string; masked: boolean } | null {
  if (st.phase === 'lobby' || st.phase === 'reveal' || st.phase === 'game_over') return null
  if (!st.you.alive) return { k: '', w: t('word_out'), masked: false }
  if (st.you.role === 'mrwhite') return { k: t('your_word'), w: t('word_none'), masked: false }
  return revealed ? { k: t('your_word'), w: st.you.word ?? '…', masked: false } : { k: t('your_word'), w: '••••••', masked: true }
}

export function settingsSummary(s: RoomSettings, t: T): { k: string; v: string }[] {
  return [
    { k: t('set_uc'), v: String(s.undercovers) },
    { k: t('set_mw'), v: s.whiteNeverFirst ? t('set_mw_never_first', { n: s.mrWhites }) : String(s.mrWhites) },
    { k: t('set_pack'), v: t(`pack_${s.wordPack}`) },
    { k: t('set_time'), v: t('set_secs', { n: s.describeSecs }) },
  ]
}

export type RailTab = 'players' | 'settings' | 'chat' | 'clues'

export const railTabsFor = (phase: Phase): readonly RailTab[] =>
  phase === 'lobby' ? ['players', 'settings', 'chat'] : ['clues', 'chat', 'players']

/** The tab to show after a phase change. `prev` is undefined before the first
    room snapshot arrives — mounting mid-match must still land on that phase's
    default rather than stranding the lobby's. */
export function nextRailTab(prev: Phase | undefined, phase: Phase, tab: RailTab): RailTab {
  const tabs = railTabsFor(phase)
  if (prev === undefined || !tabs.includes(tab)) return tabs[0]
  const crossed = (prev === 'lobby') !== (phase === 'lobby')
  return crossed ? tabs[0] : tab
}

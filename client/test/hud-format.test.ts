import { describe, it, expect } from 'vitest'
import { fmtClock, phaseSub, bannerFor, wordPillText, settingsSummary, railTabsFor, nextRailTab } from '../src/stage/hud-format'
import { DEFAULT_SETTINGS, MIN_PLAYERS, type ClientRoomState, type PublicPlayer } from '../../shared/types'

/* a fake t: returns the key with params inlined so assertions read the intent */
const t = (k: string, p?: Record<string, string | number>) =>
  p ? `${k}{${Object.entries(p).map(([a, b]) => `${a}=${b}`).join(',')}}` : k

const player = (id: string, over: Partial<PublicPlayer> = {}): PublicPlayer => ({
  id, nickname: id, avatarIdx: 0, score: 0, alive: true, connected: true, ready: false, isHost: id === 'host', hasVoted: false, micOn: false, ...over,
})
const base = (over: Partial<ClientRoomState> = {}): ClientRoomState => ({
  code: 'ABCD', phase: 'lobby', round: 0, settings: DEFAULT_SETTINGS,
  you: { id: 'me', alive: true, isHost: false },
  players: [player('host'), player('me')],
  ...over,
})

describe('fmtClock', () => {
  it('formats m:ss and clamps negatives', () => {
    expect(fmtClock(21)).toBe('0:21')
    expect(fmtClock(120)).toBe('2:00')
    expect(fmtClock(-3)).toBe('0:00')
  })
})

describe('phaseSub', () => {
  it('shows player count in the lobby', () => {
    expect(phaseSub(base(), t)).toBe('sub_players{n=2,max=10}')
  })
  it('names the describer, and says "you" on your turn', () => {
    const s = base({ phase: 'describing', turnOrder: ['host', 'me'], turnIndex: 0 })
    expect(phaseSub(s, t)).toBe('sub_turn_of{name=host}')
    expect(phaseSub({ ...s, turnIndex: 1 }, t)).toBe('sub_turn_you')
  })
  it('counts votes among the living', () => {
    const s = base({ phase: 'voting', players: [player('host', { hasVoted: true }), player('me'), player('x', { alive: false })] })
    expect(phaseSub(s, t)).toBe('sub_voted{a=1,b=2}')
  })
})

describe('bannerFor', () => {
  it('asks for more players below the minimum', () => {
    expect(bannerFor(base(), t)?.text).toBe(`banner_need_more{n=${MIN_PLAYERS - 2}}`)
  })
  it('counts ready guests, then tells host vs guest what to do', () => {
    const four = [player('host'), player('me'), player('a', { ready: true }), player('b')]
    expect(bannerFor(base({ players: four }), t)?.text).toBe('banner_ready_count{a=1,b=3}')
    const ready = four.map((p) => ({ ...p, ready: true }))
    expect(bannerFor(base({ players: ready }), t)?.text).toBe('banner_all_ready_guest')
    expect(bannerFor(base({ players: ready, you: { id: 'host', alive: true, isHost: true } }), t)?.text).toBe('banner_all_ready_host')
  })
  it('warns when the undercover count exceeds the cap, before the ready check and even when all-ready', () => {
    // 4 players, mrWhites=1 -> maxUndercoversFor(4, 1) = 1, so 2 undercovers is over the cap
    const four = [player('host'), player('me'), player('a'), player('b')]
    const overCap = base({ players: four, settings: { ...DEFAULT_SETTINGS, undercovers: 2, mrWhites: 1 } })
    expect(bannerFor(overCap, t)).toEqual({ text: 'too_many_bad_for{n=4,max=1}', alert: true })
    const readyOverCap = base({ players: four.map((p) => ({ ...p, ready: true })), settings: { ...DEFAULT_SETTINGS, undercovers: 2, mrWhites: 1 } })
    expect(bannerFor(readyOverCap, t)).toEqual({ text: 'too_many_bad_for{n=4,max=1}', alert: true })
    // below MIN_PLAYERS still wins over the cap warning
    const tooFew = base({ players: [player('host'), player('me')], settings: { ...DEFAULT_SETTINGS, undercovers: 2, mrWhites: 1 } })
    expect(bannerFor(tooFew, t)?.text).toBe(`banner_need_more{n=${MIN_PLAYERS - 2}}`)
  })
  it('describes turns, voting state and Mr. White', () => {
    const d = base({ phase: 'describing', turnOrder: ['host', 'me'], turnIndex: 1 })
    expect(bannerFor(d, t)?.text).toBe('banner_your_turn')
    expect(bannerFor({ ...d, turnIndex: 0 }, t)?.text).toBe('banner_turn_of{name=host}')
    const v = base({ phase: 'voting', players: [player('host'), player('me', { hasVoted: true }), player('a')] })
    expect(bannerFor(v, t)?.text).toBe('banner_voted{n=2}')
    expect(bannerFor({ ...v, players: [player('host'), player('me'), player('a')] }, t)?.text).toBe('banner_voting')
    const w = base({ phase: 'mrwhite_guess', guesserId: 'host' })
    expect(bannerFor(w, t)?.text).toBe('banner_mrwhite{name=host}')
    expect(bannerFor({ ...w, guesserId: 'me' }, t)?.text).toBe('banner_mrwhite_you')
  })
  it('is silent during reveal, result and game over', () => {
    for (const phase of ['reveal', 'result', 'game_over'] as const) expect(bannerFor(base({ phase }), t)).toBeNull()
  })
})

describe('wordPillText', () => {
  it('hides in lobby, reveal and game over', () => {
    for (const phase of ['lobby', 'reveal', 'game_over'] as const) expect(wordPillText(base({ phase }), t, true)).toBeNull()
  })
  it('masks the word until revealed', () => {
    const s = base({ phase: 'describing', you: { id: 'me', alive: true, isHost: false, role: 'civilian', word: 'cà phê' } })
    expect(wordPillText(s, t, false)).toEqual({ k: 'your_word', w: '••••••', masked: true })
    expect(wordPillText(s, t, true)).toEqual({ k: 'your_word', w: 'cà phê', masked: false })
  })
  it('tells Mr. White and eliminated players the truth without masking', () => {
    const mw = base({ phase: 'discussion', you: { id: 'me', alive: true, isHost: false, role: 'mrwhite' } })
    expect(wordPillText(mw, t, false)).toEqual({ k: 'your_word', w: 'word_none', masked: false })
    const out = base({ phase: 'voting', you: { id: 'me', alive: false, isHost: false, role: 'civilian', word: 'x' } })
    expect(wordPillText(out, t, false)).toEqual({ k: '', w: 'word_out', masked: false })
  })
})

describe('settingsSummary', () => {
  it('lists undercovers, Mr. White, pack and describe time', () => {
    const rows = settingsSummary({ ...DEFAULT_SETTINGS, undercovers: 2, mrWhites: 1, describeSecs: 30, wordPack: 'vi', whiteNeverFirst: true }, t)
    expect(rows).toEqual([
      { k: 'set_uc', v: '2' },
      { k: 'set_mw', v: 'set_mw_never_first{n=1}' },
      { k: 'set_pack', v: 'pack_vi' },
      { k: 'set_time', v: 'set_secs{n=30}' },
    ])
  })
})

describe('railTabsFor', () => {
  it('offers players/settings/chat in the lobby, clues/chat/players otherwise', () => {
    expect(railTabsFor('lobby')).toEqual(['players', 'settings', 'chat'])
    expect(railTabsFor('describing')).toEqual(['clues', 'chat', 'players'])
    expect(railTabsFor('voting')).toEqual(['clues', 'chat', 'players'])
  })
})

describe('nextRailTab', () => {
  it('lands on the phase default on first snapshot', () => {
    expect(nextRailTab(undefined, 'lobby', 'players')).toBe('players')
    expect(nextRailTab(undefined, 'describing', 'players')).toBe('clues')
  })
  it('resets to clues on leaving the lobby and players on returning', () => {
    expect(nextRailTab('lobby', 'describing', 'settings')).toBe('clues')
    expect(nextRailTab('describing', 'lobby', 'clues')).toBe('players')
  })
  it('leaves the tab alone across an intra-game phase change', () => {
    expect(nextRailTab('describing', 'voting', 'chat')).toBe('chat')
  })
  it('falls back to the current set\'s default when the tab is not in it', () => {
    expect(nextRailTab('lobby', 'lobby', 'clues')).toBe('players')
    expect(nextRailTab('describing', 'describing', 'settings')).toBe('clues')
  })
})

import { describe, it, expect } from 'vitest'
import { DEFAULT_SETTINGS } from '../../shared/types'
import {
  clampSettings, validateStart, assignRoles, tallyVotes, checkWin, normalizeGuess,
} from '../src/rules'

describe('clampSettings', () => {
  it('clamps to limits and rounds', () => {
    const s = clampSettings({ undercovers: 99, votingSecs: 1, discussionSecs: 90.7 }, DEFAULT_SETTINGS)
    expect(s.undercovers).toBe(3)
    expect(s.votingSecs).toBe(15)
    expect(s.discussionSecs).toBe(91)
  })
  it('ignores junk values', () => {
    const s = clampSettings({ mrWhites: NaN as number, guessSecs: 'x' as unknown as number }, DEFAULT_SETTINGS)
    expect(s.mrWhites).toBe(DEFAULT_SETTINGS.mrWhites)
    expect(s.guessSecs).toBe(DEFAULT_SETTINGS.guessSecs)
  })
})

describe('clampSettings wordPack', () => {
  it('accepts known packs and rejects junk', () => {
    expect(clampSettings({ wordPack: 'en' } as any, DEFAULT_SETTINGS).wordPack).toBe('en')
    expect(clampSettings({ wordPack: 'xx' } as any, DEFAULT_SETTINGS).wordPack).toBe('vi')
  })
})

describe('validateStart', () => {
  it('needs 4-10 players', () => {
    expect(validateStart(3, DEFAULT_SETTINGS)).toBe('NEED_MIN_PLAYERS')
    expect(validateStart(11, DEFAULT_SETTINGS)).toBe('TOO_MANY_PLAYERS')
  })
  it('allows an even split under the new cap', () => {
    // 4 players, 1 UC + 1 MrW = 2 bad vs 2 good -> now valid with floor(n/2) cap
    expect(validateStart(4, { ...DEFAULT_SETTINGS, mrWhites: 0 })).toBeNull()
    expect(validateStart(5, DEFAULT_SETTINGS)).toBeNull()
    expect(validateStart(7, { ...DEFAULT_SETTINGS, undercovers: 3, mrWhites: 0 })).toBeNull()
    expect(validateStart(6, { ...DEFAULT_SETTINGS, undercovers: 3, mrWhites: 0 })).toBeNull()
  })

  it('allows up to floor(n/2) bad players', () => {
    expect(validateStart(6, { ...DEFAULT_SETTINGS, undercovers: 3, mrWhites: 0 })).toBeNull()
    expect(validateStart(6, { ...DEFAULT_SETTINGS, undercovers: 2, mrWhites: 1 })).toBeNull()
    expect(validateStart(4, { ...DEFAULT_SETTINGS, undercovers: 1, mrWhites: 1 })).toBeNull()
    expect(validateStart(10, { ...DEFAULT_SETTINGS, undercovers: 3, mrWhites: 2 })).toBeNull()
  })

  it('rejects more than floor(n/2) bad players', () => {
    expect(validateStart(5, { ...DEFAULT_SETTINGS, undercovers: 3, mrWhites: 0 })).toBe('TOO_MANY_BAD')
    expect(validateStart(7, { ...DEFAULT_SETTINGS, undercovers: 3, mrWhites: 2 })).toBe('TOO_MANY_BAD')
  })

  it('rejects a game with no bad player at all', () => {
    expect(validateStart(6, { ...DEFAULT_SETTINGS, undercovers: 0, mrWhites: 0 })).toBeTruthy()
  })
})

describe('assignRoles', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f']
  it('assigns exact counts', () => {
    const roles = assignRoles(ids, { ...DEFAULT_SETTINGS, undercovers: 2, mrWhites: 1 })
    const list = [...roles.values()]
    expect(list.filter((r) => r === 'undercover')).toHaveLength(2)
    expect(list.filter((r) => r === 'mrwhite')).toHaveLength(1)
    expect(list.filter((r) => r === 'civilian')).toHaveLength(3)
    expect(roles.size).toBe(6)
  })
  it('is deterministic given a seeded rand', () => {
    const rand = () => 0.5
    const a = assignRoles(ids, DEFAULT_SETTINGS, rand)
    const b = assignRoles(ids, DEFAULT_SETTINGS, rand)
    expect([...a.entries()]).toEqual([...b.entries()])
  })
})

describe('tallyVotes', () => {
  it('eliminates the unique max target', () => {
    const r = tallyVotes([
      { voterId: 'a', target: 'b' },
      { voterId: 'c', target: 'b' },
      { voterId: 'b', target: 'skip' },
    ])
    expect(r.eliminatedId).toBe('b')
    expect(r.counts).toEqual({ b: 2, skip: 1 })
  })
  it('tie between players -> nobody eliminated', () => {
    const r = tallyVotes([
      { voterId: 'a', target: 'b' },
      { voterId: 'b', target: 'a' },
    ])
    expect(r.eliminatedId).toBeNull()
  })
  it('skip >= max -> nobody eliminated', () => {
    const r = tallyVotes([
      { voterId: 'a', target: 'skip' },
      { voterId: 'b', target: 'skip' },
      { voterId: 'c', target: 'a' },
    ])
    expect(r.eliminatedId).toBeNull()
  })
  it('all skip -> nobody eliminated', () => {
    expect(tallyVotes([{ voterId: 'a', target: 'skip' }]).eliminatedId).toBeNull()
  })
})

describe('checkWin', () => {
  const p = (alive: boolean, role: 'civilian' | 'undercover' | 'mrwhite') => ({ alive, role })
  it('civilians win when all bad are dead', () => {
    expect(checkWin([p(true, 'civilian'), p(true, 'civilian'), p(false, 'undercover'), p(false, 'mrwhite')]))
      .toBe('civilian')
  })
  it('bad team wins at <=2 alive with a bad player alive', () => {
    expect(checkWin([p(true, 'civilian'), p(true, 'undercover'), p(false, 'civilian'), p(false, 'civilian')]))
      .toBe('undercover')
  })
  it('game continues otherwise', () => {
    expect(checkWin([p(true, 'civilian'), p(true, 'civilian'), p(true, 'undercover'), p(false, 'civilian')]))
      .toBeNull()
  })
})

describe('normalizeGuess', () => {
  it('lowercases, trims, collapses spaces', () => {
    expect(normalizeGuess('  Cà   Phê ')).toBe('cà phê')
  })
})

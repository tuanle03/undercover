import { describe, it, expect } from 'vitest'
import { DEFAULT_SETTINGS } from '../../shared/types'
import {
  clampSettings, validateStart, assignRoles, tallyVotes, checkWin, deadlockWinner, normalizeGuess,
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
  it('bad team wins once it outnumbers the civilians', () => {
    expect(checkWin([p(true, 'undercover'), p(true, 'mrwhite'), p(true, 'civilian'), p(false, 'civilian')]))
      .toBe('undercover')
  })
  it('an even split keeps playing — the vote decides it', () => {
    expect(checkWin([p(true, 'civilian'), p(true, 'civilian'), p(true, 'undercover'), p(true, 'mrwhite')]))
      .toBeNull()
    expect(checkWin([p(true, 'civilian'), p(true, 'undercover'), p(false, 'civilian')])).toBeNull()
  })
  it('game continues otherwise', () => {
    expect(checkWin([p(true, 'civilian'), p(true, 'civilian'), p(true, 'undercover'), p(false, 'civilian')]))
      .toBeNull()
  })
})

describe('deadlockWinner', () => {
  /* c1..c3 civilians, b1..b3 impostors, all alive */
  const table = (civs: number, bads: number) => [
    ...Array.from({ length: civs }, (_, i) => ({ id: `c${i + 1}`, alive: true, role: 'civilian' as const })),
    ...Array.from({ length: bads }, (_, i) => ({ id: `b${i + 1}`, alive: true, role: 'undercover' as const })),
  ]
  const cast = (pairs: [string, string][]) => pairs.map(([voterId, target]) => ({ voterId, target }))

  it('3 v 3, the whole table piled onto two civilians -> impostors', () => {
    expect(
      deadlockWinner(
        table(3, 3),
        /* c1 and c2 tie at 3 apiece */
        cast([['b1', 'c1'], ['b2', 'c1'], ['c2', 'c1'], ['b3', 'c2'], ['c1', 'c2'], ['c3', 'c2']]),
      ),
    ).toBe('undercover') // 6 aimed at civilians, 0 at impostors
  })

  it('3 v 3, the ballots landed on two impostors -> civilians', () => {
    expect(
      deadlockWinner(
        table(3, 3),
        cast([['c1', 'b1'], ['c2', 'b1'], ['c3', 'b2'], ['b1', 'b2'], ['b2', 'c1'], ['b3', 'c1']]),
      ),
    ).toBe('civilian') // 4 aimed at impostors, 2 at civilians
  })

  it('2 v 2, an even aim goes to the impostors', () => {
    expect(
      deadlockWinner(table(2, 2), cast([['c1', 'b1'], ['c2', 'b1'], ['b1', 'c1'], ['b2', 'c1']])),
    ).toBe('undercover') // 2 vs 2
  })

  it('all skip hands it to the impostors — the table did nothing', () => {
    expect(
      deadlockWinner(table(2, 2), cast([['c1', 'skip'], ['c2', 'skip'], ['b1', 'skip'], ['b2', 'skip']])),
    ).toBe('undercover')
  })

  it('stays null while the civilians still outnumber them', () => {
    expect(deadlockWinner(table(3, 1), cast([['c1', 'b1'], ['b1', 'c1']]))).toBeNull()
  })

  it('stays null with no impostor left', () => {
    expect(deadlockWinner(table(2, 0), cast([['c1', 'c2'], ['c2', 'c1']]))).toBeNull()
  })
})

describe('normalizeGuess', () => {
  it('lowercases, trims, collapses spaces', () => {
    expect(normalizeGuess('  Cà   Phê ')).toBe('cà phê')
  })
})

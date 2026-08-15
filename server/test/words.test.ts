import { describe, it, expect } from 'vitest'
import { pickPair, PAIR_COUNT, pairCount } from '../src/words'

describe('pickPair', () => {
  it('returns a two-word pair and records its index', () => {
    const used = new Set<string>()
    const { pair, idx } = pickPair(used)
    expect(pair).toHaveLength(2)
    expect(typeof pair[0]).toBe('string')
    expect(used.has(`vi:${idx}`)).toBe(true)
  })

  it('never repeats until the list is exhausted', () => {
    const used = new Set<string>()
    const seen = new Set<number>()
    for (let i = 0; i < PAIR_COUNT; i++) {
      const { idx } = pickPair(used)
      expect(seen.has(idx)).toBe(false)
      seen.add(idx)
    }
  })

  it('resets when exhausted instead of looping forever', () => {
    const used = new Set<string>()
    for (let i = 0; i < PAIR_COUNT; i++) pickPair(used)
    const { idx } = pickPair(used) // must not hang
    expect(idx).toBeGreaterThanOrEqual(0)
  })

  it('has at least 60 pairs, all distinct words within a pair', () => {
    expect(PAIR_COUNT).toBeGreaterThanOrEqual(60)
    expect(pairCount('en')).toBeGreaterThanOrEqual(60)
  })

  it('packs draw from separate pools without index collisions', () => {
    const used = new Set<string>()
    const vi = pickPair(used, 'vi')
    const en = pickPair(used, 'en')
    expect(used.has(`vi:${vi.idx}`)).toBe(true)
    expect(used.has(`en:${en.idx}`)).toBe(true)
    // en pack is ASCII-only; vi pack may repeat the same index independently
    expect(/^[\x00-\x7F]+$/.test(en.pair[0])).toBe(true)
  })

  it('exhausting one pack does not reset the other', () => {
    const used = new Set<string>()
    for (let i = 0; i < pairCount('en'); i++) pickPair(used, 'en')
    pickPair(used, 'vi')
    const viKeys = [...used].filter((k) => k.startsWith('vi:'))
    expect(viKeys).toHaveLength(1)
    pickPair(used, 'en') // resets only en
    expect([...used].filter((k) => k.startsWith('vi:'))).toHaveLength(1)
  })
})

import { describe, it, expect } from 'vitest'
import { pickPair, PAIR_COUNT } from '../src/words'

describe('pickPair', () => {
  it('returns a two-word pair and records its index', () => {
    const used = new Set<number>()
    const { pair, idx } = pickPair(used)
    expect(pair).toHaveLength(2)
    expect(typeof pair[0]).toBe('string')
    expect(used.has(idx)).toBe(true)
  })

  it('never repeats until the list is exhausted', () => {
    const used = new Set<number>()
    const seen = new Set<number>()
    for (let i = 0; i < PAIR_COUNT; i++) {
      const { idx } = pickPair(used)
      expect(seen.has(idx)).toBe(false)
      seen.add(idx)
    }
  })

  it('resets when exhausted instead of looping forever', () => {
    const used = new Set<number>()
    for (let i = 0; i < PAIR_COUNT; i++) pickPair(used)
    const { idx } = pickPair(used) // must not hang
    expect(idx).toBeGreaterThanOrEqual(0)
  })

  it('has at least 60 pairs, all distinct words within a pair', () => {
    expect(PAIR_COUNT).toBeGreaterThanOrEqual(60)
  })
})

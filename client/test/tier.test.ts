import { describe, expect, it } from 'vitest'
import { tierFor } from '../../shared/tier'

describe('tierFor', () => {
  it('places the thresholds where the spec says', () => {
    expect(tierFor(0)).toBe('bronze')
    expect(tierFor(199)).toBe('bronze')
    expect(tierFor(200)).toBe('silver')   // 200 is silver, not bronze
    expect(tierFor(499)).toBe('silver')
    expect(tierFor(500)).toBe('gold')     // 500 is gold, not silver
    expect(tierFor(10000)).toBe('gold')
  })

  it('does not fall off the bottom on a negative balance', () => {
    expect(tierFor(-1)).toBe('bronze')
  })
})

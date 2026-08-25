import { describe, it, expect } from 'vitest'
import { formatMatchDate, winRate } from '../src/profile-format'

describe('winRate', () => {
  it('is zero with nothing played', () => expect(winRate(0, 0)).toBe(0))
  it('rounds to a whole percentage', () => {
    expect(winRate(3, 1)).toBe(33)
    expect(winRate(8, 5)).toBe(63)
    expect(winRate(4, 4)).toBe(100)
  })
})

describe('formatMatchDate', () => {
  it('renders a short local date in both languages', () => {
    const ts = new Date('2026-08-25T20:30:00').getTime()
    expect(formatMatchDate(ts, 'vi')).toMatch(/25/)
    expect(formatMatchDate(ts, 'en')).toMatch(/25|Aug/)
  })
})

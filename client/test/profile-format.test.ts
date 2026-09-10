import { describe, it, expect } from 'vitest'
import { formatMatchDate, relativeDay, winRate } from '../src/profile-format'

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

const at = (iso: string) => new Date(iso).getTime()

describe('relativeDay', () => {
  const now = at('2026-09-09T10:00:00')
  it('names today and yesterday', () => {
    expect(relativeDay(at('2026-09-09T01:00:00'), now, 'vi')).toBe('Hôm nay')
    expect(relativeDay(at('2026-09-08T23:59:00'), now, 'vi')).toBe('Hôm qua')
    expect(relativeDay(at('2026-09-09T01:00:00'), now, 'en')).toBe('Today')
  })
  it('falls back to a day and month further back', () => {
    expect(relativeDay(at('2026-09-01T12:00:00'), now, 'en')).toMatch(/1 Sep/)
  })
  it('adds the year only once the match is from another one', () => {
    expect(relativeDay(at('2025-12-03T12:00:00'), now, 'en')).toMatch(/2025/)
    expect(relativeDay(at('2026-12-03T12:00:00'), now, 'en')).not.toMatch(/2026/)
  })
  it('compares calendar days, not elapsed hours', () => {
    // 23:30 yesterday to 00:30 today is one hour apart but two calendar days
    expect(relativeDay(at('2026-09-08T23:30:00'), at('2026-09-09T00:30:00'), 'vi')).toBe('Hôm qua')
  })
})

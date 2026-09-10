import { describe, expect, it } from 'vitest'
import { normalizeCode } from '../src/screens/code-input'

describe('normalizeCode', () => {
  it('upper-cases and keeps only letters', () => {
    expect(normalizeCode('yhxn')).toBe('YHXN')
    expect(normalizeCode('y-h x n')).toBe('YHXN')
    expect(normalizeCode('y1h2x3n4')).toBe('YHXN')
  })

  it('pulls the code out of a pasted room URL', () => {
    expect(normalizeCode('http://localhost:5173/r/YHXN')).toBe('YHXN')
    expect(normalizeCode('/r/yhxn')).toBe('YHXN')
  })

  it('never returns more than four characters', () => {
    expect(normalizeCode('ABCDEFGH')).toBe('ABCD')
  })

  it('returns empty for input with no letters', () => {
    expect(normalizeCode('1234')).toBe('')
  })
})

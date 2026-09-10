import { describe, expect, it } from 'vitest'
import { normalizeCode, setSlot, toSlots } from '../src/screens/code-input'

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

describe('setSlot', () => {
  const abcd = toSlots('ABCD')

  it('clears one box without shifting the others', () => {
    expect(setSlot(abcd, 0, '')).toEqual(['', 'B', 'C', 'D'])
    expect(setSlot(abcd, 2, '')).toEqual(['A', 'B', '', 'D'])
  })

  it('leaves the slot alone when the keystroke is not a letter', () => {
    expect(setSlot(abcd, 1, '7')).toEqual(abcd)
    expect(setSlot(abcd, 1, 'ầ')).toEqual(abcd)
  })

  it('writes an upper-case letter into its own slot', () => {
    expect(setSlot(toSlots(''), 2, 'x')).toEqual(['', '', 'X', ''])
    expect(setSlot(abcd, 3, 'z')).toEqual(['A', 'B', 'C', 'Z'])
  })

  it('keeps four slots whatever the code length', () => {
    expect(toSlots('')).toEqual(['', '', '', ''])
    expect(toSlots('AB')).toEqual(['A', 'B', '', ''])
  })
})

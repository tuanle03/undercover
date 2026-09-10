import { describe, expect, it } from 'vitest'
import { parsePath } from '../src/router'

describe('parsePath', () => {
  it('parses the five paths from spec §4', () => {
    expect(parsePath('/')).toEqual({ name: 'home', params: {} })
    expect(parsePath('/rank')).toEqual({ name: 'rank', params: {} })
    expect(parsePath('/me')).toEqual({ name: 'me', params: {} })
    expect(parsePath('/me/history/abc-123')).toEqual({ name: 'replay', params: { id: 'abc-123' } })
    expect(parsePath('/r/YHXN')).toEqual({ name: 'room', params: { code: 'YHXN' } })
  })

  it('upper-cases a room code so /r/yhxn and /r/YHXN are the same room', () => {
    expect(parsePath('/r/yhxn')).toEqual({ name: 'room', params: { code: 'YHXN' } })
  })

  it('rejects a room code that is not four letters', () => {
    expect(parsePath('/r/ABC').name).toBe('notfound')
    expect(parsePath('/r/ABCDE').name).toBe('notfound')
    expect(parsePath('/r/12AB').name).toBe('notfound')
  })

  it('ignores a trailing slash and a query string', () => {
    expect(parsePath('/rank/')).toEqual({ name: 'rank', params: {} })
    expect(parsePath('/me?tab=history')).toEqual({ name: 'me', params: {} })
  })

  it('calls anything else notfound rather than guessing', () => {
    expect(parsePath('/nope').name).toBe('notfound')
    expect(parsePath('/me/history').name).toBe('notfound')
    expect(parsePath('/me/history/').name).toBe('notfound')
  })

  it('rejects multi-segment replay IDs', () => {
    expect(parsePath('/me/history/a/b').name).toBe('notfound')
    expect(parsePath('/me/history/a/b/c').name).toBe('notfound')
  })
})

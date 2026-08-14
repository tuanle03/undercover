import { describe, it, expect } from 'vitest'
import { diffPeers, shouldOffer, ICE_SERVERS } from '../src/voice-helpers'

describe('shouldOffer', () => {
  it('is exactly one-sided for any pair', () => {
    expect(shouldOffer('aaa', 'bbb')).toBe(true)
    expect(shouldOffer('bbb', 'aaa')).toBe(false)
  })

  it('never offers to yourself', () => {
    expect(shouldOffer('same', 'same')).toBe(false)
  })
})

describe('diffPeers', () => {
  it('reports additions and removals', () => {
    expect(diffPeers(['a', 'b'], ['b', 'c'])).toEqual({ add: ['c'], remove: ['a'] })
  })

  it('is empty when nothing changed', () => {
    expect(diffPeers(['a', 'b'], ['a', 'b'])).toEqual({ add: [], remove: [] })
  })

  it('handles empty inputs both ways', () => {
    expect(diffPeers([], ['a'])).toEqual({ add: ['a'], remove: [] })
    expect(diffPeers(['a'], [])).toEqual({ add: [], remove: ['a'] })
  })
})

describe('ICE_SERVERS', () => {
  it('always includes the public STUN server', () => {
    expect(JSON.stringify(ICE_SERVERS)).toContain('stun:stun.l.google.com:19302')
  })
})

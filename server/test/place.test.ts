import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { Room } from '../src/room'
import { PLACES } from '../../shared/types'

let room: Room
let ids: string[]

function setup(n = 5) {
  room = new Room('ABCD', () => {})
  ids = []
  for (let i = 0; i < n; i++) {
    const r = room.addPlayer(`P${i}`, i)
    if ('error' in r) throw new Error(r.error)
    ids.push(r.id)
    room.setReady(r.id, true)
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  setup()
})

afterEach(() => vi.useRealTimers())

describe('place setting', () => {
  it('resolves to one of the configured places and is exposed in snapshots', () => {
    const rand = vi.spyOn(Math, 'random').mockReturnValue(0)
    room.start(ids[0])
    expect(PLACES).toContain(room.place)
    expect(room.snapshotFor(ids[1]).place).toBe(room.place)
    rand.mockRestore()
  })

  it('honors an explicit lobby setting', () => {
    expect(room.updateSettings(ids[0], { place: 'beach' })).toBeNull()
    room.start(ids[0])
    expect(room.place).toBe('beach')
    expect(room.snapshotFor(ids[1]).place).toBe('beach')
  })

  it('rejects invalid enum values in settings updates', () => {
    expect(room.updateSettings(ids[0], { place: 'volcano' as never })).toBeNull()
    expect(room.settings.place).toBe('random')
  })
})

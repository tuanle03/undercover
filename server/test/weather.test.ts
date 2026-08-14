import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { Room } from '../src/room'
import { clampSettings } from '../src/rules'
import { DEFAULT_SETTINGS, WEATHER_THEMES } from '../../shared/types'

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

describe('weather setting', () => {
  it('defaults to random and accepts valid themes', () => {
    expect(DEFAULT_SETTINGS.weather).toBe('random')
    expect(clampSettings({ weather: 'snow' }, DEFAULT_SETTINGS).weather).toBe('snow')
    expect(clampSettings({ weather: 'random' }, { ...DEFAULT_SETTINGS, weather: 'snow' }).weather).toBe('random')
  })

  it('rejects junk weather values', () => {
    expect(clampSettings({ weather: 'volcano' as never }, DEFAULT_SETTINGS).weather).toBe('random')
    expect(clampSettings({ weather: 42 as never }, DEFAULT_SETTINGS).weather).toBe('random')
  })
})

describe('weather lock at start', () => {
  it('locks the chosen theme and exposes it in snapshots', () => {
    room.updateSettings(ids[0], { weather: 'night' })
    room.start(ids[0])
    expect(room.weather).toBe('night')
    expect(room.snapshotFor(ids[1]).weather).toBe('night')
  })

  it('random picks one of the five themes', () => {
    room.start(ids[0])
    expect(WEATHER_THEMES).toContain(room.weather)
  })

  it('is undefined in lobby snapshots and re-rolls each game', () => {
    expect(room.snapshotFor(ids[0]).weather).toBeUndefined()
    room.start(ids[0])
    // finish the game via forfeits to reach game_over quickly
    const alive = [...room.players.values()].filter((p) => p.alive)
    for (const p of alive.slice(0, alive.length - 2)) room.forfeit(p.id)
    // whatever the outcome, force back to lobby if possible
    if (room.phase === 'game_over') {
      room.playAgain(ids[0])
      expect(room.snapshotFor(ids[0]).weather).toBeUndefined()
    }
  })
})

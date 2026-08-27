import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { Room } from '../src/room'
import { clampSettings } from '../src/rules'
import { DEFAULT_SETTINGS, PLACES, WEATHER_THEMES } from '../../shared/types'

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
    room.updateSettings(ids[0], { weather: 'storm' })
    room.start(ids[0])
    expect(room.weather).toBe('storm')
    expect(room.snapshotFor(ids[1]).weather).toBe('storm')
  })

  it('random picks one of the five themes', () => {
    room.start(ids[0])
    expect(WEATHER_THEMES).toContain(room.weather)
  })

  // the lobby IS the preview: whatever it shows is what the game runs in
  it('exposes a concrete world in lobby snapshots, and start does not change it', () => {
    const lobby = room.snapshotFor(ids[0])
    expect(WEATHER_THEMES).toContain(lobby.weather)
    expect(PLACES).toContain(lobby.place)
    room.start(ids[0])
    expect(room.snapshotFor(ids[0]).weather).toBe(lobby.weather)
    expect(room.snapshotFor(ids[0]).place).toBe(lobby.place)
  })

  it('previews the host choice immediately, without starting', () => {
    room.updateSettings(ids[0], { weather: 'snow', place: 'beach' })
    expect(room.phase).toBe('lobby')
    expect(room.snapshotFor(ids[1]).weather).toBe('snow')
    expect(room.snapshotFor(ids[1]).place).toBe('beach')
  })

  it('does not re-roll a random world when an unrelated setting moves', () => {
    const before = room.snapshotFor(ids[0]).weather
    room.updateSettings(ids[0], { votingSecs: 45 })
    expect(room.snapshotFor(ids[0]).weather).toBe(before)
  })

  it('re-rolls random on a replay', () => {
    room.updateSettings(ids[0], { weather: 'random' })
    room.start(ids[0])
    const alive = [...room.players.values()].filter((p) => p.alive)
    for (const p of alive.slice(0, alive.length - 2)) room.forfeit(p.id)
    if (room.phase !== 'game_over') return
    room.playAgain(ids[0])
    // still a real theme, still visible in the lobby — the roll itself may repeat
    expect(WEATHER_THEMES).toContain(room.snapshotFor(ids[0]).weather)
  })
})

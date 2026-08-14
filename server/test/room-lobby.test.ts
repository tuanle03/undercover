import { describe, it, expect, beforeEach } from 'vitest'
import { Room } from '../src/room'

let sent: { playerId: string; event: string; payload: any }[]
let room: Room

beforeEach(() => {
  sent = []
  room = new Room('ABCD', (playerId, event, payload) => sent.push({ playerId, event, payload }))
})

const add = (name: string) => {
  const r = room.addPlayer(name, 0)
  if ('error' in r) throw new Error(r.error)
  return r
}

describe('lobby', () => {
  it('first player becomes host', () => {
    const a = add('An')
    const b = add('Bình')
    expect(a.isHost).toBe(true)
    expect(b.isHost).toBe(false)
  })

  it('rejects duplicate nicknames (case-insensitive) and >10 players', () => {
    add('An')
    expect(room.addPlayer('an', 1)).toHaveProperty('error')
    for (let i = 0; i < 9; i++) add(`P${i}`)
    expect(room.addPlayer('Overflow', 1)).toHaveProperty('error')
  })

  it('rejects empty/long nicknames', () => {
    expect(room.addPlayer('', 0)).toHaveProperty('error')
    expect(room.addPlayer('x'.repeat(21), 0)).toHaveProperty('error')
  })

  it('host migrates to earliest remaining player on leave', () => {
    const a = add('An')
    const b = add('Bình')
    add('Chi')
    room.removePlayer(a.id)
    expect(room.players.get(b.id)!.isHost).toBe(true)
  })

  it('only host updates settings, clamped, lobby-only', () => {
    const a = add('An')
    const b = add('Bình')
    expect(room.updateSettings(b.id, { votingSecs: 60 })).toBeTruthy() // error string
    expect(room.updateSettings(a.id, { votingSecs: 999 })).toBeNull()
    expect(room.settings.votingSecs).toBe(120)
  })

  it('broadcasts personalized snapshots on every change', () => {
    const a = add('An')
    sent = []
    room.setReady(a.id, true)
    expect(sent.some((s) => s.event === 'room:state' && s.playerId === a.id)).toBe(true)
    const snap = sent.find((s) => s.playerId === a.id)!.payload
    expect(snap.you.id).toBe(a.id)
    expect(snap.players[0].hasVoted).toBe(false)
  })

  it('snapshot hides own role for alive civilians (set in later tasks) and never includes others roles', () => {
    add('An')
    const snap = room.snapshotFor(room.players.keys().next().value!)
    expect(JSON.stringify(snap.players)).not.toContain('role')
  })
})

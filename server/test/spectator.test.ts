import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { Room } from '../src/room'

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

const walkDescribing = () => {
  for (let i = 0; i < 20 && room.phase === 'describing'; i++) {
    room.submitDescription(room.turnOrder[room.turnIndex], 'x')
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  setup()
  room.start(ids[0])
  vi.advanceTimersByTime(room.settings.revealSecs * 1000 + 10)
  walkDescribing()
  // eliminate a player mid-game via forfeit -> spectator
  room.forfeit(ids[4])
})
afterEach(() => vi.useRealTimers())

describe('spectator permissions', () => {
  it('cannot chat, vote, thread, describe, or enable mic', () => {
    const dead = ids[4]
    expect(room.addChat(dead, 'hello')).toBe('SPECTATOR_CHAT')
    expect(room.setThread(dead, ids[1])).toBe('ELIMINATED')
    expect(room.setMic(dead, true)).toBe('MIC_SPECTATOR')
    room.forceVoting(ids[0])
    expect(room.castVote(dead, ids[1])).toBe('ELIMINATED')
  })

  it('may still react to messages (their remaining voice)', () => {
    room.addChat(ids[0], 'sus behaviour')
    const msg = room.chat.find((m) => m.playerId === ids[0])!
    const r = room.react(ids[4], msg.id, '😱')
    expect('error' in r).toBe(false)
    expect(msg.reactions?.['😱']).toEqual([ids[4]])
  })

  it('receives no hidden information in the snapshot', () => {
    const snap = room.snapshotFor(ids[4])
    // own role visible (they are out), but nobody else's role or word leaks
    expect(snap.you.role).toBeDefined()
    for (const p of snap.players) {
      expect(p).not.toHaveProperty('role')
      expect(p).not.toHaveProperty('word')
    }
    expect(snap.revealAll).toBeUndefined()
  })

  it('long messages are rejected at the boundary (301 chars)', () => {
    expect(room.addChat(ids[0], 'a'.repeat(300))).toBeNull()
    expect(room.addChat(ids[0], 'a'.repeat(301))).toBe('MSG_LENGTH')
  })

  it('voting completes early even with a disconnected alive player', () => {
    room.forceVoting(ids[0])
    room.disconnect(ids[3])
    room.castVote(ids[0], ids[2])
    room.castVote(ids[1], ids[2])
    room.castVote(ids[2], 'skip')
    // ids[3] disconnected, ids[4] dead — everyone else voted → result
    expect(room.phase).toBe('result')
  })
})

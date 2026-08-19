import { describe, it, expect, beforeEach } from 'vitest'
import { Room } from '../src/room'
import { AVATAR_COUNT } from '../../shared/types'

let room: Room

beforeEach(() => {
  room = new Room('ABCD', () => {})
})

const add = (name: string, idx: number) => {
  const r = room.addPlayer(name, idx)
  if ('error' in r) throw new Error(r.error)
  return r
}

describe('unique avatars', () => {
  it('join with a taken avatar auto-assigns the next free slot', () => {
    const a = add('A', 3)
    const b = add('B', 3)
    const c = add('C', 3)
    expect(a.avatarIdx).toBe(3)
    expect(b.avatarIdx).toBe(4)
    expect(c.avatarIdx).toBe(5)
  })

  it('auto-assignment wraps around the end of the roster', () => {
    add('A', AVATAR_COUNT - 1)
    const b = add('B', AVATAR_COUNT - 1)
    expect(b.avatarIdx).toBe(0)
  })

  it('setAvatar switches to a free slot and rejects taken ones', () => {
    const a = add('A', 0)
    const b = add('B', 1)
    expect(room.setAvatar(a.id, 7)).toBeNull()
    expect(room.players.get(a.id)!.avatarIdx).toBe(7)
    expect(room.setAvatar(b.id, 7)).toBe('AVATAR_TAKEN')
    // re-picking your own avatar is a harmless no-op success
    expect(room.setAvatar(a.id, 7)).toBeNull()
  })

  it('validates range and lobby phase', () => {
    const a = add('A', 0)
    expect(room.setAvatar(a.id, AVATAR_COUNT)).toBe('INVALID_TARGET')
    expect(room.setAvatar(a.id, -1)).toBe('INVALID_TARGET')
    expect(room.setAvatar('ghost', 2)).toBe('NOT_IN_ROOM')
    for (let i = 1; i < 4; i++) add(`P${i}`, i)
    for (const p of room.players.values()) room.setReady(p.id, true)
    room.updateSettings(a.id, { mrWhites: 0 })
    expect(room.start(a.id)).toBeNull()
    expect(room.setAvatar(a.id, 8)).toBe('LOBBY_ONLY')
  })
})

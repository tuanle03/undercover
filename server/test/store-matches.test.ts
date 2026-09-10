import { describe, it, expect } from 'vitest'
import { openDb } from '../src/db'
import {
  createDevUser, getLeaderboard, getReplay, getUser, getUserMatches, getUserStats,
  rankOf, recordMatch, type MatchRecord,
} from '../src/store'
import { DEFAULT_SETTINGS, type WinReason } from '../../shared/types'

const mk = (db: any, n: number) => Array.from({ length: n }, (_, i) => createDevUser(db, `P${i}`))

function match(id: string, ids: string[], endedAt: number, winnerIdx: number[]): MatchRecord {
  return {
    id,
    roomCode: 'ABCD',
    startedAt: endedAt - 60_000,
    endedAt,
    winner: 'civilian',
    rounds: 2,
    settings: DEFAULT_SETTINGS,
    summary: {
      players: ids.map((u, i) => ({
        userId: u, nickname: `P${i}`, avatarIdx: i, role: i === 0 ? 'undercover' : 'civilian',
        word: 'phở', survived: i !== 0,
      })),
      rounds: [
        {
          round: 1,
          clues: [{ userId: ids[1], text: 'nóng' }],
          votes: [{ voterId: ids[1], target: ids[0] }],
          counts: { [ids[0]]: 1 },
          eliminatedId: ids[0],
          revealedRole: 'undercover',
        },
      ],
    },
    players: ids.map((u, i) => ({
      userId: u, nickname: `P${i}`, avatarIdx: i, role: i === 0 ? 'undercover' : 'civilian',
      word: 'phở', survived: i !== 0, won: winnerIdx.includes(i), coins: winnerIdx.includes(i) ? 30 : 10,
    })),
  }
}

describe('recordMatch', () => {
  it('writes the match, its players, and pays the listed coins', () => {
    const db = openDb(':memory:')
    const users = mk(db, 4)
    const ids = users.map((u) => u.id)
    recordMatch(db, match('m1', ids, 1_000, [1, 2, 3]))
    expect(db.prepare('SELECT COUNT(*) n FROM matches').get()).toEqual({ n: 1 })
    expect(db.prepare('SELECT COUNT(*) n FROM match_players').get()).toEqual({ n: 4 })
    expect(getUser(db, ids[0])!.coins).toBe(10)
    expect(getUser(db, ids[1])!.coins).toBe(30)
  })

  it('lists the matches newest first and pages with `before`', () => {
    const db = openDb(':memory:')
    const ids = mk(db, 4).map((u) => u.id)
    recordMatch(db, match('m1', ids, 1_000, [1]))
    recordMatch(db, match('m2', ids, 2_000, [1]))
    const rows = getUserMatches(db, ids[0])
    expect(rows.map((r) => r.id)).toEqual(['m2', 'm1'])
    expect(rows[0].role).toBe('undercover')
    expect(rows[0].won).toBe(false)
    expect(getUserMatches(db, ids[0], { before: 2_000 }).map((r) => r.id)).toEqual(['m1'])
  })

  it('shows the summary to a participant and hides it from everyone else', () => {
    const db = openDb(':memory:')
    const ids = mk(db, 4).map((u) => u.id)
    const outsider = createDevUser(db, 'Nosy')
    recordMatch(db, match('m1', ids, 1_000, [1]))
    expect(getReplay(db, 'm1', ids[0])!.summary.rounds[0].eliminatedId).toBe(ids[0])
    expect(getReplay(db, 'm1', outsider.id)).toBeNull()
    expect(getReplay(db, 'nope', ids[0])).toBeNull()
  })

  it('persists the win reason so a replay can say why the match ended', () => {
    const db = openDb(':memory:')
    const ids = mk(db, 4).map((u) => u.id)
    recordMatch(db, { ...match('m1', ids, 1_000, [1]), winReason: 'exposed' })
    const row = db.prepare('SELECT win_reason FROM matches WHERE id = ?').get('m1') as
      { win_reason: string | null }
    expect(row.win_reason).toBe('exposed')
  })

  it('stores null when the room recorded no reason', () => {
    // a forfeit-ended match: gameOver leaves winReason undefined, and that
    // must round-trip as SQL NULL rather than the string "undefined"
    const db = openDb(':memory:')
    const ids = mk(db, 4).map((u) => u.id)
    recordMatch(db, { ...match('m1', ids, 1_000, [1]), winReason: undefined })
    const row = db.prepare('SELECT win_reason FROM matches WHERE id = ?').get('m1') as
      { win_reason: string | null }
    expect(row.win_reason).toBeNull()
  })

  it('replays every real reason and drops anything else the column holds', () => {
    // win_reason is plain TEXT with no CHECK, so getReplay must decide what a
    // string is. The six variants survive; NULL and junk both read as absent.
    const db = openDb(':memory:')
    const ids = mk(db, 4).map((u) => u.id)
    const reasons: WinReason[] =
      ['exposed', 'survived', 'guessed', 'misguessed', 'outnumbered', 'deadlock']
    recordMatch(db, match('m1', ids, 1_000, [1]))
    const set = db.prepare('UPDATE matches SET win_reason = ? WHERE id = ?')
    for (const r of reasons) {
      set.run(r, 'm1')
      expect(getReplay(db, 'm1', ids[0])!.winReason).toBe(r)
    }
    // 'constructor' is the one that catches an `in` check instead of hasOwn.
    for (const junk of [null, 'retired-reason', 'constructor', '']) {
      set.run(junk, 'm1')
      expect(getReplay(db, 'm1', ids[0])!.winReason).toBeUndefined()
    }
  })

  it('rolls the whole match back when one player row fails to insert', () => {
    const db = openDb(':memory:')
    const ids = mk(db, 4).map((u) => u.id)
    const broken = match('m1', ids, 1_000, [1])
    broken.players[2].userId = 'ghost-user'
    expect(() => recordMatch(db, broken)).toThrow()
    expect(db.prepare('SELECT COUNT(*) n FROM matches').get()).toEqual({ n: 0 })
    expect(db.prepare('SELECT COUNT(*) n FROM match_players').get()).toEqual({ n: 0 })
    expect(getUser(db, ids[0])!.coins).toBe(0)
    expect(getUser(db, ids[1])!.coins).toBe(0)
  })
})

describe('stats and leaderboard', () => {
  it('aggregates per-role play and win counts', () => {
    const db = openDb(':memory:')
    const ids = mk(db, 4).map((u) => u.id)
    recordMatch(db, match('m1', ids, 1_000, [1, 2, 3]))
    recordMatch(db, match('m2', ids, 2_000, [1, 2, 3]))
    const s = getUserStats(db, ids[1])
    expect(s.played).toBe(2)
    expect(s.won).toBe(2)
    expect(s.byRole.find((r) => r.role === 'civilian')).toEqual({ role: 'civilian', played: 2, won: 2 })
    expect(s.streak).toBe(2)
    expect(s.bestStreak).toBe(2)
    expect(getUserStats(db, ids[0]).streak).toBe(0)
  })

  it('ranks by coins or by wins', () => {
    const db = openDb(':memory:')
    const ids = mk(db, 4).map((u) => u.id)
    recordMatch(db, match('m1', ids, 1_000, [1]))
    const byCoins = getLeaderboard(db, 'coins')
    expect(byCoins[0].userId).toBe(ids[1])
    expect(byCoins[0].coins).toBe(30)
    expect(getLeaderboard(db, 'wins')[0].wins).toBe(1)
    expect(byCoins).toHaveLength(4)
  })

  it('separates the current streak from the best streak', () => {
    const db = openDb(':memory:')
    const ids = mk(db, 4).map((u) => u.id)
    recordMatch(db, match('m1', ids, 1_000, [1]))
    recordMatch(db, match('m2', ids, 2_000, [1]))
    recordMatch(db, match('m3', ids, 3_000, [2]))
    recordMatch(db, match('m4', ids, 4_000, [1]))
    const s = getUserStats(db, ids[1])
    expect(s.played).toBe(4)
    expect(s.won).toBe(3)
    expect(s.streak).toBe(1)
    expect(s.bestStreak).toBe(2)
  })

  it('ranks a player below everyone with more coins', () => {
    const db = openDb(':memory:')
    const ids = mk(db, 3).map((u) => u.id)
    // idx0 wins every match (300 coins), idx1 wins half (200), idx2 never (100)
    for (let i = 0; i < 10; i++) {
      recordMatch(db, match(`m${i}`, ids, 1_000 + i, i < 5 ? [0, 1] : [0]))
    }
    const board = getLeaderboard(db, 'coins')
    expect(board.map((r) => r.coins)).toEqual([300, 200, 100])
    expect(rankOf(db, 'coins', ids[2])).toBe(3)
  })

  it('gives every member of a full tie a rank matching its list position', () => {
    const db = openDb(':memory:')
    mk(db, 5) // no matches: all five tie at 0 coins / 0 wins
    const board = getLeaderboard(db, 'coins')
    expect(board).toHaveLength(5)
    board.forEach((r, i) => {
      expect(rankOf(db, 'coins', r.userId)).toBe(i + 1)
    })
  })

  it('breaks a coin tie by wins, the same way the ordering does', () => {
    const db = openDb(':memory:')
    // d is a filler for b's extra matches so c doesn't accidentally land on
    // the same 40-coin total and turn this into a three-way id tie-break.
    const [a, b, c, d] = mk(db, 4).map((u) => u.id)
    recordMatch(db, match('m1', [a, b, c], 1_000, [0])) // a wins: +30/+10/+10
    recordMatch(db, match('m2', [a, b, c], 2_000, []))  // nobody wins: +10/+10/+10
    recordMatch(db, match('m3', [b, d], 3_000, []))       // b+10, d+10
    recordMatch(db, match('m4', [b, d], 4_000, []))       // b+10, d+10
    expect(getUser(db, a)!.coins).toBe(40)
    expect(getUser(db, b)!.coins).toBe(40)
    expect(rankOf(db, 'coins', a)).toBe(1)
    expect(rankOf(db, 'coins', b)).toBe(2)
  })
})

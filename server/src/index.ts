// Load .env at the repo root before any code reads process.env.
// This enables the documented `cp .env.example .env` flow.
// Absent in production, where the host supplies environment variables.
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const envFile = fileURLToPath(new URL('../../.env', import.meta.url))
if (existsSync(envFile)) process.loadEnvFile(envFile)

import express from 'express'
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { Server, type Socket } from 'socket.io'
import { Room } from './room'
import type { MatchEndRecord } from './room'
import { EXPRESSIONS, REACTION_EMOJI, THROW_ITEMS } from '../../shared/types'
import { openDb } from './db'
import { mountRoutes } from './routes'
import { assertAuthConfig, authMode } from './auth'
import { awardCoinLines } from './coins'
import { buildMatchRecord, buildMatchSummary, isRecordable } from './match'
import { claimDailyBonus, createDevUser, getUser, recordMatch, resolveSession, type User } from './store'
import type { CoinLine } from '../../shared/types'

type Ctx = { playerId?: string; room?: Room; user?: User }
type AckFn = (res: { ok: boolean; error?: string; [k: string]: unknown }) => void

const ROOM_GC_MS = 5 * 60_000
const CHAT_RATE_MS = 500
const VOICE_SIGNAL_MAX_PER_SEC = 200

export function createApp() {
  const app = express()
  const http = createServer(app)
  const io = new Server(http, { maxHttpBufferSize: 1e5 })
  app.get('/health', (_req, res) => res.json({ ok: true }))

  const db = openDb()
  app.use(express.json({ limit: '16kb' }))
  mountRoutes(app, db)

  const clientDist = fileURLToPath(new URL('../../client/dist', import.meta.url))
  app.use(express.static(clientDist))
  app.get('*', (_req, res) => res.sendFile(`${clientDist}/index.html`))

  const rooms = new Map<string, Room>()
  const socketIds = new Map<string, string>() // playerId -> socket.id
  const emptySince = new Map<string, number>() // roomCode -> ts

  const send = (playerId: string, event: string, payload: unknown) => {
    const sid = socketIds.get(playerId)
    if (sid) io.to(sid).emit(event, payload)
  }

  function genCode(): string {
    let code: string
    do {
      code = Array.from({ length: 4 }, () =>
        String.fromCharCode(65 + Math.floor(Math.random() * 26)),
      ).join('')
    } while (rooms.has(code))
    return code
  }

  function trackEmpty(room: Room) {
    if (room.hasConnected()) emptySince.delete(room.code)
    else if (!emptySince.has(room.code)) emptySince.set(room.code, Date.now())
  }

  const gc = setInterval(() => {
    for (const [code, ts] of emptySince) {
      const room = rooms.get(code)
      if (!room) {
        emptySince.delete(code)
        continue
      }
      if (room.hasConnected()) {
        emptySince.delete(code)
        continue
      }
      if (Date.now() - ts > ROOM_GC_MS) {
        room.destroy()
        rooms.delete(code)
        emptySince.delete(code)
      }
    }
  }, 60_000)
  gc.unref()

  const onMatchEnd = (end: MatchEndRecord): Record<string, { lines: CoinLine[]; balance: number }> => {
    // This runs synchronously inside a phase timer (Room.gameOver). A SQLite
    // error here (full disk, locked file, constraint) must not take the whole
    // process — and every other room in it — down with it.
    try {
      if (!isRecordable(end)) return {}
      // history[].votes carry room-player ids; awardCoinLines compares voterId
      // against userId, so it needs the same user-id-space votes the summary
      // is built from — reuse that mapping instead of hand-rolling it again.
      const summary = buildMatchSummary(end)
      const ids = end.players.map((p) => p.userId!)
      const dailyBonusFor = ids.filter((id) => claimDailyBonus(db, id, end.endedAt))
      const input = {
        winner: end.winner,
        players: end.players.map((p) => ({ userId: p.userId!, role: p.role, survived: p.survived })),
        rounds: summary.rounds.map((r) => ({
          votes: r.votes, eliminatedId: r.eliminatedId, revealedRole: r.revealedRole,
        })),
        dailyBonusFor,
      }
      const lines = awardCoinLines(input)
      const awards: Record<string, number> = {}
      for (const id of Object.keys(lines)) awards[id] = lines[id].reduce((s, l) => s + l.n, 0)
      recordMatch(db, buildMatchRecord(end, awards, randomUUID()))
      // recordMatch is what credits the coins (via addCoins), so the balance
      // must be read back after it, not derived from the award alone.
      const out: Record<string, { lines: CoinLine[]; balance: number }> = {}
      for (const p of end.players) {
        if (!p.userId) continue
        out[p.playerId] = { lines: lines[p.userId] ?? [], balance: getUser(db, p.userId)?.coins ?? 0 }
      }
      return out
    } catch (err) {
      console.error(`onMatchEnd failed for room ${end.code}:`, err)
      return {}
    }
  }

  io.on('connection', (socket: Socket) => {
    const ctx: Ctx = {}
    let lastChat = 0
    const lastEvent: Record<string, number> = {}
    const throttled = (key: string, ms: number): boolean => {
      const now = Date.now()
      if (now - (lastEvent[key] ?? 0) < ms) return true
      lastEvent[key] = now
      return false
    }
    let signalWindowStart = 0
    let signalCount = 0
    const signalAllowed = (): boolean => {
      const now = Date.now()
      if (now - signalWindowStart >= 1000) {
        signalWindowStart = now
        signalCount = 0
      }
      return ++signalCount <= VOICE_SIGNAL_MAX_PER_SEC
    }

    const bind = (playerId: string, room: Room) => {
      ctx.playerId = playerId
      ctx.room = room
      socketIds.set(playerId, socket.id)
      trackEmpty(room)
    }

    /**
     * Resolves the seat identity. A signed-in socket always wears its account's
     * name and avatar, so nobody can seat themselves under someone else's name.
     * Only guest mode has a fallback: a socket with no session gets a throwaway
     * account named from the payload, which is what the older tests rely on.
     */
    const seat = (payload: any): { userId: string; nickname: string; avatarIdx: number } | null => {
      if (ctx.user) {
        return { userId: ctx.user.id, nickname: ctx.user.displayName, avatarIdx: ctx.user.avatarIdx }
      }
      if (authMode() === 'google') return null
      ctx.user = createDevUser(db, String(payload?.nickname ?? 'Player'))
      // the payload name still reaches addPlayer, so its NAME_LENGTH / NAME_TAKEN
      // checks keep behaving exactly as the existing tests expect
      return {
        userId: ctx.user.id,
        nickname: String(payload?.nickname ?? ''),
        avatarIdx: Number(payload?.avatarIdx),
      }
    }

    // --- resume from handshake
    const auth = socket.handshake.auth as { playerId?: string; roomCode?: string; session?: string }
    if (typeof auth?.session === 'string') ctx.user = resolveSession(db, auth.session) ?? undefined
    if (!ctx.user && authMode() === 'google') socket.emit('auth:required', {})
    if (typeof auth?.playerId === 'string' && typeof auth?.roomCode === 'string') {
      const room = rooms.get(auth.roomCode.toUpperCase())
      const seat = room?.players.get(auth.playerId)
      // Every player's id is public (broadcast in room:state), so resuming must
      // also prove ownership of the seat. A connection carrying a session has to
      // match the seat's own account — this is what stops one signed-in player
      // from resuming into another's seat, in either mode. A connection with no
      // session at all can only be trusted in guest mode: that is the same
      // playerId-is-the-credential model every seat used before accounts
      // existed, unchanged here — google mode has no such fallback, so an
      // unauthenticated connection there is always refused.
      const owns = !!seat && (ctx.user ? ctx.user.id === seat.userId : authMode() === 'guest')
      if (room && seat && owns) {
        bind(auth.playerId, room)
        room.reconnect(auth.playerId)
        socket.emit('chat:history', room.chat.slice(-50))
      } else {
        socket.emit('room:closed', { reason: 'SESSION_EXPIRED' })
      }
    }

    const guard =
      (fn: (room: Room, playerId: string, payload: any) => string | null | void) =>
      (payload: unknown, ack?: AckFn) => {
        if (typeof ack !== 'function') return
        if (!ctx.room || !ctx.playerId) return ack({ ok: false, error: 'NOT_JOINED' })
        try {
          const err = fn(ctx.room, ctx.playerId, payload ?? {})
          ack(err ? { ok: false, error: err } : { ok: true })
        } catch {
          ack({ ok: false, error: 'SERVER_ERROR' })
        }
      }

    const throttledGuard = (
      key: string,
      ms: number,
      fn: (room: Room, playerId: string, payload: any) => string | null | void,
    ) => guard((room, id, p) => (throttled(key, ms) ? 'RATE_LIMIT' : fn(room, id, p)))

    socket.on('room:create', (payload: any, ack?: AckFn) => {
      if (typeof ack !== 'function') return
      if (ctx.room) return ack({ ok: false, error: 'ALREADY_IN_ROOM' })
      const who = seat(payload)
      if (!who) return ack({ ok: false, error: 'NOT_AUTHED' })
      const room = new Room(genCode(), send, onMatchEnd)
      const r = room.addPlayer(who.nickname, who.avatarIdx, who.userId)
      if ('error' in r) return ack({ ok: false, error: r.error })
      rooms.set(room.code, room)
      bind(r.id, room)
      room.broadcastState()
      ack({ ok: true, code: room.code, playerId: r.id })
    })

    /* the home screen's roster needs to know which characters are spoken for
       before you are in the room. Nothing else about the room is disclosed. */
    socket.on('room:peek', (payload: any, ack?: AckFn) => {
      if (typeof ack !== 'function') return
      const room = rooms.get(String(payload?.code ?? '').toUpperCase())
      if (!room) return ack({ ok: false, error: 'ROOM_NOT_FOUND' })
      ack({ ok: true, taken: [...room.players.values()].map((p) => p.avatarIdx) })
    })

    socket.on('room:join', (payload: any, ack?: AckFn) => {
      if (typeof ack !== 'function') return
      if (ctx.room) return ack({ ok: false, error: 'ALREADY_IN_ROOM' })
      const room = rooms.get(String(payload?.code ?? '').toUpperCase())
      if (!room) return ack({ ok: false, error: 'ROOM_NOT_FOUND' })
      const who = seat(payload)
      if (!who) return ack({ ok: false, error: 'NOT_AUTHED' })
      for (const p of room.players.values()) {
        if (p.userId === who.userId && p.connected) return ack({ ok: false, error: 'ALREADY_IN_ROOM' })
      }
      const r = room.addPlayer(who.nickname, who.avatarIdx, who.userId)
      if ('error' in r) return ack({ ok: false, error: r.error })
      bind(r.id, room)
      room.broadcastState()
      socket.emit('chat:history', room.chat.slice(-50))
      ack({ ok: true, playerId: r.id })
    })

    socket.on('room:leave', (payload: unknown, ack?: AckFn) => {
      if (ctx.room && ctx.playerId) {
        ctx.room.removePlayer(ctx.playerId)
        socketIds.delete(ctx.playerId)
        trackEmpty(ctx.room)
        ctx.room = undefined
        ctx.playerId = undefined
      }
      if (typeof ack === 'function') ack({ ok: true })
    })

    socket.on('lobby:ready', throttledGuard('lobby:ready', 250, (room, id, p) => void room.setReady(id, !!p.ready)))
    socket.on('lobby:setAvatar', throttledGuard('lobby:setAvatar', 250, (room, id, p) => room.setAvatar(id, Number(p.avatarIdx))))
    socket.on(
      'lobby:updateSettings',
      throttledGuard('lobby:updateSettings', 250, (room, id, p) => room.updateSettings(id, p)),
    )
    socket.on('lobby:start', guard((room, id) => room.start(id)))
    socket.on('game:forceVoting', guard((room, id) => room.forceVoting(id)))
    socket.on('game:callVote', throttledGuard('game:callVote', 250, (room, id) => room.callVote(id)))
    socket.on('game:rerollWord', throttledGuard('game:rerollWord', 500, (room, id) => room.rerollWord(id)))
    socket.on('game:callReroll', throttledGuard('game:callReroll', 250, (room, id) => room.callReroll(id)))
    socket.on(
      'describe:submit',
      throttledGuard('describe:submit', 250, (room, id, p) =>
        room.submitDescription(id, String(p.text ?? '')),
      ),
    )
    socket.on(
      'vote:cast',
      throttledGuard('vote:cast', 250, (room, id, p) => room.castVote(id, String(p.target ?? ''))),
    )
    socket.on('mrwhite:guess', guard((room, id, p) => room.guess(id, String(p.word ?? ''))))
    socket.on('game:playAgain', guard((room, id) => room.playAgain(id)))

    socket.on('throw:item', guard((room, id, p) => {
      if (!room.players.has(id)) return 'NOT_IN_ROOM'
      if (throttled('throw:item:any', 250)) return 'RATE_LIMIT'
      /* the lobby is a living room, not a waiting room: comedy is allowed there
         too. Only the intent travels, so nothing hidden can leak. */
      const target = room.players.get(String(p.targetId ?? ''))
      if (!target || target.id === id) return 'INVALID_TARGET'
      if (!(THROW_ITEMS as readonly string[]).includes(p.item)) return 'INVALID_ITEM'
      if (throttled('throw:item', 3000)) return 'RATE_LIMIT'
      for (const pl of room.players.values()) {
        if (pl.connected) send(pl.id, 'throw:event', { fromId: id, targetId: target.id, item: p.item })
      }
      return null
    }))

    /* self-expressions: only the intent travels, every client re-derives the rest */
    socket.on('express:self', guard((room, id, p) => {
      if (!room.players.has(id)) return 'NOT_IN_ROOM'
      if (!(EXPRESSIONS as readonly string[]).includes(p.key)) return 'INVALID_ITEM'
      if (throttled('express:self', 1200)) return 'RATE_LIMIT'
      for (const pl of room.players.values()) {
        if (pl.connected) send(pl.id, 'express:event', { playerId: id, key: p.key })
      }
      return null
    }))

    socket.on('voice:signal', (payload: any) => {
      const { room, playerId } = ctx
      if (!room || !playerId) return
      if (!signalAllowed()) return
      const to = String(payload?.to ?? '')
      const kind = payload?.kind
      if (kind !== 'offer' && kind !== 'answer' && kind !== 'ice') return
      if (to === playerId) return
      const target = room.players.get(to)
      if (!target?.connected) return
      send(to, 'voice:signal', { from: playerId, kind, data: payload?.data })
    })

    socket.on('voice:mic', throttledGuard('voice:mic', 250, (room, id, p) => room.setMic(id, !!p.on)))

    socket.on('chat:send', guard((room, id, p) => {
      const now = Date.now()
      if (now - lastChat < CHAT_RATE_MS) return 'RATE_LIMIT'
      const err = room.addChat(id, String(p.text ?? ''))
      if (!err) lastChat = now
      return err
    }))

    socket.on(
      'thread:set',
      throttledGuard('thread:set', 300, (room, id, p) =>
        room.setThread(id, p.target == null ? null : String(p.target)),
      ),
    )

    socket.on('chat:react', guard((room, id, p) => {
      if (throttled('chat:react', 400)) return 'RATE_LIMIT'
      if (!(REACTION_EMOJI as readonly string[]).includes(p.emoji)) return 'INVALID_ITEM'
      const r = room.react(id, String(p.messageId ?? ''), p.emoji)
      if ('error' in r) return r.error
      // 🍅 is a throwable in disguise: arc a tomato at the message author.
      const author = room.players.get(r.msg.playerId)
      if (r.on && p.emoji === '🍅' && author && author.id !== id && !throttled('throw:item', 3000)) {
        for (const pl of room.players.values()) {
          if (pl.connected) send(pl.id, 'throw:event', { fromId: id, targetId: author.id, item: 'tomato' })
        }
      }
      return null
    }))

    socket.on('chat:typing', () => {
      if (throttled('chat:typing', 2000)) return
      const { room, playerId } = ctx
      const p = room?.players.get(playerId ?? '')
      if (!room || !p?.alive || room.phase !== 'discussion') return
      for (const other of room.players.values()) {
        if (other.id !== playerId && other.connected) {
          send(other.id, 'chat:typing', { playerId })
        }
      }
    })

    socket.on('disconnect', () => {
      if (ctx.room && ctx.playerId && socketIds.get(ctx.playerId) === socket.id) {
        socketIds.delete(ctx.playerId)
        ctx.room.disconnect(ctx.playerId)
        trackEmpty(ctx.room)
      }
    })
  })

  return { app, http, io, rooms, db }
}

const isMain = process.argv[1]?.endsWith('index.ts')
if (isMain) {
  assertAuthConfig()
  const { http } = createApp()
  const port = Number(process.env.PORT) || 3001
  http.listen(port, () => console.log(`undercover server on :${port}`))
}

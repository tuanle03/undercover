import express from 'express'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { Server, type Socket } from 'socket.io'
import { Room } from './room'
import { EXPRESSIONS, REACTION_EMOJI, THROW_ITEMS } from '../../shared/types'

type Ctx = { playerId?: string; room?: Room }
type AckFn = (res: { ok: boolean; error?: string; [k: string]: unknown }) => void

const ROOM_GC_MS = 5 * 60_000
const CHAT_RATE_MS = 500
const VOICE_SIGNAL_MAX_PER_SEC = 200

export function createApp() {
  const app = express()
  const http = createServer(app)
  const io = new Server(http, { maxHttpBufferSize: 1e5 })
  app.get('/health', (_req, res) => res.json({ ok: true }))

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

    // --- resume from handshake
    const auth = socket.handshake.auth as { playerId?: string; roomCode?: string }
    if (typeof auth?.playerId === 'string' && typeof auth?.roomCode === 'string') {
      const room = rooms.get(auth.roomCode.toUpperCase())
      if (room?.players.has(auth.playerId)) {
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
      const room = new Room(genCode(), send)
      const r = room.addPlayer(String(payload?.nickname ?? ''), Number(payload?.avatarIdx))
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
      const r = room.addPlayer(String(payload?.nickname ?? ''), Number(payload?.avatarIdx))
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

  return { app, http, io, rooms }
}

const isMain = process.argv[1]?.endsWith('index.ts')
if (isMain) {
  const { http } = createApp()
  const port = Number(process.env.PORT) || 3001
  http.listen(port, () => console.log(`undercover server on :${port}`))
}

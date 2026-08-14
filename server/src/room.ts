import { randomUUID } from 'node:crypto'
import type {
  ChatMessage, ClientRoomState, LastResult, Phase, Role, RoomSettings, Winner,
} from '../../shared/types'
import { DEFAULT_SETTINGS, MAX_PLAYERS } from '../../shared/types'
import { clampSettings } from './rules'

export type SendFn = (playerId: string, event: string, payload: unknown) => void

export type ServerPlayer = {
  id: string
  nickname: string
  avatarIdx: number
  joinOrder: number
  isHost: boolean
  connected: boolean
  ready: boolean
  alive: boolean
  role?: Role
  word?: string
  vote: string | null
}

export const LOBBY_GRACE_MS = 30_000
export const GAME_GRACE_MS = 120_000
export const CHAT_CAP = 200

export class Room {
  phase: Phase = 'lobby'
  round = 0
  settings: RoomSettings = { ...DEFAULT_SETTINGS }
  players = new Map<string, ServerPlayer>()
  chat: ChatMessage[] = []
  phaseEndsAt?: number
  lastResult?: LastResult
  winner?: Winner
  revealAll?: ClientRoomState['revealAll']
  usedPairs = new Set<number>()
  protected wordPair?: [string, string]
  protected timer?: NodeJS.Timeout
  protected graceTimers = new Map<string, NodeJS.Timeout>()
  private joinCounter = 0

  constructor(
    public code: string,
    protected send: SendFn,
  ) {}

  // ---------- lobby ----------

  addPlayer(nickname: string, avatarIdx: number): ServerPlayer | { error: string } {
    const name = nickname.trim()
    if (name.length < 1 || name.length > 20) return { error: 'Tên phải từ 1-20 ký tự' }
    if (this.phase !== 'lobby') return { error: 'Phòng đang chơi — thử lại sau ván này' }
    if (this.players.size >= MAX_PLAYERS) return { error: 'Phòng đã đầy (10 người)' }
    const lower = name.toLowerCase()
    for (const p of this.players.values()) {
      if (p.nickname.toLowerCase() === lower) return { error: 'Tên đã có người dùng trong phòng' }
    }
    const player: ServerPlayer = {
      id: randomUUID(),
      nickname: name,
      avatarIdx: Number.isInteger(avatarIdx) ? Math.min(11, Math.max(0, avatarIdx)) : 0,
      joinOrder: this.joinCounter++,
      isHost: this.players.size === 0,
      connected: true,
      ready: false,
      alive: true,
      vote: null,
    }
    this.players.set(player.id, player)
    this.broadcastState()
    return player
  }

  removePlayer(id: string): void {
    const p = this.players.get(id)
    if (!p) return
    clearTimeout(this.graceTimers.get(id))
    this.graceTimers.delete(id)
    this.players.delete(id)
    if (p.isHost) this.migrateHost()
    this.broadcastState()
  }

  protected migrateHost(): void {
    const next = [...this.players.values()].sort((a, b) => a.joinOrder - b.joinOrder)[0]
    if (next) next.isHost = true
  }

  setReady(id: string, ready: boolean): void {
    const p = this.players.get(id)
    if (!p || this.phase !== 'lobby') return
    p.ready = !!ready
    this.broadcastState()
  }

  updateSettings(id: string, patch: Partial<RoomSettings>): string | null {
    const p = this.players.get(id)
    if (!p?.isHost) return 'Chỉ host được đổi cài đặt'
    if (this.phase !== 'lobby') return 'Chỉ đổi cài đặt trong lobby'
    this.settings = clampSettings(patch, this.settings)
    this.broadcastState()
    return null
  }

  // ---------- snapshots ----------

  snapshotFor(id: string): ClientRoomState {
    const me = this.players.get(id)
    if (!me) throw new Error(`unknown player ${id}`)
    const roleVisible = me.role === 'mrwhite' || !me.alive || this.phase === 'game_over'
    return {
      code: this.code,
      phase: this.phase,
      round: this.round,
      settings: this.settings,
      phaseEndsAt: this.phaseEndsAt,
      you: {
        id,
        role: roleVisible ? me.role : undefined,
        word: me.word,
        alive: me.alive,
        isHost: me.isHost,
      },
      players: [...this.players.values()]
        .sort((a, b) => a.joinOrder - b.joinOrder)
        .map((p) => ({
          id: p.id,
          nickname: p.nickname,
          avatarIdx: p.avatarIdx,
          alive: p.alive,
          connected: p.connected,
          ready: p.ready,
          isHost: p.isHost,
          hasVoted: p.vote != null,
        })),
      lastResult:
        this.phase === 'result' || this.phase === 'mrwhite_guess' || this.phase === 'game_over'
          ? this.lastResult
          : undefined,
      winner: this.winner,
      revealAll: this.phase === 'game_over' ? this.revealAll : undefined,
    }
  }

  broadcastState(): void {
    for (const p of this.players.values()) {
      if (p.connected) this.send(p.id, 'room:state', this.snapshotFor(p.id))
    }
  }

  hasConnected(): boolean {
    return [...this.players.values()].some((p) => p.connected)
  }

  destroy(): void {
    clearTimeout(this.timer)
    for (const t of this.graceTimers.values()) clearTimeout(t)
    this.graceTimers.clear()
  }
}

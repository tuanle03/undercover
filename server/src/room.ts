import { randomUUID } from 'node:crypto'
import type {
  ChatMessage, ClientRoomState, LastResult, Phase, Role, RoomSettings, WeatherTheme, Winner,
} from '../../shared/types'
import { DEFAULT_SETTINGS, MAX_PLAYERS, WEATHER_THEMES } from '../../shared/types'
import {
  clampSettings, assignRoles, validateStart, tallyVotes, checkWin, normalizeGuess, shuffleOrder,
} from './rules'
import { pickPair } from './words'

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
  micOn: boolean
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
  weather?: WeatherTheme
  lastResult?: LastResult
  winner?: Winner
  turnOrder: string[] = []
  turnIndex = 0
  descriptions: Record<string, string> = {}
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
      micOn: false,
    }
    this.players.set(player.id, player)
    this.broadcastState()
    return player
  }

  removePlayer(id: string): void {
    const p = this.players.get(id)
    if (!p) return
    const inGame = this.phase !== 'lobby' && this.phase !== 'game_over'
    if (inGame && p.alive) {
      this.forfeit(id) // clears the grace timer itself
      p.connected = false
      return // keep the seat as dead spectator
    }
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

  setMic(id: string, on: boolean): string | null {
    const p = this.players.get(id)
    if (!p) return 'Không ở trong phòng'
    if (on && !p.alive) return 'Bạn đã bị loại — chỉ nghe'
    if (on && (this.phase === 'reveal' || this.phase === 'describing')) return 'Chờ tới phần thảo luận'
    if (p.micOn === on) return null
    p.micOn = !!on
    this.broadcastState()
    return null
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
      weather: this.phase === 'lobby' ? undefined : this.weather,
      turnOrder: this.phase === 'describing' ? this.turnOrder : undefined,
      turnIndex: this.phase === 'describing' ? this.turnIndex : undefined,
      descriptions: this.phase === 'lobby' ? undefined : this.descriptions,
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
          micOn: p.micOn,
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

  // ---------- chat ----------

  addChat(id: string, text: string): string | null {
    const p = this.players.get(id)
    if (!p) return 'Không ở trong phòng'
    if (!p.alive) return 'Spectator không gửi được tin nhắn'
    if (this.phase === 'describing') return 'Chờ tới phần thảo luận'
    const t = typeof text === 'string' ? text.trim() : ''
    if (t.length < 1 || t.length > 300) return 'Tin nhắn 1-300 ký tự'
    this.pushChat({ id: randomUUID(), playerId: p.id, nickname: p.nickname, text: t, ts: Date.now() })
    return null
  }

  systemChat(text: string): void {
    this.pushChat({ id: randomUUID(), playerId: 'system', nickname: '⚙️', text, ts: Date.now() })
  }

  private pushChat(msg: ChatMessage): void {
    this.chat.push(msg)
    if (this.chat.length > CHAT_CAP) this.chat = this.chat.slice(-CHAT_CAP)
    for (const p of this.players.values()) {
      if (p.connected) this.send(p.id, 'chat:message', msg)
    }
  }

  // ---------- connection ----------

  disconnect(id: string): void {
    const p = this.players.get(id)
    if (!p) return
    p.connected = false
    p.micOn = false
    clearTimeout(this.graceTimers.get(id))
    const inGame = this.phase !== 'lobby' && this.phase !== 'game_over'
    const grace = inGame ? GAME_GRACE_MS : LOBBY_GRACE_MS
    this.graceTimers.set(
      id,
      setTimeout(() => {
        if (this.phase === 'lobby' || this.phase === 'game_over') {
          this.removePlayer(id)
        } else {
          this.forfeit(id)
        }
      }, grace),
    )
    this.broadcastState()
  }

  reconnect(id: string): boolean {
    const p = this.players.get(id)
    if (!p) return false
    p.connected = true
    clearTimeout(this.graceTimers.get(id))
    this.graceTimers.delete(id)
    this.broadcastState()
    return true
  }

  /** In-game leave/timeout: treat as eliminated. */
  forfeit(id: string): void {
    const p = this.players.get(id)
    if (!p || !p.alive) return
    clearTimeout(this.graceTimers.get(id))
    this.graceTimers.delete(id)
    p.alive = false
    p.micOn = false
    const roleLabel =
      p.role === 'undercover' ? 'Undercover' : p.role === 'mrwhite' ? 'Mr. White' : 'Dân thường'
    this.systemChat(`${p.nickname} đã rời game (${roleLabel})`)
    for (const other of this.players.values()) {
      if (other.vote === id) other.vote = null
    }
    if (this.phase === 'voting') {
      if (this.alive().length > 0 && this.alive().every((x) => x.vote != null || !x.connected)) {
        this.endVoting()
        return
      }
    }
    const w = checkWin([...this.players.values()])
    if (w) {
      this.gameOver(w)
      return
    }
    if (this.phase === 'describing' && this.turnOrder[this.turnIndex] === id) {
      if (this.descriptions[id] === undefined) this.descriptions[id] = ''
      this.nextTurn()
      return
    }
    this.broadcastState()
  }

  // ---------- phase machinery ----------

  protected setPhase(phase: Phase, secs: number | null, onEnd?: () => void): void {
    clearTimeout(this.timer)
    this.phase = phase
    if (secs != null && onEnd) {
      this.phaseEndsAt = Date.now() + secs * 1000
      this.timer = setTimeout(onEnd, secs * 1000)
    } else {
      this.phaseEndsAt = undefined
      this.timer = undefined
    }
    this.broadcastState()
  }

  protected alive(): ServerPlayer[] {
    return [...this.players.values()].filter((p) => p.alive)
  }

  // ---------- game flow ----------

  start(byId: string): string | null {
    const p = this.players.get(byId)
    if (!p?.isHost) return 'Chỉ host được bắt đầu'
    if (this.phase !== 'lobby') return 'Game đã bắt đầu'
    const players = [...this.players.values()]
    if (players.some((x) => !x.ready)) return 'Chưa sẵn sàng hết'
    const err = validateStart(players.length, this.settings)
    if (err) return err

    this.weather =
      this.settings.weather === 'random'
        ? WEATHER_THEMES[Math.floor(Math.random() * WEATHER_THEMES.length)]
        : this.settings.weather

    const { pair } = pickPair(this.usedPairs)
    // 50% swap so undercover word is not always the "second" word across replays
    const [civWord, ucWord] = Math.random() < 0.5 ? pair : [pair[1], pair[0]]
    this.wordPair = [civWord, ucWord]
    const roles = assignRoles(players.map((x) => x.id), this.settings)
    for (const player of players) {
      player.role = roles.get(player.id)
      player.word =
        player.role === 'civilian' ? civWord : player.role === 'undercover' ? ucWord : undefined
      player.alive = true
      player.vote = null
      player.micOn = false
    }
    this.round = 1
    this.winner = undefined
    this.revealAll = undefined
    this.lastResult = undefined
    this.setPhase('reveal', this.settings.revealSecs, () => this.enterDescribing())
    return null
  }

  protected enterDescribing(): void {
    this.turnOrder = shuffleOrder(this.alive().map((p) => p.id))
    this.turnIndex = 0
    this.descriptions = {}
    for (const p of this.players.values()) p.micOn = false
    if (this.turnOrder.length === 0) {
      this.enterDiscussion()
      return
    }
    this.setPhase('describing', this.settings.describeSecs, () => this.skipTurn())
  }

  /** The current player ran out of time: record a skip and move on. */
  protected skipTurn(): void {
    const currentId = this.turnOrder[this.turnIndex]
    if (currentId && this.descriptions[currentId] === undefined) this.descriptions[currentId] = ''
    this.nextTurn()
  }

  protected nextTurn(): void {
    this.turnIndex++
    while (
      this.turnIndex < this.turnOrder.length &&
      !this.players.get(this.turnOrder[this.turnIndex])?.alive
    ) {
      this.descriptions[this.turnOrder[this.turnIndex]] ??= ''
      this.turnIndex++
    }
    if (this.turnIndex >= this.turnOrder.length) return this.enterDiscussion()
    this.setPhase('describing', this.settings.describeSecs, () => this.skipTurn())
  }

  submitDescription(id: string, text: string): string | null {
    if (this.phase !== 'describing') return 'Không trong giai đoạn mô tả'
    const p = this.players.get(id)
    if (!p?.alive) return 'Bạn đã bị loại'
    if (this.turnOrder[this.turnIndex] !== id) return 'Chưa tới lượt bạn'
    if (this.descriptions[id] !== undefined) return 'Bạn đã mô tả rồi'
    const t = typeof text === 'string' ? text.trim() : ''
    if (t.length < 1 || t.length > 120) return 'Mô tả 1-120 ký tự'
    this.descriptions[id] = t
    this.nextTurn()
    return null
  }

  protected enterDiscussion(): void {
    this.setPhase('discussion', this.settings.discussionSecs, () => this.enterVoting())
  }

  forceVoting(byId: string): string | null {
    const p = this.players.get(byId)
    if (!p?.isHost) return 'Chỉ host được chuyển sang vote'
    if (this.phase !== 'discussion') return 'Không ở giai đoạn thảo luận'
    this.enterVoting()
    return null
  }

  protected enterVoting(): void {
    for (const p of this.players.values()) p.vote = null
    this.setPhase('voting', this.settings.votingSecs, () => this.endVoting())
  }

  castVote(id: string, target: string): string | null {
    const p = this.players.get(id)
    if (!p || this.phase !== 'voting') return 'Không trong giai đoạn vote'
    if (!p.alive) return 'Bạn đã bị loại'
    if (target !== 'skip') {
      const t = this.players.get(target)
      if (!t?.alive) return 'Mục tiêu không hợp lệ'
      if (target === id) return 'Không tự vote được'
    }
    p.vote = target
    if (this.alive().every((x) => x.vote != null || !x.connected)) {
      this.endVoting()
    } else {
      this.broadcastState()
    }
    return null
  }

  protected endVoting(): void {
    const votes = this.alive().map((p) => ({ voterId: p.id, target: p.vote ?? 'skip' }))
    const { eliminatedId, counts } = tallyVotes(votes)
    this.lastResult = {
      votes,
      counts,
      eliminatedId,
      revealedRole: eliminatedId ? this.players.get(eliminatedId)?.role : undefined,
    }
    this.setPhase('result', this.settings.resultSecs, () => this.resolveResult())
  }

  protected resolveResult(): void {
    const eliminatedId = this.lastResult?.eliminatedId
    if (!eliminatedId) {
      this.enterDiscussionNextRound()
      return
    }
    const p = this.players.get(eliminatedId)
    if (!p) {
      this.enterDiscussionNextRound()
      return
    }
    p.alive = false
    p.micOn = false
    if (p.role === 'mrwhite') {
      this.setPhase('mrwhite_guess', this.settings.guessSecs, () => this.afterElimination())
      return
    }
    this.afterElimination()
  }

  protected afterElimination(): void {
    const w = checkWin([...this.players.values()])
    if (w) {
      this.gameOver(w)
    } else {
      this.enterDiscussionNextRound()
    }
  }

  guess(id: string, word: string): string | null {
    const p = this.players.get(id)
    if (this.phase !== 'mrwhite_guess') return 'Không trong giai đoạn đoán từ'
    if (!p || p.role !== 'mrwhite' || p.id !== this.lastResult?.eliminatedId) {
      return 'Chỉ Mr. White vừa bị loại được đoán'
    }
    if (typeof word !== 'string' || word.length > 50) return 'Từ không hợp lệ'
    if (normalizeGuess(word) === normalizeGuess(this.wordPair![0])) {
      this.gameOver('mrwhite')
    } else {
      this.afterElimination()
    }
    return null
  }

  protected gameOver(winner: Winner): void {
    this.winner = winner
    this.revealAll = [...this.players.values()]
      .sort((a, b) => a.joinOrder - b.joinOrder)
      .map((p) => ({ playerId: p.id, role: p.role!, word: p.word }))
    this.setPhase('game_over', null)
  }

  playAgain(byId: string): string | null {
    const p = this.players.get(byId)
    if (!p?.isHost) return 'Chỉ host được chơi lại'
    if (this.phase !== 'game_over') return 'Game chưa kết thúc'
    for (const [pid, player] of [...this.players.entries()]) {
      if (!player.connected) {
        this.players.delete(pid)
        if (player.isHost) this.migrateHost()
      }
    }
    for (const player of this.players.values()) {
      player.alive = true
      player.ready = false
      player.role = undefined
      player.word = undefined
      player.vote = null
      player.micOn = false
    }
    this.round = 0
    this.winner = undefined
    this.revealAll = undefined
    this.lastResult = undefined
    this.chat = []
    this.turnOrder = []
    this.turnIndex = 0
    this.descriptions = {}
    this.setPhase('lobby', null)
    return null
  }

  protected enterDiscussionNextRound(): void {
    this.round++
    this.enterDescribing()
  }
}

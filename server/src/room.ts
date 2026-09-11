import { randomUUID } from 'node:crypto'
import type {
  ChatMessage, ClientRoomState, ClueEntry, CoinLine, LastResult, Phase, Place, Role, RoomSettings, VoteRecord,
  WeatherTheme, WinReason, Winner,
} from '../../shared/types'
import { AVATAR_COUNT, DEFAULT_SETTINGS, MAX_PLAYERS, PLACES, WEATHER_THEMES } from '../../shared/types'
import {
  clampSettings, assignRoles, validateStart, tallyVotes, checkWin, normalizeGuess, shuffleOrder,
  deadlockWinner, mrWhiteLastStand, lastStandWinner,
} from './rules'
import { pickPair } from './words'

export type SendFn = (playerId: string, event: string, payload: unknown) => void

export type ServerPlayer = {
  id: string
  nickname: string
  avatarIdx: number
  score: number
  joinOrder: number
  isHost: boolean
  connected: boolean
  ready: boolean
  alive: boolean
  role?: Role
  word?: string
  vote: string | null
  micOn: boolean
  userId?: string
}

export const LOBBY_GRACE_MS = 30_000
export const GAME_GRACE_MS = 120_000
export const CHAT_CAP = 200
/** Nobody gets less than this to finish a ballot, however fast the room votes. */
export const VOTE_CLOCK_FLOOR = 5

export type RoundRecord = {
  round: number
  clues: { playerId: string; text: string }[]
  votes: VoteRecord[]
  counts: Record<string, number>
  eliminatedId: string | null
  revealedRole?: Role
}

export type MatchEndRecord = {
  code: string
  startedAt: number
  endedAt: number
  winner: Winner
  /** why it ended; undefined when no vote ever concluded (a forfeit) */
  winReason?: WinReason
  rounds: number
  /** seats present when the match started — the anti-farm gate reads this */
  startedSeats: number
  settings: RoomSettings
  players: {
    playerId: string; userId: string | null; nickname: string; avatarIdx: number
    role: Role; word?: string; survived: boolean
  }[]
  history: RoundRecord[]
  mrWhiteGuess?: { playerId: string; word: string; correct: boolean }
}

export type MatchEndFn = (rec: MatchEndRecord) => Record<string, { lines: CoinLine[]; balance: number }>

export class Room {
  phase: Phase = 'lobby'
  round = 0
  settings: RoomSettings = { ...DEFAULT_SETTINGS }
  players = new Map<string, ServerPlayer>()
  chat: ChatMessage[] = []
  phaseEndsAt?: number
  weather?: WeatherTheme
  place?: Place
  lastResult?: LastResult
  /** the round lastResult was produced in — a stale lastResult from an earlier
      round must not be read as if it decided the current one */
  private lastResultRound?: number
  winner?: Winner
  private winReason?: WinReason
  private payouts: Record<string, { lines: CoinLine[]; balance: number }> = {}
  turnOrder: string[] = []
  turnIndex = 0
  descriptions: Record<string, string> = {}
  /** who has asked to open the vote — majority triggers it */
  voteCalls = new Set<string>()
  /** who has asked to redraw a repeated word — majority triggers it (round 1 only) */
  rerollCalls = new Set<string>()
  clueLog: ClueEntry[] = []
  threads = new Map<string, string>() // suspicion: from -> to, round-scoped
  rerollsLeft = 0
  revealAll?: ClientRoomState['revealAll']
  usedPairs = new Set<string>()
  protected wordPair?: [string, string]
  protected timer?: NodeJS.Timeout
  protected graceTimers = new Map<string, NodeJS.Timeout>()
  private joinCounter = 0
  startedAt = 0
  startedSeats = 0
  roundHistory: RoundRecord[] = []
  protected mrWhiteGuess?: { playerId: string; word: string; correct: boolean }
  /** who owes the table a guess right now — the eliminated Mr. White, or the last one standing */
  protected guesserId: string | null = null
  /** a last-stand guess that lost it — wrong, or the clock ran out — so the
      derivation below can't mistake the deciding vote for an exposure */
  protected lastStandMiss = false

  constructor(
    public code: string,
    protected send: SendFn,
    protected onMatchEnd?: MatchEndFn,
  ) {
    this.resolveWorld()
  }

  /** Roll the settings into a concrete world. The lobby is a live preview of the
      real thing, so this runs the moment the host changes a dial — never again at
      kickoff, or the preview would be a lie. 'random' re-rolls per room / replay. */
  private resolveWorld() {
    this.weather =
      this.settings.weather === 'random'
        ? WEATHER_THEMES[Math.floor(Math.random() * WEATHER_THEMES.length)]
        : this.settings.weather
    this.place =
      this.settings.place === 'random'
        ? PLACES[Math.floor(Math.random() * PLACES.length)]
        : this.settings.place
  }

  // ---------- lobby ----------

  addPlayer(nickname: string, avatarIdx: number, userId?: string): ServerPlayer | { error: string } {
    const name = nickname.trim()
    if (name.length < 1 || name.length > 20) return { error: 'NAME_LENGTH' }
    if (this.phase !== 'lobby') return { error: 'GAME_IN_PROGRESS' }
    if (this.players.size >= MAX_PLAYERS) return { error: 'ROOM_FULL' }
    const lower = name.toLowerCase()
    for (const p of this.players.values()) {
      if (p.nickname.toLowerCase() === lower) return { error: 'NAME_TAKEN' }
    }
    // avatars are unique per room: fall back to the first free slot when the
    // requested one is already claimed (MAX_PLAYERS < AVATAR_COUNT, so one
    // always exists)
    const wanted = Number.isInteger(avatarIdx) ? Math.min(AVATAR_COUNT - 1, Math.max(0, avatarIdx)) : 0
    const taken = new Set([...this.players.values()].map((x) => x.avatarIdx))
    let free = wanted
    while (taken.has(free)) free = (free + 1) % AVATAR_COUNT
    const player: ServerPlayer = {
      id: randomUUID(),
      nickname: name,
      avatarIdx: free,
      joinOrder: this.joinCounter++,
      isHost: this.players.size === 0,
      connected: true,
      ready: false,
      alive: true,
      vote: null,
      micOn: false,
      score: 0,
      userId,
    }
    this.players.set(player.id, player)
    this.broadcastState()
    return player
  }

  removePlayer(id: string): void {
    const p = this.players.get(id)
    if (!p) return
    const inGame = this.phase !== 'lobby' && this.phase !== 'game_over'
    if (inGame) {
      /* the seat stays for anyone who leaves mid-match, dead or alive: they
         played it, so the match record, the reveal grid, the round verdict,
         the correct-vote bonus and their own replay all still need the seat.
         Deleting an already-eliminated leaver dropped them from every one. */
      if (p.alive) this.forfeit(id) // clears the grace timer itself
      else {
        clearTimeout(this.graceTimers.get(id))
        this.graceTimers.delete(id)
      }
      p.connected = false
      /* the seat outlives the player, so the host flag has to be moved by hand
         — nobody is left to press Play again otherwise */
      if (p.isHost) this.migrateHost()
      this.broadcastState()
      return
    }
    clearTimeout(this.graceTimers.get(id))
    this.graceTimers.delete(id)
    this.players.delete(id)
    if (p.isHost) this.migrateHost()
    this.broadcastState()
  }

  /**
   * Hand the host to the earliest seat that can still use it. Kept seats mean
   * the map can hold players who have left, so this skips anyone disconnected
   * and clears every other flag — the outgoing host may still be sitting there.
   */
  protected migrateHost(): void {
    const seats = [...this.players.values()].sort((a, b) => a.joinOrder - b.joinOrder)
    const next = seats.find((x) => x.connected) ?? seats[0]
    if (!next) return
    for (const s of seats) s.isHost = s === next
  }

  /** Switch to a free avatar in the lobby; each character belongs to one player. */
  setAvatar(id: string, avatarIdx: number): string | null {
    const p = this.players.get(id)
    if (!p) return 'NOT_IN_ROOM'
    if (this.phase !== 'lobby') return 'LOBBY_ONLY'
    if (!Number.isInteger(avatarIdx) || avatarIdx < 0 || avatarIdx >= AVATAR_COUNT) return 'INVALID_TARGET'
    for (const other of this.players.values()) {
      if (other.id !== id && other.avatarIdx === avatarIdx) return 'AVATAR_TAKEN'
    }
    p.avatarIdx = avatarIdx
    this.broadcastState()
    return null
  }

  setReady(id: string, ready: boolean): void {
    const p = this.players.get(id)
    if (!p || this.phase !== 'lobby') return
    p.ready = !!ready
    this.broadcastState()
  }

  setMic(id: string, on: boolean): string | null {
    const p = this.players.get(id)
    if (!p) return 'NOT_IN_ROOM'
    if (on && !p.alive) return 'MIC_SPECTATOR'
    if (on && (this.phase === 'reveal' || this.phase === 'describing')) return 'MIC_PHASE'
    if (p.micOn === on) return null
    p.micOn = !!on
    this.broadcastState()
    return null
  }

  updateSettings(id: string, patch: Partial<RoomSettings>): string | null {
    const p = this.players.get(id)
    if (!p?.isHost) return 'ONLY_HOST'
    if (this.phase !== 'lobby') return 'LOBBY_ONLY'
    this.settings = clampSettings(patch, this.settings)
    /* only the world dials re-roll: nudging a timer must not move the lobby to
       a different beach. Re-tapping 🎲 Random does re-roll, which is the point. */
    if ('place' in patch || 'weather' in patch) this.resolveWorld()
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
      /* the lobby shows the same world the game will run in — it IS the preview */
      weather: this.weather,
      place: this.place,
      turnOrder: this.phase === 'describing' ? this.turnOrder : undefined,
      turnIndex: this.phase === 'describing' ? this.turnIndex : undefined,
      descriptions:
        this.phase === 'lobby' || this.phase === 'game_over' ? undefined : this.descriptions,
      rerollsLeft: this.canReroll() ? this.rerollsLeft : undefined,
      rerollCalls: this.canReroll() ? [...this.rerollCalls] : undefined,
      clues: this.phase === 'lobby' ? undefined : this.clueLog,
      threads:
        this.phase === 'describing' || this.phase === 'discussion'
          ? Object.fromEntries(this.threads)
          : undefined,
      voteCalls:
        this.phase === 'discussion' || this.phase === 'describing'
          ? [...this.voteCalls]
          : undefined,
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
          score: p.score,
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
      guesserId: this.phase === 'mrwhite_guess' ? this.guesserId ?? undefined : undefined,
      winner: this.winner,
      revealAll: this.phase === 'game_over' ? this.revealAll : undefined,
      winReason: this.phase === 'game_over' ? this.winReason : undefined,
      payout: this.phase === 'game_over' ? this.payouts[id] : undefined,
      mrWhiteGuess:
        this.phase === 'game_over' && this.mrWhiteGuess
          ? { playerId: this.mrWhiteGuess.playerId, word: this.mrWhiteGuess.word }
          : undefined,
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
    if (!p) return 'NOT_IN_ROOM'
    if (!p.alive) return 'SPECTATOR_CHAT'
    if (this.phase === 'describing') return 'WAIT_DISCUSSION'
    const t = typeof text === 'string' ? text.trim() : ''
    if (t.length < 1 || t.length > 300) return 'MSG_LENGTH'
    this.pushChat({ id: randomUUID(), playerId: p.id, nickname: p.nickname, text: t, ts: Date.now() })
    return null
  }

  systemChat(key: string, params?: Record<string, string>): void {
    this.pushChat({
      id: randomUUID(), playerId: 'system', nickname: '⚙️', text: '', ts: Date.now(),
      sys: { key, params },
    })
  }

  private pushChat(msg: ChatMessage): void {
    this.chat.push(msg)
    if (this.chat.length > CHAT_CAP) this.chat = this.chat.slice(-CHAT_CAP)
    for (const p of this.players.values()) {
      if (p.connected) this.send(p.id, 'chat:message', msg)
    }
  }

  /**
   * Toggle a reaction on a chat message. Spectators may react (their only
   * remaining voice) — reactions are cosmetic and carry no game effect.
   * Returns the message on success so the caller can add side effects (🍅).
   */
  react(id: string, messageId: string, emoji: string): { error: string } | { msg: ChatMessage; on: boolean } {
    const p = this.players.get(id)
    if (!p) return { error: 'NOT_IN_ROOM' }
    const msg = this.chat.find((m) => m.id === messageId)
    if (!msg || msg.playerId === 'system') return { error: 'INVALID_TARGET' }
    msg.reactions ??= {}
    const who = (msg.reactions[emoji] ??= [])
    const i = who.indexOf(id)
    const on = i === -1
    if (on) who.push(id)
    else who.splice(i, 1)
    if (who.length === 0) delete msg.reactions[emoji]
    for (const other of this.players.values()) {
      if (other.connected) this.send(other.id, 'chat:react', { messageId, emoji, playerId: id, on })
    }
    return { msg, on }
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
    this.clearThreadsFor(id)
    this.systemChat('player_left', { name: p.nickname, role: p.role ?? 'civilian' })
    for (const other of this.players.values()) {
      if (other.vote === id) other.vote = null
    }
    if (this.phase === 'voting') {
      if (this.alive().length > 0 && this.alive().every((x) => x.vote != null || !x.connected)) {
        this.endVoting()
        return
      }
      this.tightenVoteClock() /* one fewer ballot to wait on */
    }
    if (this.settleOrContinue()) return
    /* a death shrinks the table: the remaining calls may now be a majority */
    this.rerollCalls.delete(id)
    if (this.canReroll() && this.rerollsLeft > 0 && this.rerollCalls.size * 2 > this.alive().length) {
      this.redraw()
      return
    }
    if (this.phase === 'describing' && this.turnOrder[this.turnIndex] === id) {
      if (this.descriptions[id] === undefined) this.descriptions[id] = ''
      this.nextTurn()
      return
    }
    if (this.phase === 'discussion' || this.phase === 'describing') {
      this.voteCalls.delete(id)
      if (this.voteCalls.size * 2 > this.alive().length) {
        this.enterVoting()
        return
      }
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
    if (!p?.isHost) return 'ONLY_HOST'
    if (this.phase !== 'lobby') return 'GAME_STARTED'
    const players = [...this.players.values()]
    if (players.some((x) => !x.isHost && !x.ready)) return 'NOT_ALL_READY'
    const err = validateStart(players.length, this.settings)
    if (err) return err

    /* the world was already resolved in the lobby and previewed there; starting
       must not swap it out from under everyone */
    const { pair } = pickPair(this.usedPairs, this.settings.wordPack)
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
    this.startedAt = Date.now()
    this.startedSeats = players.length
    this.roundHistory = []
    this.mrWhiteGuess = undefined
    this.lastStandMiss = false
    this.guesserId = null
    /* scores are the room's running scoreboard, not the match's — they carry
       across matches. Coins and the match record are derived from `winner`, not
       from score, so nothing persisted depends on this. */
    this.winner = undefined
    this.revealAll = undefined
    this.lastResult = undefined
    this.lastResultRound = undefined
    this.clueLog = []
    this.threads.clear()
    this.rerollsLeft = 2
    this.rerollCalls.clear()
    this.voteCalls.clear()
    this.setPhase('reveal', this.settings.revealSecs, () => this.enterDescribing())
    return null
  }

  /**
   * Host redraw: bad pair landed ("both words identical vibes", inside joke,
   * someone already knows it). Reveal phase only, twice per game; roles stay,
   * only the words change, and the reveal timer restarts.
   */
  rerollWord(byId: string): string | null {
    const p = this.players.get(byId)
    if (!p?.isHost) return 'ONLY_HOST'
    if (this.phase !== 'reveal') return 'NOT_REVEAL'
    if (this.rerollsLeft <= 0) return 'NO_REROLLS'
    this.redraw()
    return null
  }

  /** A redraw is only on the table while the words are still fresh: round 1,
      before anyone has voted on them. */
  private canReroll(): boolean {
    return (this.phase === 'reveal' || this.phase === 'describing') && this.round === 1
  }

  /**
   * Any living player may ask for a redraw — the pair turning out to be one the
   * table already played is something only the table can see. Strictly more than
   * half of the living asking swaps it, on the same budget as the host redraw.
   */
  callReroll(byId: string): string | null {
    const p = this.players.get(byId)
    if (!p) return 'NOT_IN_ROOM'
    if (!this.canReroll()) return 'NOT_REVEAL'
    if (!p.alive) return 'ELIMINATED'
    if (this.rerollsLeft <= 0) return 'NO_REROLLS'
    if (this.rerollCalls.has(byId)) return null
    this.rerollCalls.add(byId)
    if (this.rerollCalls.size * 2 > this.alive().length) this.redraw()
    else this.broadcastState()
    return null
  }

  /**
   * Swap the pair, keep the roles, and restart the round at reveal. Clues given
   * for the old word describe a word nobody holds any more, so they go with it.
   */
  private redraw(): void {
    this.rerollsLeft--
    this.rerollCalls.clear()
    this.voteCalls.clear()
    const { pair } = pickPair(this.usedPairs, this.settings.wordPack)
    const [civWord, ucWord] = Math.random() < 0.5 ? pair : [pair[1], pair[0]]
    this.wordPair = [civWord, ucWord]
    for (const player of this.players.values()) {
      if (player.role) {
        player.word =
          player.role === 'civilian' ? civWord : player.role === 'undercover' ? ucWord : undefined
      }
    }
    this.descriptions = {}
    this.clueLog = this.clueLog.filter((c) => c.round !== this.round)
    this.threads.clear()
    this.systemChat('word_rerolled')
    this.setPhase('reveal', this.settings.revealSecs, () => this.enterDescribing())
  }

  protected enterDescribing(): void {
    this.turnOrder = shuffleOrder(this.alive().map((p) => p.id))
    /* Mr. White opening the round is a coin flip they cannot win — swap the
       first non-white up. If everyone left is white, the order stands. */
    if (this.settings.whiteNeverFirst && this.players.get(this.turnOrder[0])?.role === 'mrwhite') {
      const j = this.turnOrder.findIndex((id) => this.players.get(id)?.role !== 'mrwhite')
      if (j > 0) [this.turnOrder[0], this.turnOrder[j]] = [this.turnOrder[j], this.turnOrder[0]]
    }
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
    if (this.phase !== 'describing') return 'NOT_DESCRIBING'
    const p = this.players.get(id)
    if (!p?.alive) return 'ELIMINATED'
    if (this.turnOrder[this.turnIndex] !== id) return 'NOT_YOUR_TURN'
    if (this.descriptions[id] !== undefined) return 'ALREADY_DESCRIBED'
    const t = typeof text === 'string' ? text.trim() : ''
    if (t.length < 1 || t.length > 120) return 'DESC_LENGTH'
    this.descriptions[id] = t
    this.clueLog.push({ round: this.round, playerId: id, text: t })
    this.nextTurn()
    return null
  }

  protected enterDiscussion(): void {
    this.voteCalls.clear()
    this.setPhase('discussion', this.settings.discussionSecs, () => this.enterVoting())
  }

  /** Legacy host shortcut: cut discussion short directly. The shared player
      path is callVote()'s majority — the UI only uses that one. */
  forceVoting(byId: string): string | null {
    const p = this.players.get(byId)
    if (!p?.isHost) return 'ONLY_HOST'
    if (this.phase !== 'discussion') return 'NOT_DISCUSSION'
    this.enterVoting()
    return null
  }

  /** Any living player may ask to open the vote — while clues are still being
      typed as much as during discussion; once strictly more than half of the
      living table has asked, voting begins immediately. */
  callVote(byId: string): string | null {
    const p = this.players.get(byId)
    if (!p) return 'NOT_IN_ROOM'
    if (this.phase !== 'discussion' && this.phase !== 'describing') return 'NOT_DISCUSSION'
    if (!p.alive) return 'ELIMINATED'
    if (this.voteCalls.has(byId)) return null
    this.voteCalls.add(byId)
    if (this.voteCalls.size * 2 > this.alive().length) this.enterVoting()
    else this.broadcastState()
    return null
  }

  protected enterVoting(): void {
    /* a vote called mid-round leaves turns unspoken — mark them the way the
       describe clock does, so "never described" reads the same either way */
    if (this.phase === 'describing') {
      for (const p of this.alive()) this.descriptions[p.id] ??= ''
    }
    this.voteCalls.clear()
    for (const p of this.players.values()) p.vote = null
    this.threads.clear() // votes replace suspicion threads
    this.setPhase('voting', this.settings.votingSecs, () => this.endVoting())
  }

  /**
   * Point (or clear) this player's single suspicion thread. Purely social:
   * visible to everyone, no rule effect, reset when voting opens.
   */
  setThread(id: string, target: string | null): string | null {
    const p = this.players.get(id)
    if (!p) return 'NOT_IN_ROOM'
    if (this.phase !== 'describing' && this.phase !== 'discussion') return 'NOT_DISCUSSION'
    if (!p.alive) return 'ELIMINATED'
    if (target === null || this.threads.get(id) === target) {
      this.threads.delete(id)
      this.broadcastState()
      return null
    }
    const tgt = this.players.get(target)
    if (!tgt?.alive || target === id) return 'INVALID_TARGET'
    this.threads.set(id, target)
    this.broadcastState()
    return null
  }

  protected clearThreadsFor(id: string): void {
    this.threads.delete(id)
    for (const [from, to] of this.threads) {
      if (to === id) this.threads.delete(from)
    }
  }

  castVote(id: string, target: string): string | null {
    const p = this.players.get(id)
    if (!p || this.phase !== 'voting') return 'NOT_VOTING'
    if (!p.alive) return 'ELIMINATED'
    if (target !== 'skip') {
      const t = this.players.get(target)
      if (!t?.alive) return 'INVALID_TARGET'
      if (target === id) return 'NO_SELF_VOTE'
    }
    p.vote = target
    if (this.alive().every((x) => x.vote != null || !x.connected)) {
      this.endVoting()
    } else {
      this.tightenVoteClock()
    }
    return null
  }

  /**
   * The ballot clock follows the room. Every vote cast pulls the deadline in
   * proportionally — with 60s for 6 voters, 3 in leaves 30s, 5 in leaves 10s —
   * so the table never burns a full minute on one straggler. Never extends,
   * never drops below VOTE_CLOCK_FLOOR.
   */
  protected tightenVoteClock(): void {
    const voters = this.alive()
    const pending = voters.filter((v) => v.vote == null).length
    if (voters.length === 0 || pending === 0) return this.broadcastState()
    const cap = Math.max(VOTE_CLOCK_FLOOR, Math.round((this.settings.votingSecs * pending) / voters.length))
    const left = (this.phaseEndsAt ?? 0) - Date.now()
    if (left <= cap * 1000) return this.broadcastState()
    this.setPhase('voting', cap, () => this.endVoting()) /* broadcasts */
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
    this.lastResultRound = this.round
    this.roundHistory.push({
      round: this.round,
      clues: this.clueLog
        .filter((c) => c.round === this.round)
        .map((c) => ({ playerId: c.playerId, text: c.text })),
      votes,
      counts,
      eliminatedId,
      revealedRole: this.lastResult.revealedRole,
    })
    this.setPhase('result', this.settings.resultSecs, () => this.resolveResult())
  }

  protected resolveResult(): void {
    const eliminatedId = this.lastResult?.eliminatedId
    if (!eliminatedId) {
      const w = deadlockWinner([...this.players.values()], this.lastResult?.votes ?? [])
      if (w) {
        this.gameOver(w)
        return
      }
      this.enterNextRound()
      return
    }
    const p = this.players.get(eliminatedId)
    if (!p) {
      this.enterNextRound()
      return
    }
    p.alive = false
    p.micOn = false
    if (p.role === 'mrwhite') {
      this.guesserId = p.id
      this.setPhase('mrwhite_guess', this.settings.guessSecs, () => this.afterElimination())
      return
    }
    this.afterElimination()
  }

  protected afterElimination(): void {
    if (this.settleOrContinue()) return
    this.enterNextRound()
  }

  /**
   * Returns true when the match is settled or has moved to Mr. White's last
   * guess. Shared by forfeit() and afterElimination() so a death by ballot and
   * a death by leaving-the-table resolve identically.
   */
  protected settleOrContinue(): boolean {
    const players = [...this.players.values()]
    /* the guard is per-player, not per-match: with two Mr. Whites the first one
       can be voted out and guess wrong long before the second is left standing,
       and that second one is still owed their own guess. */
    const lastStandMw = mrWhiteLastStand(players)
      ? players.find((p) => p.alive && p.role === 'mrwhite')
      : undefined
    if (lastStandMw && this.mrWhiteGuess?.playerId !== lastStandMw.id) {
      this.guesserId = lastStandMw.id
      /* set at entry, not at the guess/timeout exits: a last-stand Mr. White
         can also just leave (forfeit, via room:leave or the disconnect grace
         timer), which skips both exits and would otherwise reach gameOver
         with the flag never set. Entry covers every way out. */
      this.lastStandMiss = true
      this.setPhase('mrwhite_guess', this.settings.guessSecs, () =>
        this.gameOver(lastStandWinner([...this.players.values()])),
      )
      return true
    }
    const w = checkWin(players)
    if (w) {
      this.gameOver(w)
      return true
    }
    return false
  }

  guess(id: string, word: string): string | null {
    const p = this.players.get(id)
    if (this.phase !== 'mrwhite_guess') return 'NOT_GUESSING'
    if (!p || p.id !== this.guesserId) return 'ONLY_MRWHITE'
    if (typeof word !== 'string' || word.length > 50) return 'INVALID_WORD'
    const correct = normalizeGuess(word) === normalizeGuess(this.wordPair![0])
    /* the eliminated guesser is already dead — only the last-stand guesser is
       still alive, and only they hand the match to the other survivor. */
    const isLastStandGuesser = p.alive && mrWhiteLastStand([...this.players.values()])
    this.mrWhiteGuess = { playerId: p.id, word, correct }
    if (correct) {
      this.lastStandMiss = false // disproved — the flag was speculative, set at entry
      this.gameOver('mrwhite')
    } else if (isLastStandGuesser) {
      this.gameOver(lastStandWinner([...this.players.values()]))
    } else {
      this.afterElimination()
    }
    return null
  }

  /**
   * A match can end without a vote — a forfeit or disconnect can decide it mid-round.
   * The clues that round still happened, so the record keeps them with an empty tally
   * rather than dropping the round.
   */
  protected flushRound(): void {
    if (!this.startedAt) return
    if (this.roundHistory.some((r) => r.round === this.round)) return
    const clues = this.clueLog
      .filter((c) => c.round === this.round)
      .map((c) => ({ playerId: c.playerId, text: c.text }))
    this.roundHistory.push({
      round: this.round,
      clues,
      votes: [],
      counts: {},
      eliminatedId: null,
    })
  }

  protected gameOver(winner: Winner): void {
    this.flushRound()
    this.winner = winner
    const aliveCivilians = [...this.players.values()].filter((p) => p.alive && p.role === 'civilian').length
    const aliveUndercovers = [...this.players.values()].filter((p) => p.alive && p.role === 'undercover').length
    this.winReason =
      this.mrWhiteGuess?.correct ? 'guessed'
      /* mrwhite can only win here because the other last-stand survivor quit
         mid-guess (a failed last stand never produces winner === 'mrwhite' —
         lastStandWinner only returns 'civilian' | 'undercover') — the flag is
         stale in that case, so this check must come before it. */
      : winner === 'mrwhite' ? 'outnumbered'
      : this.lastStandMiss ? 'misguessed'
      : winner === 'undercover' ? (aliveUndercovers > aliveCivilians ? 'outnumbered' : 'survived')
      : !this.lastResult || this.lastResultRound !== this.round ? undefined
      : this.lastResult.eliminatedId ? 'exposed' : 'deadlock'
    for (const player of this.players.values()) {
      if (
        (winner === 'civilian' && player.role === 'civilian') ||
        (winner === 'undercover' && player.role === 'undercover') ||
        (winner === 'mrwhite' && player.role === 'mrwhite')
      ) {
        player.score++
      }
    }
    this.revealAll = [...this.players.values()]
      .sort((a, b) => a.joinOrder - b.joinOrder)
      .map((p) => ({ playerId: p.id, role: p.role!, word: p.word }))
    this.payouts = this.onMatchEnd?.({
      code: this.code,
      startedAt: this.startedAt,
      endedAt: Date.now(),
      winner,
      winReason: this.winReason,
      rounds: this.round,
      startedSeats: this.startedSeats,
      settings: { ...this.settings },
      players: [...this.players.values()]
        .sort((a, b) => a.joinOrder - b.joinOrder)
        .map((p) => ({
          playerId: p.id,
          userId: p.userId ?? null,
          nickname: p.nickname,
          avatarIdx: p.avatarIdx,
          role: p.role!,
          word: p.word,
          survived: p.alive,
        })),
      history: this.roundHistory,
      mrWhiteGuess: this.mrWhiteGuess,
    }) ?? {}
    this.setPhase('game_over', null)
  }

  playAgain(byId: string): string | null {
    const p = this.players.get(byId)
    if (!p?.isHost) return 'ONLY_HOST'
    if (this.phase !== 'game_over') return 'GAME_NOT_OVER'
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
    this.winReason = undefined
    this.lastStandMiss = false
    this.payouts = {}
    this.lastResult = undefined
    this.lastResultRound = undefined
    this.guesserId = null
    this.chat = []
    this.turnOrder = []
    this.turnIndex = 0
    this.descriptions = {}
    this.clueLog = []
    this.threads.clear()
    this.resolveWorld() /* a replay under 🎲 Random deserves a new world */
    this.setPhase('lobby', null)
    return null
  }

  protected enterNextRound(): void {
    this.round++
    this.enterDescribing()
  }
}

export type Role = 'civilian' | 'undercover' | 'mrwhite'

export type Phase =
  | 'lobby'
  | 'reveal'
  | 'describing'
  | 'discussion'
  | 'voting'
  | 'result'
  | 'mrwhite_guess'
  | 'game_over'

export const WORD_PACKS = ['vi', 'en'] as const
export type WordPack = (typeof WORD_PACKS)[number]

/** Weather doubles as time-of-day: one dial drives the whole lighting model. */
export const WEATHER_THEMES = [
  'sunny', 'partly', 'golden', 'sunset', 'night', 'rain', 'storm', 'snow', 'fog', 'windy',
] as const
export type WeatherTheme = (typeof WEATHER_THEMES)[number]

/** A place is a whole layered scene, not a background swap. */
export const PLACES = [
  'beach', 'sunsetBeach', 'meadow', 'flowerField', 'forest', 'autumn', 'campsite',
  'lakeside', 'mountain', 'desert', 'rooftop', 'office', 'living',
] as const
export type Place = (typeof PLACES)[number]

/** Five signature throwables — deliberately few and very memorable. */
export const THROW_ITEMS = ['tomato', 'egg', 'milktea', 'brick', 'icecream'] as const
export type ThrowItem = (typeof THROW_ITEMS)[number]
export const THROW_EMOJI: Record<ThrowItem, string> = {
  tomato: '🍅',
  egg: '🥚',
  milktea: '🧋',
  brick: '🧱',
  icecream: '🍦',
}

/** Self-expressions: what you can do to yourself, never aimed at anyone. */
export const EXPRESSIONS = ['wave', 'laugh', 'clap', 'facepalm', 'shrug', 'drink'] as const
export type Expression = (typeof EXPRESSIONS)[number]

export type RoomSettings = {
  undercovers: number
  mrWhites: number
  discussionSecs: number
  votingSecs: number
  guessSecs: number
  revealSecs: number
  resultSecs: number
  describeSecs: number
  weather: 'random' | WeatherTheme
  place: 'random' | Place
  wordPack: WordPack
  /** Mr. White speaking first has nothing to go on — slide them off the lead. */
  whiteNeverFirst: boolean
}

export const DEFAULT_SETTINGS: RoomSettings = {
  undercovers: 1,
  mrWhites: 1,
  discussionSecs: 180,
  votingSecs: 30,
  guessSecs: 20,
  revealSecs: 5,
  resultSecs: 8,
  describeSecs: 30,
  weather: 'random',
  place: 'random',
  wordPack: 'vi',
  whiteNeverFirst: true,
}

export const SETTINGS_LIMITS: Record<
  Exclude<keyof RoomSettings, 'weather' | 'place' | 'wordPack' | 'whiteNeverFirst'>,
  [number, number]
> = {
  undercovers: [1, 3],
  mrWhites: [0, 2],
  discussionSecs: [30, 600],
  votingSecs: [15, 120],
  guessSecs: [10, 60],
  revealSecs: [3, 10],
  resultSecs: [5, 20],
  describeSecs: [10, 60],
}

export const MIN_PLAYERS = 4
export const MAX_PLAYERS = 10

/**
 * Mr. White is its own faction, so only the undercovers race the civilians.
 * Keeping the undercovers strictly below the civilians means one wrong vote
 * drops the table to parity — still playable — instead of ending the match.
 */
export const maxUndercoversFor = (playerCount: number, mrWhites: number): number =>
  Math.floor((playerCount - mrWhites - 1) / 2)
export const AVATAR_COUNT = 14

export type PublicPlayer = {
  id: string
  nickname: string
  avatarIdx: number
  score: number
  alive: boolean
  connected: boolean
  ready: boolean
  isHost: boolean
  hasVoted: boolean
  micOn: boolean
}

export type VoteRecord = { voterId: string; target: string } // target: playerId | 'skip'

export type LastResult = {
  votes: VoteRecord[]
  counts: Record<string, number> // per target incl. 'skip'
  eliminatedId: string | null
  revealedRole?: Role
}

export type Winner = 'civilian' | 'undercover' | 'mrwhite'

/** Why the match ended, decided by the server where the facts are. */
export type WinReason = 'exposed' | 'survived' | 'guessed' | 'misguessed' | 'outnumbered' | 'deadlock'

/** One earned line on the result sheet: which entry in the server's COIN_TABLE, and how much. */
export type CoinLine = { key: string; n: number }

/** One pinned clue on the evidence board (non-empty describing submissions). */
export type ClueEntry = { round: number; playerId: string; text: string }

export type ClientRoomState = {
  code: string
  phase: Phase
  round: number
  settings: RoomSettings
  phaseEndsAt?: number // epoch ms
  weather?: WeatherTheme
  place?: Place
  turnOrder?: string[]
  turnIndex?: number
  descriptions?: Record<string, string>
  you: { id: string; role?: Role; word?: string; alive: boolean; isHost: boolean }
  players: PublicPlayer[]
  /** word-redraws remaining — present only while a redraw is on the table (round 1) */
  rerollsLeft?: number
  /** who has asked to redraw the words — majority of the living swaps them (round 1 only) */
  rerollCalls?: string[]
  /** full-game clue log, grouped by round on the evidence board */
  clues?: ClueEntry[]
  /** suspicion threads: voterless social signals, from -> to, visible to all */
  threads?: Record<string, string>
  /** who has asked to open the vote — majority of the living starts it (describing + discussion) */
  voteCalls?: string[]
  lastResult?: LastResult
  /** who owes the table a guess — the eliminated Mr. White, or the last one standing */
  guesserId?: string
  winner?: Winner
  revealAll?: { playerId: string; role: Role; word?: string }[]
  /** why `winner` won — game over only */
  winReason?: WinReason
  /** the requesting player's own coins for this match — game over only, never anyone else's */
  payout?: { lines: CoinLine[]; balance: number }
  /** Mr. White's final-guess word, for the player who made it — game over only */
  mrWhiteGuess?: { playerId: string; word: string }
}

export const REACTION_EMOJI = ['😂', '😱', '🤔', '❤️', '🔥', '🍅'] as const
export type ReactionEmoji = (typeof REACTION_EMOJI)[number]

export type ChatMessage = {
  id: string
  playerId: string // 'system' for system messages
  nickname: string
  text: string
  ts: number
  /** Structured system message: client renders t(sys.key, sys.params) in its own language. */
  sys?: { key: string; params?: Record<string, string> }
  /** emoji -> reacting player ids (toggled via chat:react) */
  reactions?: Record<string, string[]>
}

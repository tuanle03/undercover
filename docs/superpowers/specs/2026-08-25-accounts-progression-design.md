# Accounts, Match History & Progression (v3a) — Design

Status: approved for planning · Date: 2026-08-25

Turns Undercover from a stateless party toy into a game with identity:
Google sign-in, a persistent profile, recorded match history with a replay
summary, a global leaderboard, and coins awarded for performance.

Cosmetics and the shop are **out of scope here** — they are phase B and get
their own spec (`v3b`). This spec ends at "coins are earned and stored".

## 1. Goals & non-goals

**Goals**

- Every player is a real account (Google), stable across sessions and devices.
- Profile: display name, avatar, coin balance, aggregate stats per role.
- Match history: a row per finished match, openable as a replay summary.
- Global leaderboard.
- Coins awarded at `game_over` by a performance table.

**Non-goals**

- Shop, inventory, equipping, cosmetic rendering (phase B).
- XP / levels — the user chose a single currency.
- Anti-farm beyond the minimum rule in §6.
- Multi-region / hosted deployment. The game runs on the user's own machine
  (exposed through the existing cloudflared tunnel), so a local SQLite file
  is the whole storage story.

## 2. Architecture

Chosen approach: **an account layer wrapped around the existing `Room`.**

`Room` keeps its own ephemeral `playerId` space, its reconnect logic, its
spectator handling and its 20 test files. The account layer adds three
things around it:

1. **Before the room** — the socket handshake carries a session token; the
   server resolves it to a `userId` and a profile before `room:create` /
   `room:join` are allowed to run.
2. **Inside the player record** — `Player` gains a `userId` field, carried so
   the match writer knows who actually played.
3. **After the room** — `Room` calls an injected `onMatchEnd` hook at
   `gameOver()`; `index.ts` passes a function that writes the match and
   awards coins.

**Changes to `Room` are deliberately small and enumerated:**

- `Player` gains `userId: string`.
- `addPlayer(nickname, avatarIdx, userId)` takes the id as a third argument.
- `startedAt: number` is stamped when `start()` leaves the lobby.
- `roundHistory: RoundRecord[]` accumulates what `lastResult` currently
  overwrites each round.
- The constructor takes an optional `onMatchEnd(record)` callback, invoked at
  the end of `gameOver()`. `Room` itself never touches the database.

Rejected alternatives: rewriting `Room` so `playerId === userId` (breaks
reconnect, spectator and every test for no user-visible gain); a separate
meta service (absurd for one local process).

New modules:

| File | Purpose |
|---|---|
| `server/src/db.ts` | opens the SQLite handle, runs schema DDL, exports it |
| `server/src/store.ts` | all queries: users, sessions, matches, stats, leaderboard |
| `server/src/auth.ts` | Google ID-token verification, session mint/resolve, dev mode |
| `server/src/routes.ts` | the HTTP API in §5, mounted by `createApp()` |
| `server/src/coins.ts` | pure `awardCoins(match) -> Record<userId, number>` |
| `client/src/auth.tsx` | auth context: session token, profile, login, logout |
| `client/src/api.ts` | `fetch` wrapper that attaches the bearer token |
| `client/src/screens/Login.tsx` | the sign-in gate |
| `client/src/screens/Profile.tsx` | stats, history, replay, leaderboard |

## 3. Storage

`node:sqlite` — built into Node 26, which this machine runs. **Zero new
dependencies** for the database. Path from `DB_PATH`, default
`./data/undercover.db`; tests use `:memory:`.

```sql
CREATE TABLE users (
  id            TEXT PRIMARY KEY,          -- ULID-ish random hex
  google_sub    TEXT UNIQUE,               -- NULL for dev-mode users
  email         TEXT,
  display_name  TEXT NOT NULL,
  avatar_idx    INTEGER NOT NULL DEFAULT 0,
  coins         INTEGER NOT NULL DEFAULT 0,
  created_at    INTEGER NOT NULL,
  last_seen_at  INTEGER NOT NULL,
  last_daily_at INTEGER                    -- epoch ms of last daily bonus
);

CREATE TABLE sessions (
  token      TEXT PRIMARY KEY,             -- 32 random bytes, hex
  user_id    TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

CREATE TABLE matches (
  id           TEXT PRIMARY KEY,
  room_code    TEXT NOT NULL,
  started_at   INTEGER NOT NULL,
  ended_at     INTEGER NOT NULL,
  winner       TEXT NOT NULL,              -- civilian | undercover | mrwhite
  rounds       INTEGER NOT NULL,
  settings_json TEXT NOT NULL,             -- RoomSettings snapshot
  summary_json TEXT NOT NULL               -- MatchSummary, see §4
);
CREATE INDEX matches_ended ON matches(ended_at DESC);

CREATE TABLE match_players (
  match_id  TEXT NOT NULL REFERENCES matches(id),
  user_id   TEXT NOT NULL REFERENCES users(id),
  nickname  TEXT NOT NULL,                 -- name at the time of the match
  avatar_idx INTEGER NOT NULL,
  role      TEXT NOT NULL,                 -- civilian | undercover | mrwhite
  word      TEXT,
  survived  INTEGER NOT NULL,              -- 0/1, alive at game over
  won       INTEGER NOT NULL,              -- 0/1
  coins     INTEGER NOT NULL,
  PRIMARY KEY (match_id, user_id)
);
CREATE INDEX match_players_user ON match_players(user_id);
```

Aggregate stats are **derived** from `match_players` with a `GROUP BY role`
query, not stored. At friend-group scale (thousands of rows) this is free,
and it can never drift from the history the user is reading.

Phase B will add `inventory` and `equipped` — not created here.

## 4. Match summary (replay)

One JSON blob per match rather than per-round tables. It is written once,
read whole, and never queried by field.

```ts
type MatchSummary = {
  players: { userId: string; nickname: string; avatarIdx: number
             role: Role; word?: string; survived: boolean }[]
  rounds: {
    round: number
    clues: { userId: string; text: string }[]      // from Room.clues
    votes: { voterId: string; target: string }[]   // userIds, or 'skip'
    counts: Record<string, number>
    eliminatedId: string | null
    revealedRole?: Role
  }[]
  mrWhiteGuess?: { userId: string; word: string; correct: boolean }
}
```

`Room` today overwrites `lastResult` every round, so it gains a
`roundHistory: RoundRecord[]` that each `afterElimination()` pushes to. Ids
inside the summary are **userIds**, not room playerIds, so a replay stays
readable after the room is gone; the room-playerId → userId mapping is
applied once, by the match writer, at `onMatchEnd`.

## 5. Auth

**Mode switch.** `AUTH_MODE` env: `google` (default) or `dev`.

- `google` — the real flow. `GOOGLE_CLIENT_ID` must be set or the server
  refuses to boot; there is no silent fallback to an open server.
- `dev` — no Google. `POST /auth/dev` mints a user from a supplied display
  name, and a socket that connects with no session gets an ephemeral user
  named from its `room:create`/`room:join` payload. Ephemeral dev users are
  ordinary `users` rows, so match recording and coin awards work identically
  in both modes. This keeps the 22
  existing test files working unchanged, and lets the game run offline.
  Tests set `AUTH_MODE=dev`, `DB_PATH=:memory:` in the vitest env.

**Google flow.**

1. The client loads Google Identity Services and renders the sign-in button.
2. The credential callback posts the ID token to `POST /auth/google`.
3. The server verifies it with `google-auth-library` — the one new
   dependency. Hand-rolling JWKS fetch, key rotation, and `aud`/`iss`/`exp`
   checks is ~40 lines of security-critical crypto to save one install; not
   worth it at a trust boundary.
4. Upsert `users` by `google_sub`; on first insert take `display_name` from
   the Google profile name, `avatar_idx` random in `[0, AVATAR_COUNT)`.
5. Mint a session: 32 random bytes hex, 30-day expiry, refreshed on use when
   under 25 days remain.
6. Respond `{ token, user }`. The client keeps the token in localStorage
   under `undercover-auth` — a **separate key** from the existing
   `undercover-session` room cache, which keeps its current meaning.

**Socket integration.** `socket.handshake.auth` gains `session`. On connect
the server resolves it to `ctx.user`; if it is missing or invalid in
`google` mode, the server emits `auth:required` and every room event returns
`NOT_AUTHED`. The existing `playerId`/`roomCode` resume path is unchanged and
still runs after the user is resolved.

**Identity is server-owned.** In `google` mode the nickname and avatar on the
seat come from `users.display_name` / `users.avatar_idx`; the client's
`room:create`/`room:join` payload fields are ignored, so nobody can wear
someone else's name. In `dev` mode the payload still wins, which is what the
current tests assert.

**One seat per account.** `room:join` rejects with `ALREADY_IN_ROOM` when the
room already holds a connected player with the same `userId`.

**HTTP API** (all bearer-authed except where noted):

| Route | Returns |
|---|---|
| `POST /auth/google` | `{ token, user }` |
| `POST /auth/dev` | `{ token, user }` — 404 unless `AUTH_MODE=dev` |
| `POST /auth/logout` | deletes the session row |
| `GET /api/me` | profile + coins |
| `PATCH /api/me` | edit `display_name` (2-20 chars) / `avatar_idx` |
| `GET /api/me/stats` | aggregate stats, §7 |
| `GET /api/me/matches?before=&limit=` | history page, newest first, limit ≤ 50 |
| `GET /api/matches/:id` | the `MatchSummary` — only for a participant |
| `GET /api/leaderboard?sort=coins\|wins` | top 50, public |

Vite's dev proxy gains `/api` and `/auth` alongside `/socket.io`.

## 6. Coins

Awarded once, at `gameOver()`, by the pure function in `coins.ts`.

**Eligibility (the whole anti-farm rule).** A match is recorded and coins are
paid only when it started with at least `MIN_PLAYERS` (4) seats and reached
`game_over` through play. Abandoned rooms and sub-4 matches write nothing.

| Award | Coins |
|---|---|
| Finished the match | 10 |
| On the winning side | +20 |
| Civilian: voted for a bad player who got eliminated | +5 per round, cap 15 |
| Undercover: won | +10 |
| Undercover: still alive at game over | +5 |
| Mr. White: won by guessing the civilian word | +25 |
| Mr. White: alive when 3 or fewer players remain | +5 |
| First recorded match of the calendar day | +25 |

The daily bonus reads and writes `users.last_daily_at`, compared by local
calendar date. Balancing these numbers is a knob, not a rewrite — they live
as one exported const table in `coins.ts`.

## 7. Profile & history UI

- **Login gate** — `Login.tsx` replaces `Home.tsx` when no session exists.
  `Home.tsx` loses its name input and avatar grid; it shows a profile chip
  (avatar, name, coin balance) plus create/join, and the name/avatar move to
  the profile editor.
- **Profile** — three tabs:
  - *Stats*: matches played, overall win rate, a win-rate row per role
    (civilian / undercover / mrwhite), current and best win streak.
  - *History*: paged list — date, room code, role, word, win/loss, coins
    earned. Tapping a row opens the replay summary: per round, every clue,
    the vote tally, who went out and what they were; Mr. White's guess if
    there was one; and everyone's role at the end.
  - *Leaderboard*: top 50 by coins, with a wins toggle.
- All strings go through the existing i18n files (`en.ts` / `vi.ts`).

## 8. Testing

- `coins.ts` is pure — a table test per row in §6, plus the eligibility gate.
- `store.ts` against `:memory:` — user upsert idempotency, session expiry,
  match write + read-back, stats aggregation, leaderboard ordering, and the
  participant-only guard on `GET /api/matches/:id`.
- `auth.ts` — dev login mints a usable session; an unknown token is refused;
  an expired session is refused; in `google` mode a socket without a session
  cannot create a room; the server refuses to boot in `google` mode with no
  `GOOGLE_CLIENT_ID`.
- An end-to-end test: four dev clients play a full match through sockets, and
  the expected rows appear in `matches` / `match_players` with the expected
  coin totals.
- The 22 existing test files must pass **unchanged** — that is the acceptance
  criterion for the `dev` auth mode.

## 9. Risks

- **Google client setup is manual.** The user has to create an OAuth client in
  the Google Cloud console and authorize the tunnel origin. The server should
  fail loudly with that instruction rather than half-working.
- **Tunnel origin churn.** A cloudflared quick-tunnel URL changes on restart
  and would break the authorized origin; the stable
  `undercover.cnmeo.site` hostname must be the one registered.
- **DB file durability.** `data/` is git-ignored and lives on the user's
  machine; no backup story is in scope. Say so in the README.

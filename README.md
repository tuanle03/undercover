# Undercover 🕵️

A realtime social-deduction party game for 4–10 people, played in the browser.
Everyone gets a secret word. A few get a slightly different one. One gets nothing
at all. Describe, suspect, vote — before the impostors are exposed, or you are.

Node + Socket.io + React + TypeScript. Rooms live in memory; accounts, matches
and coins persist in SQLite. No database server to run.

![The sign-in screen](docs/screenshots/01-login.jpg)

---

## The game

**Roles.** Civilians share a word. Undercovers get a near-miss of it — close
enough to bluff with. Mr. White gets nothing and has to infer the word from what
everyone else says.

**A round.** Each player takes one turn describing their word in a single
sentence, in a fresh random order every round. Then the table discusses, calls a
vote, and someone goes home. Their role is revealed. Repeat until one side wins.

**Mr. White's last stand.** When Mr. White is the only impostor left against one
other player, they get a single guess at the secret word. Guess right and they
steal the match.

### The lobby

Rooms are a four-letter code. Tap the code to copy an invite link. The scene is a
diorama — 13 worlds and 10 weather moods, picked at random or set by the host.

![The lobby, four players around a campfire](docs/screenshots/03-lobby.jpg)

The host configures the match in the rail's **Cài đặt** tab — how many
Undercovers and Mr. Whites, which word pack, the world and weather, and every
phase timer. Changes save as you make them and guests see the summary live.

![Match settings in the rail](docs/screenshots/04-settings.jpg)

### Describing

Your word sits top-left, hidden behind a hold-to-reveal pill so a shoulder-surfer
cannot read it. A spotlight marks whose turn it is. Clues stay pinned in the rail
for the whole match, so you can re-read round one while voting in round three.

![The describing phase](docs/screenshots/05-describing.jpg)

### Voting

Vote by tapping a player. The tally plays back as a polaroid — who went out, and
what they turned out to be. A tied vote eliminates nobody and the round repeats,
unless the table is deadlocked, in which case the ballots themselves decide it.

![A tied vote](docs/screenshots/06-verdict.jpg)

### The result

When it ends, the game says **why** it ended — not just who won. Every player's
role and word is revealed, and the coins are itemised rather than dropped in as a
single number.

![The result sheet](docs/screenshots/07-result.jpg)

---

## Outside the room

Real URLs throughout: `/` `/rank` `/me` `/me/history/:id` `/r/CODE`. Every screen
is linkable, survives a reload, and responds to the browser's Back button.
Signing in at a room link drops you straight into that room.

### Home

![Home](docs/screenshots/02-home.jpg)

### Profile

Your record: matches, win rate, streak, coins, and a per-role breakdown. The
history list links each match to its replay.

![Profile](docs/screenshots/08-profile.jpg)

### Leaderboard

Top 50 by coins earned. If you are outside it, your real rank is pinned at the
bottom.

![Leaderboard with a pinned row](docs/screenshots/09-rank.jpg)

### Replay

Any past match, round by round: the header says whether you won and why, the
coins it paid, every player's role and word, then the clues as they were actually
typed and what each vote decided. A full page on a phone, a drawer over your
profile on desktop.

![The replay drawer](docs/screenshots/10-replay.jpg)

---

## Running it

```bash
npm install
cp .env.example .env    # AUTH_MODE=guest works immediately
npm run dev             # server :3001 + vite :5173
```

Need players? `node scripts/bots.mjs CODE` seats three guest bots that ready up,
describe, vote and guess on a timer. Set `PORT` if the server is not on 3001.

```bash
npm test                # server + client suites
npm run build           # builds the client, typechecks both workspaces
npm start               # serves client + socket on :3001
```

Deploy anywhere Node runs — Railway, Fly, Render — as a single process. Rooms are
lost on restart by design; accounts and history are not.

## Accounts

Profiles, match history and coin balances live in a SQLite file (`DB_PATH`,
default `./data/undercover.db`) written with Node's built-in `node:sqlite`.

- **`AUTH_MODE=guest`** — no setup. The name typed at sign-in mints an account
  tied to that one browser on that one device. Any friend can join with nothing
  but the URL. The tradeoff is durability: clearing site data, or opening the
  game in another browser, loses that account's history and coins for good.
- **`AUTH_MODE=google`** — cross-device. The same profile follows a real Google
  account across browsers and devices. Needs an OAuth client, and the server
  refuses to boot without one — there is no silent fallback to an open server.
  **Guest sign-in still works in this mode**, so a player without a Google
  account is never locked out.

To set up Google sign-in:

1. Google Cloud console → APIs & Services → Credentials → Create OAuth client ID → Web application.
2. Add the exact origin the game is served from to *Authorized JavaScript origins*.
3. Put the client id in both `GOOGLE_CLIENT_ID` and `VITE_GOOGLE_CLIENT_ID`.

The database file is not backed up by anything. Deleting `data/` resets every
account, match and balance.

## Coins

Paid at the end of a match: 10 for finishing, 20 more on the winning side, role
bonuses on top, and 25 for your first match of the day. Every number lives in one
table in `server/src/coins.ts`. A match is only recorded when it started with at
least four players and ran to game over.

## Voice chat

Every room has peer-to-peer voice — a WebRTC mesh signalled over the same socket,
STUN-only by default. The mic starts muted; press the 🎙️ button to join. Players
who are voted out can still hear but cannot transmit, and whoever is talking
glows in the scene.

Voice needs a secure context (https, or localhost for dev). Over plain http on a
LAN `navigator.mediaDevices` is undefined and voice silently disappears.

Optional TURN for hard NATs — without it roughly 10–15% of networks fail to
connect:

```bash
VITE_TURN_URL=turn:example.com:3478 VITE_TURN_USER=user VITE_TURN_PASS=pass npm run build
```

## Audio

The four ambient WAV loops in `client/src/assets/` are generated, not downloaded:
`node scripts/gen-audio.mjs` rewrites them.

## Layout

```
server/    Express + Socket.io, game rules, SQLite persistence
client/    React + Vite; client/src/stage/ is the in-room diorama and HUD
shared/    Types and pure helpers both sides import
docs/      Design specs, plans, and the v8 mockup
```

The client test suite has no jsdom, so anything worth testing on the client is
extracted as a pure function — path parsing, coin formatting, result wording,
relative dates. Screens are verified in a browser instead.

## Design specs

Written before the code, and kept:

| | |
|---|---|
| The game | `docs/superpowers/specs/2026-08-14-undercover-webgame-design.md` |
| The diorama scene | `docs/superpowers/specs/2026-08-14-office-scene-v2a-design.md` |
| Voice chat | `docs/superpowers/specs/2026-08-14-voice-chat-v2b-design.md` |
| Turn-based describing | `docs/superpowers/specs/2026-08-14-turn-based-describe-v2c-design.md` |
| Accounts and coins | `docs/superpowers/specs/2026-08-25-accounts-progression-design.md` |
| The v8 shell redesign | `docs/superpowers/specs/2026-09-08-shell-v8-design.md` |

The v8 mockup that the current UI was built against is `docs/design/proto-v8-shell.html` — open it in a browser.

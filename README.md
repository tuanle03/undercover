# Undercover 🕵️

Realtime social-deduction party game (Civilian / Undercover / Mr. White).
Node + Socket.io + React. Rooms live in memory and are lost on restart.
Accounts, matches and coin balances persist in SQLite.

## Dev

```bash
npm install
npm run dev        # server :3001 + vite :5173
```

Need players? `node scripts/bots.mjs CODE` seats three guest bots in room CODE
that ready up, describe, vote and guess on a timer (server on $PORT, default 3001).

## Test

```bash
npm test
```

## Production

```bash
npm run build      # builds client, typechecks server
npm start          # serves client + socket on :3001 (PORT env to override)
```

Deploy: any Node host (Railway/Fly/Render), single process. Rooms are
lost on restart by design.

Design spec: `docs/superpowers/specs/2026-08-14-undercover-webgame-design.md`

## Office scene (v2a)

The game screen renders an office: characters sit at desks, chat appears as
bubbles over their heads, weather ambience is picked per game (host can force
a theme in the lobby), and players can throw cosmetic items at each other
(3s cooldown, purely visual). Voting happens by tapping a character.

Audio is generated, not downloaded: `node scripts/gen-audio.mjs` rewrites the
four WAV loops in `client/src/assets/`.

Design spec: `docs/superpowers/specs/2026-08-14-office-scene-v2a-design.md`

## Voice chat (v2b)

Every room has peer-to-peer voice: a WebRTC mesh signalled over the same
socket connection, STUN-only by default. The mic starts muted — press the
🎙️ button to join the conversation. Players who are voted out can still
hear but cannot transmit, and whoever is talking glows in the office scene.

Voice needs a secure context (https, or localhost for dev) — over plain http
on a LAN `navigator.mediaDevices` is undefined and voice silently disappears.

Optional TURN for hard NATs (otherwise ~10-15% of networks fail to connect):

```bash
VITE_TURN_URL=turn:example.com:3478 VITE_TURN_USER=user VITE_TURN_PASS=pass npm run build
```

Design spec: `docs/superpowers/specs/2026-08-14-voice-chat-v2b-design.md`

## Turn-based describing (v2c)

Each round starts with a describing phase: players take turns — in a fresh
random order every round — typing one sentence about their word. Chat and
the microphone stay locked until everyone has had a turn; a player who runs
out of time is marked as skipped. The sentences stay pinned next to each
character for the rest of the round, so they can be re-read while voting.

A room can also be up to half bad players now (6 players → up to 3), and the
per-turn time limit is a host setting.

Design spec: `docs/superpowers/specs/2026-08-14-turn-based-describe-v2c-design.md`

## Accounts, history and coins (v3a)

Players have accounts. Their profile, match history and coin balance live in
a SQLite file (`DB_PATH`, default `./data/undercover.db`) written with Node's
built-in `node:sqlite` — there is no database server to run. There are two
ways to authenticate those accounts:

- **`AUTH_MODE=guest`** — no setup. The name typed at the login screen mints
  an account tied to that one browser on that one device: no Google Cloud
  project, no OAuth client, so any friend can join with nothing but the URL.
  The tradeoff is durability — the account lives in that browser's storage
  only. Clearing site data, or opening the game in a different browser or
  device, loses its history and coins for good; there is no way to sign back
  into it. `dev` still works as a deprecated alias for this mode.
- **`AUTH_MODE=google`** — cross-device. Sign in with a real Google account,
  so the same profile, history and coins follow across browsers and devices.
  Needs an OAuth client (below), and the server refuses to boot without one —
  there is no silent fallback to an open server. Guest sign-in still works
  in this mode too, for a player without a Google account — only Google
  login itself is refused when the server is in guest mode.

```bash
cp .env.example .env    # AUTH_MODE=guest works immediately, no further setup
npm run dev
```

To switch to `AUTH_MODE=google`, set up a Google client once:

1. Google Cloud console → APIs & Services → Credentials → Create OAuth client ID → Web application.
2. Add the exact origin the game is served from to *Authorized JavaScript origins*
   (`http://localhost:5173` for dev, `https://undercover.cnmeo.site` for the tunnel).
3. Put the client id in both `GOOGLE_CLIENT_ID` and `VITE_GOOGLE_CLIENT_ID`.

Coins are paid at the end of a match: 10 for finishing, 20 more on the winning
side, and role bonuses on top (see `server/src/coins.ts`, which holds every
number in one table). A match is only recorded when it started with at least
four signed-in players and ran to game over.

The database file is not backed up by anything. Deleting `data/` resets every
account, match and balance.

Design spec: `docs/superpowers/specs/2026-08-25-accounts-progression-design.md`

# Undercover 🕵️

Realtime social-deduction party game (Civilian / Undercover / Mr. White).
Node + Socket.io + React. No database — rooms live in memory.

## Dev

```bash
npm install
npm run dev        # server :3001 + vite :5173
```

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

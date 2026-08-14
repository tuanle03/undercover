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

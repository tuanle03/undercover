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

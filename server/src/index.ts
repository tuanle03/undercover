import express from 'express'
import { createServer } from 'node:http'
import { Server } from 'socket.io'

export function createApp() {
  const app = express()
  const http = createServer(app)
  const io = new Server(http, { cors: { origin: true } })
  app.get('/health', (_req, res) => res.json({ ok: true }))
  return { app, http, io }
}

const isMain = process.argv[1]?.endsWith('index.ts')
if (isMain) {
  const { http } = createApp()
  const port = Number(process.env.PORT) || 3001
  http.listen(port, () => console.log(`undercover server on :${port}`))
}

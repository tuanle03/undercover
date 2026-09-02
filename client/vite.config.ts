import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The root .env is the one place ports are configured, but Vite only feeds it to
// client code (VITE_* via envDir) — this config file reads process.env, so it has
// to load the file itself or the proxy silently keeps pointing at the default.
const envFile = fileURLToPath(new URL('../.env', import.meta.url))
if (existsSync(envFile)) process.loadEnvFile(envFile)

const serverPort = process.env.SERVER_PORT ?? process.env.PORT ?? 3001
const target = `http://127.0.0.1:${serverPort}`

export default defineConfig({
  envDir: '..',
  plugins: [react()],
  server: {
    fs: { allow: ['..'] },
    // served through the cnmeo cloudflare tunnel in dev
    allowedHosts: ['undercover.cnmeo.site'],
    // dev proxy target; set PORT (or SERVER_PORT) in .env when another app holds 3001
    proxy: {
      '/socket.io': { target, ws: true },
      '/api': { target },
      '/auth': { target },
    },
  },
})

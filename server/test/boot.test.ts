import { describe, it, expect } from 'vitest'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const entry = fileURLToPath(new URL('../src/index.ts', import.meta.url))

// npm workspaces hoist bin symlinks: tsx's may live under server/node_modules/.bin
// or get hoisted to the repo root, depending on the install. Check both rather
// than going through npx, which spawns tsx as a real child of npx and would
// leave it orphaned when we kill only the npx pid.
const tsxBin = [
  fileURLToPath(new URL('../node_modules/.bin/tsx', import.meta.url)),
  fileURLToPath(new URL('../../node_modules/.bin/tsx', import.meta.url)),
].find(existsSync)

/**
 * Every other test imports createApp() directly, so none of them exercise the
 * real ESM entry point — which is how a server that could not start at all
 * shipped with a green suite.
 */
describe('server boot', () => {
  it('starts the real entry point and answers /health', async () => {
    if (!tsxBin) throw new Error('tsx binary not found under node_modules/.bin (server or repo root)')
    const port = 3400 + Math.floor(Math.random() * 200)
    const child = spawn(tsxBin, [entry], {
      env: { ...process.env, AUTH_MODE: 'dev', DB_PATH: ':memory:', PORT: String(port) },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    })
    const errors: string[] = []
    child.stderr.on('data', (b) => errors.push(String(b)))
    let exited: { code: number | null; signal: string | null } | null = null
    child.on('exit', (code, signal) => { exited = { code, signal } })
    try {
      let res: Response | null = null
      for (let i = 0; i < 60 && !res && !exited; i++) {
        await new Promise((r) => setTimeout(r, 250))
        res = await fetch(`http://127.0.0.1:${port}/health`).catch(() => null)
      }
      expect(exited, `server exited early: ${errors.join('')}`).toBeNull()
      expect(errors.join('')).not.toMatch(/ReferenceError|SyntaxError|Cannot find/)
      expect(res?.status).toBe(200)
      expect(await res!.json()).toEqual({ ok: true })
    } finally {
      // detached + negative pid kills the whole group: killing just the pid can
      // leave the real server running as an orphan holding the port
      try {
        process.kill(-child.pid!, 'SIGKILL')
      } catch {
        child.kill('SIGKILL')
      }
    }
  }, 30_000)
})

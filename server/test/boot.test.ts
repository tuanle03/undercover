import { describe, it, expect } from 'vitest'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const entry = fileURLToPath(new URL('../src/index.ts', import.meta.url))

/**
 * Every other test imports createApp() directly, so none of them exercise the
 * real ESM entry point — which is how a server that could not start at all
 * shipped with a green suite.
 */
describe('server boot', () => {
  it('starts the real entry point and answers /health', async () => {
    const port = 3400 + Math.floor(Math.random() * 200)
    const child = spawn('npx', ['tsx', entry], {
      env: { ...process.env, AUTH_MODE: 'dev', DB_PATH: ':memory:', PORT: String(port) },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const errors: string[] = []
    child.stderr.on('data', (b) => errors.push(String(b)))
    try {
      let res: Response | null = null
      for (let i = 0; i < 60 && !res; i++) {
        await new Promise((r) => setTimeout(r, 250))
        res = await fetch(`http://127.0.0.1:${port}/health`).catch(() => null)
      }
      expect(errors.join('')).not.toMatch(/ReferenceError|SyntaxError|Cannot find/)
      expect(res?.status).toBe(200)
      expect(await res!.json()).toEqual({ ok: true })
    } finally {
      child.kill('SIGKILL')
    }
  }, 30_000)
})

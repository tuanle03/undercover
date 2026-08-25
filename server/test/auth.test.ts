import { describe, it, expect, afterEach } from 'vitest'
import { openDb } from '../src/db'
import { resolveSession } from '../src/store'
import { assertAuthConfig, authMode, bearer, loginDev, verifyGoogleIdToken } from '../src/auth'

// authMode() and assertAuthConfig() read process.env on every call, so the
// mode can be flipped in-place — no module reloading needed.
const saved = { ...process.env }
afterEach(() => {
  process.env = { ...saved }
})

describe('auth mode', () => {
  it('defaults to google when AUTH_MODE is unset', () => {
    delete process.env.AUTH_MODE
    expect(authMode()).toBe('google')
  })

  it('refuses to run in google mode without a client id', () => {
    process.env.AUTH_MODE = 'google'
    delete process.env.GOOGLE_CLIENT_ID
    expect(() => assertAuthConfig()).toThrow(/GOOGLE_CLIENT_ID/)
  })

  it('accepts google mode once a client id is present', () => {
    process.env.AUTH_MODE = 'google'
    process.env.GOOGLE_CLIENT_ID = 'client-123'
    expect(() => assertAuthConfig()).not.toThrow()
  })

  it('needs no client id in dev mode', () => {
    process.env.AUTH_MODE = 'dev'
    delete process.env.GOOGLE_CLIENT_ID
    expect(() => assertAuthConfig()).not.toThrow()
  })
})

describe('loginDev', () => {
  it('mints a session that resolves back to the new user', () => {
    const db = openDb(':memory:')
    const { token, user } = loginDev(db, 'Tuấn')
    expect(user.displayName).toBe('Tuấn')
    expect(resolveSession(db, token)!.id).toBe(user.id)
  })
})

describe('verifyGoogleIdToken', () => {
  it('refuses to verify at all when no client id is configured', async () => {
    delete process.env.GOOGLE_CLIENT_ID
    // Without a client id the library would skip the audience check entirely,
    // so this must fail closed rather than verify against no audience.
    await expect(verifyGoogleIdToken('any.token.here')).rejects.toThrow('BAD_TOKEN')
  })
})

describe('bearer', () => {
  it('extracts the token and ignores anything else', () => {
    expect(bearer({ headers: { authorization: 'Bearer abc' } } as any)).toBe('abc')
    expect(bearer({ headers: { authorization: 'Basic abc' } } as any)).toBe('')
    expect(bearer({ headers: {} } as any)).toBe('')
  })
})

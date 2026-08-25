import { OAuth2Client } from 'google-auth-library'
import type { DatabaseSync } from 'node:sqlite'
import { createSession, createDevUser, upsertGoogleUser, type User } from './store'

export type AuthMode = 'google' | 'dev'

export const authMode = (): AuthMode => (process.env.AUTH_MODE === 'dev' ? 'dev' : 'google')

/** Boot guard: a production-mode server with no client id must not start. */
export function assertAuthConfig(): void {
  if (authMode() === 'google' && !process.env.GOOGLE_CLIENT_ID) {
    throw new Error(
      'GOOGLE_CLIENT_ID is required when AUTH_MODE=google. ' +
        'Create an OAuth client at https://console.cloud.google.com/apis/credentials, ' +
        'authorize this origin, then set GOOGLE_CLIENT_ID — or run with AUTH_MODE=dev locally.',
    )
  }
}

let client: OAuth2Client | null = null
const oauth = (): OAuth2Client => (client ??= new OAuth2Client(process.env.GOOGLE_CLIENT_ID))

export async function verifyGoogleIdToken(
  idToken: string,
): Promise<{ sub: string; email?: string; name?: string }> {
  // No client id means no audience check inside the library, which would accept a
  // token minted for any other Google application. Refuse rather than degrade.
  const clientId = process.env.GOOGLE_CLIENT_ID
  if (!clientId) throw new Error('BAD_TOKEN')
  try {
    const ticket = await oauth().verifyIdToken({ idToken, audience: clientId })
    const p = ticket.getPayload()
    if (!p?.sub) throw new Error('BAD_TOKEN')
    return { sub: p.sub, email: p.email, name: p.name }
  } catch {
    throw new Error('BAD_TOKEN')
  }
}

export async function loginWithGoogle(
  db: DatabaseSync,
  idToken: string,
): Promise<{ token: string; user: User }> {
  const profile = await verifyGoogleIdToken(idToken)
  const user = upsertGoogleUser(db, profile)
  return { token: createSession(db, user.id), user }
}

export function loginDev(db: DatabaseSync, displayName: string): { token: string; user: User } {
  const user = createDevUser(db, displayName)
  return { token: createSession(db, user.id), user }
}

export function bearer(req: { headers: Record<string, unknown> }): string {
  const h = req.headers['authorization']
  return typeof h === 'string' && h.startsWith('Bearer ') ? h.slice(7) : ''
}

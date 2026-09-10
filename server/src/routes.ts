import type { Express, NextFunction, Request, Response } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { authMode, bearer, loginGuest, loginWithGoogle } from './auth'
import {
  deleteSession, getLeaderboard, getMatchSummary, getUserMatches, getUserStats,
  rankOf, resolveSession, updateProfile, type LeaderboardResult, type User,
} from './store'

type AuthedRequest = Request & { user?: User }

const publicUser = (u: User) => ({
  id: u.id, displayName: u.displayName, avatarIdx: u.avatarIdx, coins: u.coins,
  createdAt: u.createdAt,
})

export function mountRoutes(app: Express, db: DatabaseSync): void {
  const requireUser = (req: AuthedRequest, res: Response, next: NextFunction) => {
    const user = resolveSession(db, bearer(req))
    if (!user) return res.status(401).json({ error: 'NOT_AUTHED' })
    req.user = user
    next()
  }

  app.post('/auth/google', async (req, res) => {
    if (authMode() !== 'google') return res.status(404).json({ error: 'NOT_FOUND' })
    const idToken = String(req.body?.idToken ?? '')
    try {
      const { token, user } = await loginWithGoogle(db, idToken)
      res.json({ token, user: publicUser(user) })
    } catch {
      res.status(401).json({ error: 'BAD_TOKEN' })
    }
  })

  const guestLogin = (req: Request, res: Response) => {
    /* spec §8: guest accounts work in BOTH modes — a player without a Google
       account still gets to play. /auth/google keeps its google-only guard. */
    const name = String(req.body?.displayName ?? '').trim() || 'Player'
    const { token, user } = loginGuest(db, name.slice(0, 20))
    res.json({ token, user: publicUser(user) })
  }
  app.post('/auth/guest', guestLogin)
  app.post('/auth/dev', guestLogin) // deprecated alias, kept so nothing that still calls it breaks

  app.post('/auth/logout', (req, res) => {
    deleteSession(db, bearer(req))
    res.json({ ok: true })
  })

  app.get('/api/me', requireUser, (req: AuthedRequest, res) => res.json(publicUser(req.user!)))

  app.patch('/api/me', requireUser, (req: AuthedRequest, res) => {
    const patch: { displayName?: string; avatarIdx?: number } = {}
    if (req.body?.displayName !== undefined) patch.displayName = String(req.body.displayName)
    if (req.body?.avatarIdx !== undefined) patch.avatarIdx = Number(req.body.avatarIdx)
    const out = updateProfile(db, req.user!.id, patch)
    if ('error' in out) return res.status(400).json({ error: out.error })
    res.json(publicUser(out))
  })

  app.get('/api/me/stats', requireUser, (req: AuthedRequest, res) =>
    res.json(getUserStats(db, req.user!.id)))

  app.get('/api/me/matches', requireUser, (req: AuthedRequest, res) => {
    const before = Number(req.query.before)
    const limit = Number(req.query.limit)
    res.json(getUserMatches(db, req.user!.id, {
      before: Number.isFinite(before) ? before : undefined,
      limit: Number.isFinite(limit) ? limit : undefined,
    }))
  })

  app.get('/api/matches/:id', requireUser, (req: AuthedRequest, res) => {
    const summary = getMatchSummary(db, String(req.params.id), req.user!.id)
    if (!summary) return res.status(404).json({ error: 'NOT_FOUND' })
    res.json(summary)
  })

  app.get('/api/leaderboard', (req, res) => {
    const sort = req.query.sort === 'wins' ? 'wins' : 'coins'
    const rows = getLeaderboard(db, sort)
    const user = resolveSession(db, bearer(req))
    if (!user) return res.json({ rows } satisfies LeaderboardResult)
    const rank = rankOf(db, sort, user.id)
    // Only a player outside `rows` needs the lookup — the common (in-list) path skips it.
    const mine = rows.find((r) => r.userId === user.id) ?? (() => {
      const stats = getUserStats(db, user.id)
      return { userId: user.id, displayName: user.displayName, avatarIdx: user.avatarIdx,
               coins: user.coins, wins: stats.won, played: stats.played }
    })()
    const result: LeaderboardResult = { rows, me: rank === null ? undefined : { ...mine, rank } }
    res.json(result)
  })
}

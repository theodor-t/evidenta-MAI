import type { NextFunction, Request, Response } from 'express'
import type { AuthenticatedUser } from './types.js'
import { getSessionSecret, verifySessionToken } from './sessionAuth.js'

export interface AuthRequest extends Request {
  user?: AuthenticatedUser
}

export function requireSessionAuth(req: AuthRequest, res: Response, next: NextFunction) {
  res.setHeader('Cache-Control', 'no-store')
  if (process.env.NODE_ENV === 'production' && !req.secure) {
    res.status(400).json({ error: 'Aplicația necesită o conexiune HTTPS' })
    return
  }
  if (!getSessionSecret()) {
    res.status(503).json({ error: 'Autentificarea securizată nu este configurată pe server' })
    return
  }
  const authorization = req.header('authorization') || ''
  const match = /^Bearer ([^\s]+)$/.exec(authorization)
  const user = match ? verifySessionToken(match[1]) : null
  if (!user) {
    res.status(401).json({ error: 'Sesiune invalidă sau expirată' })
    return
  }
  req.user = user
  next()
}

export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction) {
  const message = error instanceof Error ? error.message : 'Eroare internă'
  res.status(500).json({ error: message })
}

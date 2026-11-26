import type { NextFunction, Request, Response } from 'express'
import type { AuthenticatedUser } from './types.js'

export interface AuthRequest extends Request {
  user?: AuthenticatedUser
}

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const roleHeader = req.header('x-mock-role')
  const role = roleHeader === 'SUPER_ADMIN' || roleHeader === 'SECTOR_CHIEF' || roleHeader === 'USER'
    ? roleHeader
    : 'USER'
  req.user = {
    id: 'user-fictional-1',
    name: 'Ilie Munteanu',
    role,
    sectorId: 'sector-2',
    sectorIds: role === 'SECTOR_CHIEF' ? ['sector-1', 'sector-3'] : [],
  }
  next()
}

export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction) {
  const message = error instanceof Error ? error.message : 'Eroare internă'
  res.status(500).json({ error: message })
}

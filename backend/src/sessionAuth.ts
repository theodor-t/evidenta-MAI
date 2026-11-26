import jwt, { type JwtPayload } from 'jsonwebtoken'
import { randomBytes } from 'node:crypto'
import type { AuthenticatedUser, Role } from './types.js'

const jwtIssuer = 'evidenta-mai-api'
const jwtAudience = 'evidenta-mai-app'
let ephemeralDevelopmentSecret: string | null = null

export function getSessionSecret(): string | null {
  const secret = process.env.JWT_SECRET?.trim()
  if (secret && secret !== 'replace-with-a-long-random-secret' && Buffer.byteLength(secret, 'utf8') >= 32) {
    return secret
  }
  if (process.env.NODE_ENV === 'production' || process.env.STORAGE_PROVIDER === 'google') return null
  if (!ephemeralDevelopmentSecret) ephemeralDevelopmentSecret = randomBytes(32).toString('hex')
  return ephemeralDevelopmentSecret
}

export function createSessionToken(user: AuthenticatedUser): string | null {
  const secret = getSessionSecret()
  if (!secret) return null
  return jwt.sign({
    name: user.name,
    role: user.role,
    sectorId: user.sectorId,
    sectorIds: user.sectorIds,
  }, secret, {
    algorithm: 'HS256',
    subject: user.id,
    issuer: jwtIssuer,
    audience: jwtAudience,
    expiresIn: '7d',
  })
}

export function verifySessionToken(token: string): AuthenticatedUser | null {
  const secret = getSessionSecret()
  if (!secret) return null
  try {
    const payload = jwt.verify(token, secret, {
      algorithms: ['HS256'],
      issuer: jwtIssuer,
      audience: jwtAudience,
    }) as JwtPayload
    const role = payload.role
    if (
      typeof payload.sub !== 'string' ||
      typeof payload.name !== 'string' ||
      (role !== 'SUPER_ADMIN' && role !== 'SECTOR_CHIEF' && role !== 'USER') ||
      !(payload.sectorId === null || typeof payload.sectorId === 'string') ||
      !Array.isArray(payload.sectorIds) ||
      !payload.sectorIds.every((sector): sector is string => typeof sector === 'string')
    ) {
      return null
    }

    return {
      id: payload.sub,
      name: payload.name,
      role: role as Role,
      sectorId: payload.sectorId as string | null,
      sectorIds: payload.sectorIds,
    }
  } catch {
    return null
  }
}

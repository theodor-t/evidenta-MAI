import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { test } from 'node:test'
import { createSessionToken, verifySessionToken } from './sessionAuth.js'

test('session tokens expire after seven days and reject tampering or expired tokens', () => {
  const previousSecret = process.env.JWT_SECRET
  const previousNodeEnv = process.env.NODE_ENV
  const previousProvider = process.env.STORAGE_PROVIDER
  process.env.JWT_SECRET = randomBytes(32).toString('hex')
  process.env.NODE_ENV = 'production'
  delete process.env.STORAGE_PROVIDER
  const user = {
    id: 'USR-100',
    name: 'Test User',
    role: 'USER' as const,
    sectorId: 'sector-2',
    sectorIds: [],
  }

  try {
    const token = createSessionToken(user)
    assert.ok(token)
    assert.deepEqual(verifySessionToken(token), user)
    assert.equal(verifySessionToken(`${token}x`), null)
    const payload = jwt.decode(token)
    assert.ok(payload && typeof payload === 'object' && typeof payload.exp === 'number' && typeof payload.iat === 'number')
    assert.equal(payload.exp - payload.iat, 7 * 24 * 60 * 60)
    const expiredToken = jwt.sign({
      name: user.name,
      role: user.role,
      sectorId: user.sectorId,
      sectorIds: user.sectorIds,
    }, process.env.JWT_SECRET, {
      algorithm: 'HS256',
      subject: user.id,
      issuer: 'evidenta-mai-api',
      audience: 'evidenta-mai-app',
      expiresIn: -1,
    })
    assert.equal(verifySessionToken(expiredToken), null)
  } finally {
    if (previousSecret === undefined) delete process.env.JWT_SECRET
    else process.env.JWT_SECRET = previousSecret
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = previousNodeEnv
    if (previousProvider === undefined) delete process.env.STORAGE_PROVIDER
    else process.env.STORAGE_PROVIDER = previousProvider
  }
})

import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import type { Response } from 'express'
import { test } from 'node:test'
import { requireSessionAuth, type AuthRequest } from './middleware.js'
import { createSessionToken } from './sessionAuth.js'

function createResponse() {
  let statusCode = 200
  let responseBody: unknown
  const response = {
    setHeader: () => undefined,
    status(code: number) {
      statusCode = code
      return response
    },
    json(body: unknown) {
      responseBody = body
      return response
    },
  }
  return {
    response: response as unknown as Response,
    getStatus: () => statusCode,
    getBody: () => responseBody,
  }
}

function withJwtSecret(run: () => void) {
  const previousSecret = process.env.JWT_SECRET
  const previousEnvironment = process.env.NODE_ENV
  process.env.JWT_SECRET = randomBytes(32).toString('hex')
  process.env.NODE_ENV = 'test'
  try {
    run()
  } finally {
    if (previousSecret === undefined) delete process.env.JWT_SECRET
    else process.env.JWT_SECRET = previousSecret
    if (previousEnvironment === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = previousEnvironment
  }
}

test('mock role headers cannot authenticate an API request', () => {
  withJwtSecret(() => {
    const request = {
      secure: true,
      header: (name: string) => ({
        'x-mock-role': 'SUPER_ADMIN',
        'x-mock-user-name': 'Impersonated Admin',
      }[name.toLowerCase()]),
    } as unknown as AuthRequest
    const response = createResponse()
    let nextCalled = false

    requireSessionAuth(request, response.response, () => { nextCalled = true })

    assert.equal(response.getStatus(), 401)
    assert.equal(nextCalled, false)
  })
})

test('session authentication uses the bearer token rather than spoofed role headers', () => {
  withJwtSecret(() => {
    const user = {
      id: 'USR-100',
      name: 'Regular User',
      role: 'USER' as const,
      sectorId: 'sector-2',
      sectorIds: [],
    }
    const token = createSessionToken(user)
    assert.ok(token)
    const request = {
      secure: true,
      header: (name: string) => ({
        authorization: `Bearer ${token}`,
        'x-mock-role': 'SUPER_ADMIN',
        'x-mock-user-name': 'Impersonated Admin',
      }[name.toLowerCase()]),
    } as unknown as AuthRequest
    const response = createResponse()
    let nextCalled = false

    requireSessionAuth(request, response.response, () => { nextCalled = true })

    assert.equal(nextCalled, true)
    assert.deepEqual(request.user, user)
  })
})

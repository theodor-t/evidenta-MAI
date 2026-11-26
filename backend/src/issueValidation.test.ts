import assert from 'node:assert/strict'
import { test } from 'node:test'
import { issueCreateSchema, issueUpdateSchema } from './issueValidation.js'

test('issue reports validate the required description and optional screenshot', () => {
  const valid = { title: 'Eroare la salvare', description: 'Butonul nu răspunde.' }
  assert.equal(issueCreateSchema.safeParse(valid).success, true)
  assert.equal(issueCreateSchema.safeParse({ ...valid, screenshotData: null }).success, true)
  assert.equal(issueCreateSchema.safeParse({ ...valid, description: '  ' }).success, false)
  assert.equal(issueCreateSchema.safeParse({ ...valid, screenshotData: 'data:image/svg+xml;base64,PHN2Zz4=' }).success, false)
})

test('issue updates accept only supported statuses and at least one change', () => {
  assert.equal(issueUpdateSchema.safeParse({ status: 'IN_PROGRESS', response: 'Am început analiza.' }).success, true)
  assert.equal(issueUpdateSchema.safeParse({ status: 'PENDING' }).success, false)
  assert.equal(issueUpdateSchema.safeParse({}).success, false)
})

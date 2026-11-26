import assert from 'node:assert/strict'
import { test } from 'node:test'
import { websiteUrlSchema } from './vaultValidation.js'

test('vault URLs normalize bare domains and accept HTTP(S)', () => {
  assert.equal(websiteUrlSchema.parse('example.com'), 'https://example.com/')
  assert.equal(websiteUrlSchema.parse('http://example.com/path'), 'http://example.com/path')
  assert.equal(websiteUrlSchema.parse('https://example.com'), 'https://example.com/')
})

test('vault URLs reject non-web schemes and embedded credentials', () => {
  assert.equal(websiteUrlSchema.safeParse('javascript:alert(1)').success, false)
  assert.equal(websiteUrlSchema.safeParse('ftp://example.com').success, false)
  assert.equal(websiteUrlSchema.safeParse('https://user:pass@example.com').success, false)
})

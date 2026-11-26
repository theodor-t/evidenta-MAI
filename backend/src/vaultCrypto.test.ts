import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { test } from 'node:test'
import { decryptPassword, encryptPassword, parseVaultEncryptionKey } from './vaultCrypto.js'

test('vault passwords use authenticated encryption and reject tampering', () => {
  const keyText = randomBytes(32).toString('hex')
  const key = parseVaultEncryptionKey(keyText)
  assert.ok(key)
  assert.equal(key.byteLength, 32)

  const password = 'fictional-test-password'
  const encrypted = encryptPassword(password, key)
  assert.match(encrypted, /^v1:/)
  assert.equal(encrypted.includes(password), false)
  assert.equal(decryptPassword(encrypted, key), password)

  const parts = encrypted.split(':')
  parts[2] = `${parts[2][0] === 'a' ? 'b' : 'a'}${parts[2].slice(1)}`
  const tampered = parts.join(':')
  assert.throws(() => decryptPassword(tampered, key), /could not be decrypted/)
})

test('vault key parser accepts only 32-byte hexadecimal keys', () => {
  assert.equal(parseVaultEncryptionKey(''), null)
  assert.equal(parseVaultEncryptionKey('ab'.repeat(31)), null)
  assert.equal(parseVaultEncryptionKey('ab'.repeat(32))?.byteLength, 32)
})

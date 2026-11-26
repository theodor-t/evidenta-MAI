import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

export function parseVaultEncryptionKey(value: string | undefined): Buffer | null {
  if (!value || !/^[\da-fA-F]{64}$/.test(value.trim())) return null
  return Buffer.from(value.trim(), 'hex')
}

export function encryptPassword(password: string, key: Buffer): string {
  if (key.byteLength !== 32) throw new Error('Vault encryption key must be 32 bytes')
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(password, 'utf8'), cipher.final()])
  return `v1:${iv.toString('base64url')}:${cipher.getAuthTag().toString('base64url')}:${ciphertext.toString('base64url')}`
}

export function decryptPassword(encryptedPassword: string, key: Buffer): string {
  if (key.byteLength !== 32) throw new Error('Vault encryption key must be 32 bytes')
  const [version, encodedIv, encodedTag, encodedCiphertext, extra] = encryptedPassword.split(':')
  if (version !== 'v1' || !encodedIv || !encodedTag || encodedCiphertext === undefined || extra !== undefined) {
    throw new Error('Stored password could not be decrypted')
  }

  try {
    const iv = Buffer.from(encodedIv, 'base64url')
    const authTag = Buffer.from(encodedTag, 'base64url')
    const ciphertext = Buffer.from(encodedCiphertext, 'base64url')
    if (iv.byteLength !== 12 || authTag.byteLength !== 16) {
      throw new Error('Invalid encrypted password format')
    }
    const decipher = createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAuthTag(authTag)
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
  } catch {
    throw new Error('Stored password could not be decrypted')
  }
}

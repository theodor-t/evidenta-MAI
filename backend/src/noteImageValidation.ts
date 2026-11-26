import { z } from 'zod'

export const MAX_NOTE_IMAGE_SIZE = 5 * 1024 * 1024
const MAX_NOTE_IMAGE_DATA_LENGTH = Math.ceil(MAX_NOTE_IMAGE_SIZE / 3) * 4 + 32

export function isValidNoteImageData(value: string): boolean {
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value)
  if (!match || match[2].length % 4 !== 0) return false

  const bytes = Buffer.from(match[2], 'base64')
  if (bytes.length === 0 || bytes.length > MAX_NOTE_IMAGE_SIZE || bytes.toString('base64') !== match[2]) return false

  if (match[1] === 'png') {
    return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  }
  if (match[1] === 'jpeg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  return bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
}

export const noteImageDataSchema = z.string()
  .max(MAX_NOTE_IMAGE_DATA_LENGTH)
  .nullable()
  .optional()
  .refine((value) => value == null || isValidNoteImageData(value), {
    message: 'Imaginea trebuie să fie PNG, JPG sau WebP și să nu depășească 5 MB.',
  })

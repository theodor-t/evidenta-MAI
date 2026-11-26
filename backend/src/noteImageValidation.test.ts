import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isValidNoteImageData, MAX_NOTE_IMAGE_SIZE, noteImageDataSchema } from './noteImageValidation.js'

test('note image validation accepts supported raster image signatures', () => {
  assert.equal(isValidNoteImageData('data:image/png;base64,iVBORw0KGgo='), true)
  assert.equal(isValidNoteImageData('data:image/jpeg;base64,/9j/'), true)
  assert.equal(isValidNoteImageData('data:image/webp;base64,UklGRjAwMDBXRUJQ'), true)
})

test('note image validation rejects SVG, mismatched signatures, and oversized data', () => {
  assert.equal(isValidNoteImageData('data:image/svg+xml;base64,PHN2Zz4='), false)
  assert.equal(isValidNoteImageData('data:image/png;base64,/9j/'), false)
  const oversized = `data:image/png;base64,${Buffer.alloc(MAX_NOTE_IMAGE_SIZE + 1).toString('base64')}`
  assert.equal(isValidNoteImageData(oversized), false)
})

test('note image schema allows omitted images and rejects malformed image data', () => {
  assert.equal(noteImageDataSchema.safeParse(undefined).success, true)
  assert.equal(noteImageDataSchema.safeParse(null).success, true)
  assert.equal(noteImageDataSchema.safeParse('data:image/png;base64,/9j/').success, false)
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { recordCreateValidationError, recordInputSchema } from './recordValidation.js'

const validPhoto = 'data:image/png;base64,iVBORw0KGgo='
const processRecord = {
  number: 'PV-2026-001',
  category: 'MAI',
  documentType: 'ONLINE',
  date: '2026-11-26',
}
const rapRecord = {
  number: 'RAP-2026-001',
  materialNumber: 'R-2-2026-001',
  date: '2026-11-26',
}

test('process-verbale and RAP require an image on creation', () => {
  const parsedProcess = recordInputSchema.parse(processRecord)
  const parsedRap = recordInputSchema.parse(rapRecord)
  assert.match(recordCreateValidationError('procese', parsedProcess) || '', /Fotografia este obligatorie/)
  assert.match(recordCreateValidationError('rap', parsedRap) || '', /Fotografia este obligatorie/)
  assert.equal(recordCreateValidationError('procese', recordInputSchema.parse({ ...processRecord, imageData: validPhoto })), null)
  assert.equal(recordCreateValidationError('rap', recordInputSchema.parse({ ...rapRecord, imageData: validPhoto })), null)
})

test('record image input rejects non-image data URLs', () => {
  assert.equal(recordInputSchema.safeParse({ ...processRecord, imageData: 'data:image/svg+xml;base64,PHN2Zz4=' }).success, false)
})

test('aduceri silite payloads without process-only fields are valid', () => {
  const parsed = recordInputSchema.safeParse({
    title: 'Persoană de test',
    number: '8824',
    location: 'Chișinău',
    registrationDate: '2026-11-25',
    date: '2026-11-27',
    status: 'ACTIV',
  })

  assert.equal(parsed.success, true)
})

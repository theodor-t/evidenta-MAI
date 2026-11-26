import { z } from 'zod'
import { noteImageDataSchema } from './noteImageValidation.js'

export type RecordType = 'aduceri' | 'procese' | 'rap'

const dateOnlySchema = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`)
    return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value
  })

export const recordInputSchema = z.object({
  title: z.string().trim().max(200).optional(),
  number: z.string().trim().max(100).optional(),
  materialNumber: z.string().trim().max(100).optional(),
  category: z.enum(['MAI', 'DAC', 'DCA']).optional(),
  documentType: z.enum(['ONLINE', 'FIZIC']).optional(),
  date: dateOnlySchema.optional(),
  registrationDate: dateOnlySchema.optional(),
  location: z.string().trim().max(300).optional(),
  sector: z.string().trim().max(100).optional(),
  status: z.enum(['ACTIV', 'FINISAT']).optional(),
  imageData: noteImageDataSchema,
}).strict()

export type RecordInput = z.infer<typeof recordInputSchema>

export function recordCreateValidationError(type: RecordType, body: RecordInput): string | null {
  if (type === 'aduceri' && !body.title?.trim()) return 'Titlul este obligatoriu'
  if (type === 'aduceri' && (!body.number?.trim() || !body.location?.trim() || !body.registrationDate)) {
    return 'Numărul, data înregistrării și locul aducerii silite sunt obligatorii'
  }
  if (type === 'procese' && (!body.number?.trim() || !body.category || !body.documentType)) {
    return 'Numărul, categoria și tipul procesului verbal sunt obligatorii'
  }
  if (type === 'rap' && (!body.number?.trim() || !body.materialNumber?.trim())) {
    return 'Numărul RAP și numărul materialului R-2 sunt obligatorii'
  }
  if (type !== 'aduceri' && !body.imageData) return 'Fotografia este obligatorie pentru procese-verbale și RAP'
  return null
}

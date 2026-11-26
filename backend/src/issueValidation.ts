import { z } from 'zod'
import { noteImageDataSchema } from './noteImageValidation.js'

export const issueStatusSchema = z.enum(['NEW', 'IN_PROGRESS', 'REJECTED', 'FINISHED'])

export const issueCreateSchema = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(10_000),
  screenshotData: noteImageDataSchema,
}).strict()

export const issueUpdateSchema = z.object({
  status: issueStatusSchema.optional(),
  response: z.string().trim().max(5_000).optional(),
}).strict().refine((value) => Object.keys(value).length > 0)

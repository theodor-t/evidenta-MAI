import express, { type NextFunction } from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import bcrypt from 'bcryptjs'
import { createHash, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { errorHandler, requireSessionAuth, type AuthRequest } from './middleware.js'
import { issueCreateSchema, issueUpdateSchema } from './issueValidation.js'
import { can, canAccessSector, getPermissionMatrix, setPermissionMatrix } from './permissions.js'
import { createSessionToken } from './sessionAuth.js'
import { decryptPassword, encryptPassword, parseVaultEncryptionKey } from './vaultCrypto.js'
import { noteImageDataSchema } from './noteImageValidation.js'
import { websiteUrlSchema } from './vaultValidation.js'
import { AppPersistence, type StateCollection } from './appPersistence.js'
import { createStorageProviderFromEnvironment } from './storageProvider.js'
import type { GoogleDriveStorage } from './googleDriveRepository.js'
import { recordCreateValidationError, recordInputSchema, type RecordType } from './recordValidation.js'
import type { AuthenticatedUser } from './types.js'

dotenv.config()

const app = express()
let statePersistence: AppPersistence | null = null
let driveStorage: GoogleDriveStorage | null = null
let persistenceQueue: Promise<void> = Promise.resolve()
app.set('trust proxy', process.env.TRUST_PROXY === 'true')
app.use(cors({
  origin: (origin, callback) => {
    const allowed = ['http://localhost:5173', 'http://127.0.0.1:5173', process.env.CORS_ORIGIN].filter(Boolean)
    callback(null, !origin || allowed.includes(origin))
  },
}))
const standardJsonParser = express.json({ limit: '8mb' })
const fileUploadJsonParser = express.json({ limit: '140mb' })
app.use((req, res, next) => {
  if (req.method === 'POST' && req.path === '/api/files') {
    requireAuth(req as AuthRequest, res, () => fileUploadJsonParser(req, res, next))
    return
  }
  standardJsonParser(req, res, next)
})
app.use((req, res, next) => {
  const sendJson = res.json.bind(res)
  let persistenceStarted = false
  res.json = ((body: unknown) => {
    if (
      statePersistence &&
      !persistenceStarted &&
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) &&
      res.statusCode < 400
    ) {
      persistenceStarted = true
      const current = persistenceQueue.then(() => statePersistence!.flush())
      persistenceQueue = current.catch(() => undefined)
      current.then(() => sendJson(body)).catch((error: unknown) => {
        const detail = error instanceof Error ? error.message : String(error)
        console.error('Persistent storage write failed:', req.method, req.path, detail.slice(0, 1000))
        statePersistence!.load().then(() => {
          res.status(503)
          sendJson({ error: 'Datele nu au putut fi salvate. Încercați din nou.' })
        }).catch((reloadError: unknown) => {
          const recoveryDetail = reloadError instanceof Error ? reloadError.message : String(reloadError)
          console.error('Persistent storage recovery failed:', recoveryDetail.slice(0, 1000))
          res.status(503)
          sendJson({ error: 'Stocarea nu este disponibilă. Încercați din nou mai târziu.' })
        })
      })
      return res
    }
    return sendJson(body)
  }) as typeof res.json
  next()
})

app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'IGP API', version: '0.1.0' }))

const appSettings = { appName: 'IGP', logoUrl: '' }
const configuredSectors = ['Sector 1', 'Sector 2', 'Sector 3', 'Sector 4']

app.get('/api/app-config', (_req, res) => res.json(appSettings))

interface AuditEntry {
  id: string
  date: string
  user: string
  role: string
  action: 'Autentificare' | 'Creare' | 'Modificare' | 'Ștergere' | 'Restaurare' | 'Blocare'
  module: string
  details: string
  ip: string
}

const usesGoogleStorage = process.env.STORAGE_PROVIDER === 'google'
const auditEntries: AuditEntry[] = process.env.NODE_ENV === 'production' || usesGoogleStorage ? [] : [
  { id: 'LOG-001', date: new Date().toISOString(), user: 'Ana Rusu', role: 'SUPER_ADMIN', action: 'Autentificare', module: 'Securitate', details: 'Autentificare reușită', ip: '127.0.0.1' },
  { id: 'LOG-002', date: new Date(Date.now() - 18 * 60 * 1000).toISOString(), user: 'Victor Moraru', role: 'SECTOR_CHIEF', action: 'Creare', module: 'Aduceri silite', details: 'Înregistrare AS-002 adăugată', ip: '127.0.0.1' },
]

function addAudit(req: AuthRequest | undefined, action: AuditEntry['action'], module: string, details: string, userName?: string, roleName?: string) {
  auditEntries.unshift({
    id: `LOG-${String(auditEntries.length + 1).padStart(4, '0')}`,
    date: new Date().toISOString(),
    user: userName || req?.user?.name || 'Utilizator sistem',
    role: roleName || req?.user?.role || 'SYSTEM',
    action,
    module,
    details,
    ip: '127.0.0.1',
  })
}

app.get('/api/audit', requireAuth, (req: AuthRequest, res) => {
  if (!req.user || req.user.role !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Doar administratorul poate accesa jurnalul' })
    return
  }
  res.json(auditEntries)
})

const permissionFlagsSchema = z.object({
  create: z.boolean(),
  read: z.boolean(),
  update: z.boolean(),
  delete: z.boolean(),
  manage: z.boolean(),
})

const settingsSchema = z.object({
  appName: z.string().trim().min(1).max(80),
  logoUrl: z.string().max(2_800_000).refine(
    (value) => value === '' || /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value),
    'Logo-ul trebuie să fie o imagine PNG, JPG sau WebP validă',
  ),
  permissions: z.object({
    SECTOR_CHIEF: z.object({
      records: permissionFlagsSchema,
      files: permissionFlagsSchema,
      statistics: permissionFlagsSchema,
    }),
    USER: z.object({
      records: permissionFlagsSchema,
      files: permissionFlagsSchema,
      statistics: permissionFlagsSchema,
    }),
  }),
})

app.get('/api/settings', requireAuth, (req: AuthRequest, res) => {
  if (!req.user || req.user.role !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Doar administratorul poate modifica setările' })
    return
  }
  res.json({ ...appSettings, sectors: configuredSectors, permissions: getPermissionMatrix() })
})

app.put('/api/settings', requireAuth, (req: AuthRequest, res) => {
  if (!req.user || req.user.role !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Doar administratorul poate modifica setările' })
    return
  }
  const parsed = settingsSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Setările nu sunt valide' })
    return
  }
  appSettings.appName = parsed.data.appName
  appSettings.logoUrl = parsed.data.logoUrl
  setPermissionMatrix(parsed.data.permissions)
  addAudit(req, 'Modificare', 'Setări', 'Setările aplicației și permisiunile pe roluri au fost actualizate')
  res.json({ ...appSettings, sectors: configuredSectors, permissions: getPermissionMatrix() })
})

app.get('/api/dashboard', requireAuth, (req: AuthRequest, res) => {
  if (!req.user || !can(req.user, 'statistics', 'read')) {
    res.status(403).json({ error: 'Acces interzis' })
    return
  }
  const scopedRecords = records.filter((record) => !record.deleted && scopeRecord(req, record))
  const scopedFiles = can(req.user, 'files', 'read')
    ? managedFiles.filter((file) => !file.deleted && canAccessFile(req, file))
    : []
  res.json({
    totals: {
      records: scopedRecords.length,
      aduceriSilite: scopedRecords.filter((record) => record.type === 'aduceri').length,
      proceseVerbale: scopedRecords.filter((record) => record.type === 'procese').length,
      rap: scopedRecords.filter((record) => record.type === 'rap').length,
      files: scopedFiles.length,
    },
    sectorScope: req.user.role === 'SUPER_ADMIN' ? ['sector-1', 'sector-2', 'sector-3', 'sector-4'] : req.user.sectorIds,
  })
})

app.get('/api/sectors/:sectorId/records', requireAuth, (req: AuthRequest, res) => {
  const sectorId = Array.isArray(req.params.sectorId) ? req.params.sectorId[0] : req.params.sectorId
  if (!req.user || !canAccessSector(req.user, sectorId)) {
    res.status(403).json({ error: 'Nu aveți acces la acest sector' })
    return
  }
  res.json({ sectorId, items: [] })
})

interface ModuleRecord {
  id: string
  type: RecordType
  title: string
  number?: string
  materialNumber?: string
  category?: 'MAI' | 'DAC' | 'DCA'
  documentType?: 'ONLINE' | 'FIZIC'
  date: string
  registrationDate?: string
  location?: string
  imageData?: string | null
  sector: string
  owner: string
  status: 'ACTIV' | 'FINISAT' | 'EXPIRAT'
  deleted?: boolean
  deletedAt?: string
  deletedBy?: string
}

const records: ModuleRecord[] = process.env.NODE_ENV === 'production' || usesGoogleStorage ? [] : [
  { id: 'AS-001', type: 'aduceri', title: 'Popescu Vasile', number: '8824', location: 'Municipiul Chișinău', registrationDate: '2026-08-21', date: '2026-11-24', sector: 'Sector 2', owner: 'Ilie Munteanu', status: 'ACTIV' },
  { id: 'AS-002', type: 'aduceri', title: 'Constantin Marin', number: '8825', location: 'Bălți', registrationDate: '2026-08-21', date: '2026-11-22', sector: 'Sector 1', owner: 'Victor Moraru', status: 'ACTIV' },
  { id: 'PV-001', type: 'procese', title: 'Proces verbal', number: 'DCA-2026-0145', category: 'DCA', documentType: 'ONLINE', date: '2026-11-25', sector: 'Sector 3', owner: 'Ana Rusu', status: 'ACTIV' },
  { id: 'PV-002', type: 'procese', title: 'Proces verbal', number: 'MAI-2026-0088', category: 'MAI', documentType: 'FIZIC', date: '2026-11-21', sector: 'Sector 2', owner: 'Ilie Munteanu', status: 'ACTIV' },
  { id: 'RAP-001', type: 'rap', title: 'Raport operativ', number: 'RAP-2026-0031', materialNumber: 'R-2-2026-0045', date: '2026-11-26', sector: 'Sector 1', owner: 'Victor Moraru', status: 'ACTIV' },
]

const recordIdCounters: Record<RecordType, number> = {
  aduceri: records.filter((record) => record.type === 'aduceri').reduce((max, record) => Math.max(max, Number(record.id.replace('AS-', '')) || 0), 0),
  procese: records.filter((record) => record.type === 'procese').reduce((max, record) => Math.max(max, Number(record.id.replace('PV-', '')) || 0), 0),
  rap: records.filter((record) => record.type === 'rap').reduce((max, record) => Math.max(max, Number(record.id.replace('RAP-', '')) || 0), 0),
}

function isRecordType(value: string): value is RecordType {
  return value === 'aduceri' || value === 'procese' || value === 'rap'
}

function scopeRecord(req: AuthRequest, record: ModuleRecord): boolean {
  if (!req.user) return false
  if (req.user.role === 'SUPER_ADMIN') return true
  if (req.user.role === 'SECTOR_CHIEF') return req.user.sectorIds.includes(record.sector.toLowerCase().replace(' ', '-'))
  return record.owner === req.user.name
}

function effectiveStatus(record: ModuleRecord): ModuleRecord['status'] {
  if (record.type !== 'aduceri' || record.status === 'FINISAT') return record.status
  const today = new Date()
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  return record.date < todayKey ? 'EXPIRAT' : 'ACTIV'
}

function withEffectiveStatus(record: ModuleRecord): ModuleRecord {
  return { ...record, status: effectiveStatus(record) }
}

function assignedSector(req: AuthRequest, requestedSector?: string): string {
  if (!req.user) return 'Sector 1'
  if (req.user.role === 'SUPER_ADMIN') return requestedSector?.trim() || 'Sector 1'
  if (req.user.role === 'SECTOR_CHIEF') {
    const firstSector = req.user.sectorIds[0] || req.user.sectorId
    return firstSector?.replace('sector-', 'Sector ') || 'Sector 1'
  }
  return req.user.sectorId?.replace('sector-', 'Sector ') || 'Sector 1'
}

function recordInputError(error: z.ZodError): string {
  const field = String(error.issues[0]?.path[0] || '')
  const labels: Record<string, string> = {
    title: 'persoană / obiect',
    number: 'număr',
    materialNumber: 'număr material R-2',
    category: 'categorie',
    documentType: 'tip document',
    date: 'data',
    registrationDate: 'data înregistrării',
    location: 'loc',
    sector: 'sector',
    status: 'tip',
    imageData: 'fotografie',
  }
  return labels[field]
    ? `Câmpul „${labels[field]}” nu este valid.`
    : 'Datele înregistrării nu sunt valide.'
}

async function refreshRecordIdCounters(): Promise<void> {
  const persistence = statePersistence
  if (!persistence) return
  await persistenceQueue
  await persistence.refreshCollection('counters', { id: 'counters' })
}

app.get('/api/records/:type', requireAuth, (req: AuthRequest, res) => {
  const type = Array.isArray(req.params.type) ? req.params.type[0] : req.params.type
  if (!isRecordType(type)) {
    res.status(400).json({ error: 'Tip de înregistrare nevalid' })
    return
  }
  if (!req.user || !can(req.user, 'records', 'read')) {
    res.status(403).json({ error: 'Nu aveți permisiunea de vizualizare a înregistrărilor' })
    return
  }
  res.json(records
    .filter((record) => record.type === type && !record.deleted && scopeRecord(req, record))
    .map(withEffectiveStatus))
})

app.post('/api/records/:type', requireAuth, async (req: AuthRequest, res) => {
  const type = Array.isArray(req.params.type) ? req.params.type[0] : req.params.type
  if (!isRecordType(type)) {
    res.status(400).json({ error: 'Tip de înregistrare nevalid' })
    return
  }
  if (!req.user || !can(req.user, 'records', 'create')) {
    res.status(403).json({ error: 'Nu aveți permisiunea de creare' })
    return
  }
  const parsed = recordInputSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: recordInputError(parsed.error) })
    return
  }
  const body = parsed.data
  if (!body.date) {
    res.status(400).json({ error: 'Data este obligatorie' })
    return
  }
  const validationError = recordCreateValidationError(type, body)
  if (validationError) {
    res.status(400).json({ error: validationError })
    return
  }
  await refreshRecordIdCounters()
  const prefix = type === 'aduceri' ? 'AS' : type === 'procese' ? 'PV' : 'RAP'
  const nextNumber = ++recordIdCounters[type]
  const record: ModuleRecord = {
    id: `${prefix}-${String(nextNumber).padStart(3, '0')}`,
    type,
    title: type === 'procese' ? 'Proces verbal' : type === 'rap' ? 'Raport operativ' : body.title!.trim(),
    number: body.number?.trim(),
    materialNumber: type === 'rap' ? body.materialNumber?.trim() : undefined,
    category: body.category,
    documentType: body.documentType,
    date: body.date,
    registrationDate: type === 'aduceri' ? body.registrationDate : undefined,
    location: type === 'aduceri' ? body.location?.trim() : undefined,
    imageData: type === 'aduceri' ? undefined : body.imageData,
    sector: assignedSector(req, body.sector),
    owner: req.user.name,
    status: type === 'aduceri' && body.status === 'FINISAT' ? 'FINISAT' : 'ACTIV',
  }
  records.unshift(record)
  addAudit(req, 'Creare', type === 'aduceri' ? 'Aduceri silite' : type === 'procese' ? 'Procese verbale' : 'RAP', `Înregistrare ${record.id} adăugată`)
  res.status(201).json(record)
})

app.put('/api/records/:type/:id', requireAuth, (req: AuthRequest, res) => {
  const type = Array.isArray(req.params.type) ? req.params.type[0] : req.params.type
  if (!isRecordType(type)) {
    res.status(400).json({ error: 'Tip de înregistrare nevalid' })
    return
  }
  const record = records.find((item) => item.id === req.params.id && item.type === type)
  if (!record) {
    res.status(404).json({ error: 'Înregistrarea nu a fost găsită' })
    return
  }
  if (!req.user || !scopeRecord(req, record) || !can(req.user, 'records', 'update')) {
    res.status(403).json({ error: 'Nu aveți permisiunea de modificare' })
    return
  }
  const parsed = recordInputSchema.partial().safeParse(req.body)
  if (!parsed.success || Object.keys(parsed.data || {}).length === 0) {
    res.status(400).json({ error: parsed.success ? 'Datele înregistrării nu sunt valide' : recordInputError(parsed.error) })
    return
  }
  const body = parsed.data
  if (record.type !== 'aduceri' && (body.imageData === null || (!record.imageData && !body.imageData))) {
    res.status(400).json({ error: 'Fotografia este obligatorie pentru procese-verbale și RAP' })
    return
  }
  if (body.title !== undefined) record.title = body.title.trim()
  if (body.number !== undefined) record.number = body.number
  if (body.materialNumber !== undefined) record.materialNumber = body.materialNumber.trim()
  if (body.category !== undefined) record.category = body.category
  if (body.documentType !== undefined) record.documentType = body.documentType
  if (body.date !== undefined) record.date = body.date
  if (body.registrationDate !== undefined) record.registrationDate = body.registrationDate
  if (body.location !== undefined) record.location = body.location.trim()
  if (body.imageData !== undefined) record.imageData = body.imageData
  if (req.user?.role === 'SUPER_ADMIN' && body.sector !== undefined) {
    record.sector = assignedSector(req, body.sector)
  }
  if (record.type === 'aduceri' && body.status === 'FINISAT') record.status = 'FINISAT'
  if (record.type === 'aduceri' && body.status === 'ACTIV') record.status = 'ACTIV'
  addAudit(req, 'Modificare', record.type === 'aduceri' ? 'Aduceri silite' : record.type === 'procese' ? 'Procese verbale' : 'RAP', `Înregistrare ${record.id} modificată`)
  res.json(withEffectiveStatus(record))
})

app.delete('/api/records/:type/:id', requireAuth, (req: AuthRequest, res) => {
  const type = Array.isArray(req.params.type) ? req.params.type[0] : req.params.type
  if (!isRecordType(type)) {
    res.status(400).json({ error: 'Tip de înregistrare nevalid' })
    return
  }
  const record = records.find((item) => item.id === req.params.id && item.type === type && !item.deleted)
  if (!record) {
    res.status(404).json({ error: 'Înregistrarea nu a fost găsită' })
    return
  }
  if (!req.user || !scopeRecord(req, record) || !can(req.user, 'records', 'delete')) {
    res.status(403).json({ error: 'Nu aveți permisiunea de ștergere' })
    return
  }
  record.deleted = true
  record.deletedAt = new Date().toISOString()
  record.deletedBy = req.user.name
  addAudit(req, 'Ștergere', record.type === 'aduceri' ? 'Aduceri silite' : record.type === 'procese' ? 'Procese verbale' : 'RAP', `Înregistrare ${record.id} mutată în coșul de gunoi`)
  res.json(record)
})

interface ManagedUser {
  id: string
  name: string
  login: string
  role: 'SUPER_ADMIN' | 'SECTOR_CHIEF' | 'USER'
  sector: string
  status: 'Activ' | 'Blocat'
  passwordHash: string
  phone?: string
  position?: string
  rank?: string
}

interface ManagedUserInput extends Partial<ManagedUser> {
  password?: string
}

const bootstrapAdminLogin = process.env.BOOTSTRAP_ADMIN_LOGIN?.trim()
const bootstrapAdminPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD
if ((process.env.NODE_ENV === 'production' || usesGoogleStorage) && (!bootstrapAdminLogin || !bootstrapAdminPassword)) {
  throw new Error('Production requires a non-empty BOOTSTRAP_ADMIN_LOGIN and BOOTSTRAP_ADMIN_PASSWORD')
}

const managedUsers: ManagedUser[] = process.env.NODE_ENV === 'production' || usesGoogleStorage
  ? [{
      id: 'USR-001',
      name: process.env.BOOTSTRAP_ADMIN_NAME?.trim() || 'Administrator',
      login: bootstrapAdminLogin!,
      role: 'SUPER_ADMIN',
      sector: 'Toate sectoarele',
      status: 'Activ',
      passwordHash: bcrypt.hashSync(bootstrapAdminPassword!, 10),
    }]
  : [
      { id: 'USR-001', name: 'Ana Rusu', login: 'ana.rusu', role: 'SUPER_ADMIN', sector: 'Toate sectoarele', status: 'Activ', passwordHash: bcrypt.hashSync('Admin2026!', 10) },
      { id: 'USR-002', name: 'Victor Moraru', login: 'victor.moraru', role: 'SECTOR_CHIEF', sector: 'Sector 1 • Sector 3', status: 'Activ', passwordHash: bcrypt.hashSync('Sef2026!', 10) },
      { id: 'USR-003', name: 'Ilie Munteanu', login: 'ilie.munteanu', role: 'USER', sector: 'Sector 2', status: 'Activ', passwordHash: bcrypt.hashSync('User2026!', 10) },
    ]
let nextManagedUserId = managedUsers.length + 1
const profileImages = new Map<string, string>()
const presenceLastSeen = new Map<string, string>()

interface IssueReport {
  id: string
  ownerId: string
  ownerName: string
  title: string
  description: string
  screenshotData: string | null
  status: 'NEW' | 'IN_PROGRESS' | 'REJECTED' | 'FINISHED'
  response: string
  createdAt: string
  updatedAt: string
}

const issueReports: IssueReport[] = []

function publicUser(user: ManagedUser) {
  const { passwordHash: _passwordHash, ...publicData } = user
  return publicData
}

function sessionUserFor(managedUser: ManagedUser): AuthenticatedUser {
  const sectorIds = managedUser.sector
    .split(/[•,]/)
    .map((sector) => {
      const match = /^Sector\s+(\d+)$/i.exec(sector.trim())
      return match ? `sector-${match[1]}` : ''
    })
    .filter(Boolean)
  return {
    id: managedUser.id,
    name: managedUser.name,
    role: managedUser.role,
    sectorId: managedUser.role === 'SUPER_ADMIN' ? null : sectorIds[0] || null,
    sectorIds: managedUser.role === 'SECTOR_CHIEF' ? sectorIds : [],
  }
}

function defaultPositionForRole(role: ManagedUser['role']): string {
  if (role === 'SUPER_ADMIN') return 'Administrator aplicație'
  if (role === 'SECTOR_CHIEF') return 'Șef de sector'
  return 'Utilizator'
}

function currentSessionUser(req: AuthRequest, res: express.Response): AuthenticatedUser | null {
  const managedUser = managedUsers.find((item) => item.id === req.user?.id && item.status === 'Activ')
  if (!managedUser) {
    res.status(401).json({ error: 'Contul nu mai este activ' })
    return null
  }
  return sessionUserFor(managedUser)
}

function requireAuth(req: AuthRequest, res: express.Response, next: NextFunction) {
  requireSessionAuth(req, res, () => {
    const user = currentSessionUser(req, res)
    if (!user) return
    req.user = user
    next()
  })
}

app.get('/api/users', requireAuth, (req: AuthRequest, res) => {
  if (!req.user || req.user.role !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Doar administratorul poate gestiona utilizatorii' })
    return
  }
  res.json(managedUsers.map(publicUser))
})

app.post('/api/users', requireAuth, (req: AuthRequest, res) => {
  if (!req.user || req.user.role !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Doar administratorul poate gestiona utilizatorii' })
    return
  }
  const body = req.body as ManagedUserInput
  if (!body.name?.trim() || !body.login?.trim()) {
    res.status(400).json({ error: 'Numele și utilizatorul sunt obligatorii' })
    return
  }
  if (!body.password?.trim() || body.password.trim().length < 8) {
    res.status(400).json({ error: 'Parola trebuie să aibă cel puțin 8 caractere' })
    return
  }
  if (managedUsers.some((item) => item.login.toLowerCase() === body.login!.trim().toLowerCase())) {
    res.status(409).json({ error: 'Există deja un utilizator cu acest login' })
    return
  }
  const user: ManagedUser = {
    id: `USR-${String(nextManagedUserId++).padStart(3, '0')}`,
    name: body.name.trim(),
    login: body.login.trim(),
    role: body.role || 'USER',
    sector: body.role === 'SUPER_ADMIN' ? 'Toate sectoarele' : body.sector?.trim() || 'Sector 1',
    status: body.status || 'Activ',
    passwordHash: bcrypt.hashSync(body.password.trim(), 10),
    phone: '',
    position: defaultPositionForRole(body.role || 'USER'),
    rank: '',
  }
  managedUsers.unshift(user)
  addAudit(req, 'Creare', 'Administrare utilizatori', `Utilizatorul ${user.name} a fost creat`)
  res.status(201).json(publicUser(user))
})

app.put('/api/users/:id', requireAuth, (req: AuthRequest, res) => {
  if (!req.user || req.user.role !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Doar administratorul poate gestiona utilizatorii' })
    return
  }
  const user = managedUsers.find((item) => item.id === req.params.id)
  if (!user) {
    res.status(404).json({ error: 'Utilizatorul nu a fost găsit' })
    return
  }
  const body = req.body as ManagedUserInput
  if (body.name !== undefined) user.name = body.name.trim()
  if (body.login !== undefined) {
    if (managedUsers.some((item) => item.id !== user.id && item.login.toLowerCase() === body.login!.trim().toLowerCase())) {
      res.status(409).json({ error: 'Există deja un utilizator cu acest login' })
      return
    }
    user.login = body.login.trim()
  }
  if (body.role !== undefined) user.role = body.role
  if (body.sector !== undefined) user.sector = body.role === 'SUPER_ADMIN' ? 'Toate sectoarele' : body.sector
  if (body.status !== undefined) user.status = body.status
  if (body.password?.trim()) {
    if (body.password.trim().length < 8) {
      res.status(400).json({ error: 'Parola trebuie să aibă cel puțin 8 caractere' })
      return
    }
    user.passwordHash = bcrypt.hashSync(body.password.trim(), 10)
  }
  if (user.role === 'SUPER_ADMIN') user.sector = 'Toate sectoarele'
  addAudit(req, body.status === 'Blocat' ? 'Blocare' : 'Modificare', 'Administrare utilizatori', `Utilizatorul ${user.name} a fost modificat`)
  res.json(publicUser(user))
})

app.post('/api/auth/login', (req, res) => {
  const body = req.body as { login?: string; password?: string }
  const login = body.login?.trim().toLowerCase()
  const managedUser = managedUsers.find((item) => item.login.toLowerCase() === login)
  if (!managedUser) {
    res.status(401).json({ error: 'Utilizator sau parolă incorectă' })
    return
  }
  if (managedUser.status === 'Blocat') {
    res.status(403).json({ error: 'Contul utilizatorului este blocat' })
    return
  }
  if (!bcrypt.compareSync(body.password || '', managedUser.passwordHash)) {
    res.status(401).json({ error: 'Utilizator sau parolă incorectă' })
    return
  }
  const accessToken = createSessionToken(sessionUserFor(managedUser))
  if (!accessToken) {
    res.status(503).json({ error: 'Autentificarea securizată nu este configurată pe server' })
    return
  }
  addAudit(undefined, 'Autentificare', 'Securitate', 'Autentificare reușită', managedUser.name, managedUser.role)
  res.json({
    ...publicUser(managedUser),
    position: managedUser.position || defaultPositionForRole(managedUser.role),
    phone: managedUser.phone || '',
    rank: managedUser.rank || '',
    accessToken,
  })
})

app.get('/api/profile/avatar', requireSessionAuth, (req: AuthRequest, res) => {
  const user = currentSessionUser(req, res)
  if (!user) return
  res.json({ imageData: profileImages.get(user.id) || null })
})

app.put('/api/profile', requireAuth, (req: AuthRequest, res) => {
  if (!req.user) {
    res.status(401).json({ error: 'Sesiunea nu este validă' })
    return
  }
  const user = managedUsers.find((item) => item.id === req.user?.id)
  if (!user) {
    res.status(404).json({ error: 'Profilul utilizatorului nu a fost găsit' })
    return
  }
  const profileSchema = z.object({
    name: z.string().trim().min(1).max(120),
    login: z.string().trim().min(1).max(80),
    phone: z.string().trim().max(40),
    position: z.string().trim().min(1).max(120),
    rank: z.string().trim().max(80),
  }).strict()
  const parsed = profileSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Completați corect numele, utilizatorul și funcția.' })
    return
  }
  if (managedUsers.some((item) => item.id !== user.id && item.login.toLowerCase() === parsed.data.login.toLowerCase())) {
    res.status(409).json({ error: 'Există deja un utilizator cu acest login' })
    return
  }
  Object.assign(user, parsed.data)
  addAudit(req, 'Modificare', 'Profil personal', `Utilizatorul ${user.name} și-a actualizat profilul`)
  res.json(publicUser(user))
})

app.put('/api/profile/avatar', requireSessionAuth, (req: AuthRequest, res) => {
  const user = currentSessionUser(req, res)
  if (!user) return
  const parsed = z.object({ imageData: z.string().nullable() }).strict().safeParse(req.body)
  if (!parsed.success || (parsed.data.imageData !== null && !noteImageDataSchema.safeParse(parsed.data.imageData).success)) {
    res.status(400).json({ error: 'Imaginea de profil trebuie să fie PNG, JPG sau WebP și să nu depășească 5 MB.' })
    return
  }
  if (parsed.data.imageData === null) profileImages.delete(user.id)
  else profileImages.set(user.id, parsed.data.imageData)
  res.json({ imageData: parsed.data.imageData })
})

app.post('/api/presence/heartbeat', requireSessionAuth, (req: AuthRequest, res) => {
  const user = currentSessionUser(req, res)
  if (!user) return
  presenceLastSeen.set(user.id, new Date().toISOString())
  const now = Date.now()
  res.json(managedUsers
    .filter((managedUser) => managedUser.status === 'Activ' && presenceLastSeen.has(managedUser.id))
    .map((managedUser) => {
      const lastSeen = presenceLastSeen.get(managedUser.id)!
      const age = now - Date.parse(lastSeen)
      return {
        id: managedUser.id,
        name: managedUser.name,
        role: managedUser.role,
        lastSeen,
        online: age <= 90_000,
      }
    })
    .sort((a, b) => b.lastSeen.localeCompare(a.lastSeen))
    .slice(0, 20))
})

app.delete('/api/users/:id', requireAuth, (req: AuthRequest, res) => {
  if (!req.user || req.user.role !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Doar administratorul poate gestiona utilizatorii' })
    return
  }
  const index = managedUsers.findIndex((item) => item.id === req.params.id)
  if (index < 0) {
    res.status(404).json({ error: 'Utilizatorul nu a fost găsit' })
    return
  }
  const [deleted] = managedUsers.splice(index, 1)
  profileImages.delete(deleted.id)
  presenceLastSeen.delete(deleted.id)
  addAudit(req, 'Ștergere', 'Administrare utilizatori', `Utilizatorul ${deleted.name} a fost șters`)
  res.json(deleted)
})

interface PersonalNote {
  id: string
  ownerId: string
  title: string
  content: string
  imageData: string | null
  pinned: boolean
  createdAt: string
  updatedAt: string
}

const personalNotes: PersonalNote[] = []
const noteInputSchema = z.object({
  title: z.string().trim().min(1).max(120),
  content: z.string().min(1).max(20_000).refine((value) => value.trim().length > 0),
  imageData: noteImageDataSchema,
  pinned: z.boolean().optional(),
}).strict()
const noteUpdateSchema = noteInputSchema.partial().refine((value) => Object.keys(value).length > 0)

function personalNoteView(note: PersonalNote) {
  const { ownerId: _ownerId, ...safeNote } = note
  return safeNote
}

app.get('/api/notes', requireSessionAuth, (req: AuthRequest, res) => {
  const user = currentSessionUser(req, res)
  if (!user) return
  res.json(personalNotes
    .filter((note) => note.ownerId === user.id)
    .map(personalNoteView))
})

app.post('/api/notes', requireSessionAuth, (req: AuthRequest, res) => {
  const user = currentSessionUser(req, res)
  if (!user) return
  const parsed = noteInputSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Notița nu este validă' })
    return
  }
  const now = new Date().toISOString()
  const note: PersonalNote = {
    id: randomUUID(),
    ownerId: user.id,
    title: parsed.data.title,
    content: parsed.data.content,
    imageData: parsed.data.imageData ?? null,
    pinned: parsed.data.pinned || false,
    createdAt: now,
    updatedAt: now,
  }
  personalNotes.unshift(note)
  res.status(201).json(personalNoteView(note))
})

app.put('/api/notes/:id', requireSessionAuth, (req: AuthRequest, res) => {
  const user = currentSessionUser(req, res)
  if (!user) return
  const note = personalNotes.find((item) => item.id === req.params.id && item.ownerId === user.id)
  if (!note) {
    res.status(404).json({ error: 'Notița nu a fost găsită' })
    return
  }
  const parsed = noteUpdateSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Modificările nu sunt valide' })
    return
  }
  Object.assign(note, parsed.data, { updatedAt: new Date().toISOString() })
  res.json(personalNoteView(note))
})

app.delete('/api/notes/:id', requireSessionAuth, (req: AuthRequest, res) => {
  const user = currentSessionUser(req, res)
  if (!user) return
  const index = personalNotes.findIndex((item) => item.id === req.params.id && item.ownerId === user.id)
  if (index < 0) {
    res.status(404).json({ error: 'Notița nu a fost găsită' })
    return
  }
  personalNotes.splice(index, 1)
  res.json({ id: req.params.id })
})

app.get('/api/issues', requireSessionAuth, (req: AuthRequest, res) => {
  const user = currentSessionUser(req, res)
  if (!user) return
  const visibleReports = user.role === 'SUPER_ADMIN'
    ? issueReports
    : issueReports.filter((report) => report.ownerId === user.id)
  res.json(visibleReports.map(({ ownerId: _ownerId, ...report }) => report))
})

app.post('/api/issues', requireSessionAuth, (req: AuthRequest, res) => {
  const user = currentSessionUser(req, res)
  if (!user) return
  const parsed = issueCreateSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Raportul nu este valid' })
    return
  }
  const now = new Date().toISOString()
  const report: IssueReport = {
    id: randomUUID(),
    ownerId: user.id,
    ownerName: user.name,
    title: parsed.data.title,
    description: parsed.data.description,
    screenshotData: parsed.data.screenshotData ?? null,
    status: 'NEW',
    response: '',
    createdAt: now,
    updatedAt: now,
  }
  issueReports.unshift(report)
  const { ownerId: _ownerId, ...safeReport } = report
  res.status(201).json(safeReport)
})

app.put('/api/issues/:id', requireSessionAuth, (req: AuthRequest, res) => {
  const user = currentSessionUser(req, res)
  if (!user) return
  if (user.role !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Doar SUPER_ADMIN poate actualiza rapoartele' })
    return
  }
  const report = issueReports.find((item) => item.id === req.params.id)
  if (!report) {
    res.status(404).json({ error: 'Raportul nu a fost găsit' })
    return
  }
  const parsed = issueUpdateSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Modificările nu sunt valide' })
    return
  }
  if (parsed.data.status !== undefined) report.status = parsed.data.status
  if (parsed.data.response !== undefined) report.response = parsed.data.response
  report.updatedAt = new Date().toISOString()
  const { ownerId: _ownerId, ...safeReport } = report
  res.json(safeReport)
})

interface VaultEntry {
  id: string
  ownerId: string
  serviceName: string
  websiteUrl: string
  username: string
  encryptedPassword: string
  description: string
  createdAt: string
  updatedAt: string
}

const vaultEntries: VaultEntry[] = []
const vaultCreateSchema = z.object({
  serviceName: z.string().trim().min(1).max(120),
  websiteUrl: websiteUrlSchema,
  username: z.string().trim().min(1).max(200),
  password: z.string().min(1).max(2048),
  description: z.string().max(2000).optional(),
}).strict()
const vaultUpdateSchema = z.object({
  serviceName: z.string().trim().min(1).max(120).optional(),
  websiteUrl: websiteUrlSchema.optional(),
  username: z.string().trim().min(1).max(200).optional(),
  password: z.string().min(1).max(2048).optional(),
  description: z.string().max(2000).optional(),
}).strict().refine((value) => Object.keys(value).length > 0)

function vaultEntryView(entry: VaultEntry) {
  const { encryptedPassword: _encryptedPassword, ownerId: _ownerId, ...safeEntry } = entry
  return safeEntry
}

function vaultKeyOrRespond(res: express.Response): Buffer | null {
  const key = parseVaultEncryptionKey(process.env.VAULT_ENCRYPTION_KEY)
  if (!key) {
    res.status(503).json({ error: 'Managerul de parole este blocat până la configurarea cheii de criptare pe server' })
    return null
  }
  return key
}

app.get('/api/vault', requireSessionAuth, (req: AuthRequest, res) => {
  const user = currentSessionUser(req, res)
  if (!user || !vaultKeyOrRespond(res)) return
  res.json(vaultEntries
    .filter((entry) => entry.ownerId === user.id)
    .map(vaultEntryView))
})

app.post('/api/vault', requireSessionAuth, (req: AuthRequest, res) => {
  const user = currentSessionUser(req, res)
  if (!user) return
  const key = vaultKeyOrRespond(res)
  if (!key) return
  const parsed = vaultCreateSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Datele credentialului nu sunt valide' })
    return
  }
  const now = new Date().toISOString()
  const entry: VaultEntry = {
    id: randomUUID(),
    ownerId: user.id,
    serviceName: parsed.data.serviceName,
    websiteUrl: parsed.data.websiteUrl,
    username: parsed.data.username,
    encryptedPassword: encryptPassword(parsed.data.password, key),
    description: parsed.data.description || '',
    createdAt: now,
    updatedAt: now,
  }
  vaultEntries.unshift(entry)
  res.status(201).json(vaultEntryView(entry))
})

app.put('/api/vault/:id', requireSessionAuth, (req: AuthRequest, res) => {
  const user = currentSessionUser(req, res)
  if (!user) return
  const key = vaultKeyOrRespond(res)
  if (!key) return
  const entry = vaultEntries.find((item) => item.id === req.params.id && item.ownerId === user.id)
  if (!entry) {
    res.status(404).json({ error: 'Credentialul nu a fost găsit' })
    return
  }
  const parsed = vaultUpdateSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Modificările nu sunt valide' })
    return
  }
  const { password, ...metadata } = parsed.data
  Object.assign(entry, metadata)
  if (password !== undefined) entry.encryptedPassword = encryptPassword(password, key)
  entry.updatedAt = new Date().toISOString()
  res.json(vaultEntryView(entry))
})

app.post('/api/vault/:id/reveal', requireSessionAuth, (req: AuthRequest, res) => {
  const user = currentSessionUser(req, res)
  if (!user) return
  const key = vaultKeyOrRespond(res)
  if (!key) return
  const entry = vaultEntries.find((item) => item.id === req.params.id && item.ownerId === user.id)
  if (!entry) {
    res.status(404).json({ error: 'Credentialul nu a fost găsit' })
    return
  }
  try {
    res.json({ password: decryptPassword(entry.encryptedPassword, key) })
  } catch {
    res.status(500).json({ error: 'Parola salvată nu poate fi decriptată' })
  }
})

app.delete('/api/vault/:id', requireSessionAuth, (req: AuthRequest, res) => {
  const user = currentSessionUser(req, res)
  if (!user) return
  const index = vaultEntries.findIndex((item) => item.id === req.params.id && item.ownerId === user.id)
  if (index < 0) {
    res.status(404).json({ error: 'Credentialul nu a fost găsit' })
    return
  }
  vaultEntries.splice(index, 1)
  res.json({ id: req.params.id })
})

type NotificationTarget = 'all' | 'sector' | 'users'

interface ManagedNotification {
  id: string
  title: string
  message: string
  target: NotificationTarget
  sector?: string
  users: string[]
  createdAt: string
  createdBy: string
  readBy: string[]
}

const notifications: ManagedNotification[] = []
let nextNotificationId = 1
const notificationInputSchema = z.object({
  title: z.string().trim().min(1).max(120),
  message: z.string().trim().min(1).max(3000),
  target: z.enum(['all', 'sector', 'users']),
  sector: z.string().trim().optional(),
  users: z.array(z.string().trim()).max(100).optional(),
})

function canViewNotification(user: NonNullable<AuthRequest['user']>, notification: ManagedNotification): boolean {
  if (user.role === 'SUPER_ADMIN' || notification.target === 'all') return true
  if (notification.target === 'users') return notification.users.includes(user.name)
  const userSectors = user.role === 'SECTOR_CHIEF'
    ? user.sectorIds.map((sector) => sector.replace('sector-', 'Sector '))
    : [user.sectorId?.replace('sector-', 'Sector ') || '']
  return Boolean(notification.sector && userSectors.includes(notification.sector))
}

function notificationView(user: NonNullable<AuthRequest['user']>, notification: ManagedNotification) {
  const { readBy, users: _users, ...publicNotification } = notification
  return {
    ...publicNotification,
    targetLabel: notification.target === 'all'
      ? 'Toți utilizatorii'
      : notification.target === 'sector'
        ? notification.sector || 'Sector'
        : 'Utilizatori selectați',
    isRead: readBy.includes(user.name),
  }
}

app.get('/api/notifications', requireAuth, (req: AuthRequest, res) => {
  const user = req.user
  if (!user) {
    res.status(401).json({ error: 'Neautorizat' })
    return
  }
  res.json(notifications
    .filter((notification) => canViewNotification(user, notification))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((notification) => notificationView(user, notification)))
})

app.post('/api/notifications', requireAuth, (req: AuthRequest, res) => {
  if (!req.user || req.user.role !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Doar administratorul poate publica anunțuri' })
    return
  }
  const parsed = notificationInputSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Anunțul nu este valid' })
    return
  }
  const input = parsed.data
  if (input.target === 'sector' && !configuredSectors.includes(input.sector || '')) {
    res.status(400).json({ error: 'Selectați un sector valid' })
    return
  }
  const selectedUsers = Array.from(new Set(input.users || []))
  if (input.target === 'users' && (
    selectedUsers.length === 0 ||
    selectedUsers.some((name) => !managedUsers.some((managedUser) => managedUser.name === name && managedUser.status === 'Activ'))
  )) {
    res.status(400).json({ error: 'Selectați cel puțin un utilizator activ' })
    return
  }
  const notification: ManagedNotification = {
    id: `NOT-${String(nextNotificationId++).padStart(4, '0')}`,
    title: input.title,
    message: input.message,
    target: input.target,
    sector: input.target === 'sector' ? input.sector : undefined,
    users: input.target === 'users' ? selectedUsers : [],
    createdAt: new Date().toISOString(),
    createdBy: req.user.name,
    readBy: [],
  }
  notifications.unshift(notification)
  addAudit(req, 'Creare', 'Notificări', `Anunțul „${notification.title}” a fost publicat`)
  res.status(201).json(notificationView(req.user, notification))
})

app.put('/api/notifications/:id/read', requireAuth, (req: AuthRequest, res) => {
  const user = req.user
  if (!user) {
    res.status(401).json({ error: 'Neautorizat' })
    return
  }
  const notification = notifications.find((item) => item.id === req.params.id)
  if (!notification || !canViewNotification(user, notification)) {
    res.status(404).json({ error: 'Notificarea nu a fost găsită' })
    return
  }
  if (!notification.readBy.includes(user.name)) notification.readBy.push(user.name)
  res.json({ id: notification.id, isRead: true })
})

app.delete('/api/notifications/:id', requireAuth, (req: AuthRequest, res) => {
  if (!req.user || req.user.role !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Doar administratorul poate șterge anunțuri' })
    return
  }
  const index = notifications.findIndex((item) => item.id === req.params.id)
  if (index < 0) {
    res.status(404).json({ error: 'Anunțul nu a fost găsit' })
    return
  }
  const [deleted] = notifications.splice(index, 1)
  addAudit(req, 'Ștergere', 'Notificări', `Anunțul „${deleted.title}” a fost șters`)
  res.json({ id: deleted.id })
})

interface ManagedFile {
  id: string
  name: string
  type: string
  size: number
  folderId: string
  folder: string
  ownerId: string
  driveFolderId?: string
  sector: string
  owner: string
  sharedWith: string[]
  sharedUsers: string[]
  shareMode: 'none' | 'sector' | 'users'
  deleted: boolean
  deletedAt?: string
  deletedBy?: string
  content: string
  createdAt: string
}

interface ManagedFolder {
  id: string
  name: string
  ownerId: string
  owner: string
  driveFolderId?: string
  createdAt: string
  deleted?: boolean
  deletedAt?: string
  deletedBy?: string
}

const managedFolders: ManagedFolder[] = []
const managedFiles: ManagedFile[] = []
let nextManagedFileId = 1

const managedFileInputSchema = z.object({
  name: z.string().trim().min(1).max(255),
  type: z.string().max(255).optional(),
  size: z.number().int().min(0).max(100_000_000),
  folderId: z.string().trim().min(1).max(100),
  sector: z.string().trim().max(100).optional(),
  sharedWith: z.array(z.enum(['Sector 1', 'Sector 2', 'Sector 3', 'Sector 4'])).max(4).optional(),
  sharedUsers: z.array(z.string().trim().min(1).max(120)).max(100).optional(),
  shareMode: z.enum(['none', 'sector', 'users']).optional(),
  content: z.string().max(140_000_000).regex(/^data:[^;,]+;base64,[A-Za-z0-9+/]*={0,2}$/),
}).strict()

function canAccessFile(req: AuthRequest, file: ManagedFile): boolean {
  if (!req.user) return false
  if (req.user.role === 'SUPER_ADMIN') return true
  if (file.ownerId === req.user.id) return true
  if (req.user.role === 'SECTOR_CHIEF') {
    const sector = req.user.sectorId?.replace('sector-', 'Sector ') || ''
    if (file.shareMode === 'sector') return file.sharedWith.includes(sector)
    if (file.shareMode === 'users') return file.sharedUsers.includes(req.user.name)
    return req.user.sectorIds.includes(file.sector.toLowerCase().replace(' ', '-'))
  }
  const sector = req.user.sectorId?.replace('sector-', 'Sector ') || ''
  return (file.shareMode === 'sector' && file.sharedWith.includes(sector)) ||
    (file.shareMode === 'users' && file.sharedUsers.includes(req.user.name))
}

function isFolderInTrash(folderId: string): boolean {
  return managedFolders.some((folder) => folder.id === folderId && folder.deleted)
}

function folderFileCount(folderId: string): number {
  return managedFiles.filter((file) => file.folderId === folderId).length
}

async function refreshManagedFolderState(folderId: string | string[], includeFiles = false): Promise<void> {
  const persistence = statePersistence
  if (!persistence) return
  const id = Array.isArray(folderId) ? folderId[0] : folderId
  await persistenceQueue
  await persistence.refreshCollection('folders', { id })
  if (includeFiles) await persistence.refreshCollection('files', { folderId: id })
}

function publicManagedFolder(folder: ManagedFolder) {
  return {
    id: folder.id,
    name: folder.name,
    ownerId: folder.ownerId,
    owner: folder.owner,
    createdAt: folder.createdAt,
    deleted: Boolean(folder.deleted),
    deletedAt: folder.deletedAt,
    deletedBy: folder.deletedBy,
    fileCount: folderFileCount(folder.id),
  }
}

function publicManagedFile(file: ManagedFile) {
  const result = { ...file }
  delete result.driveFolderId
  return result
}

app.get('/api/files/folders', requireAuth, (req: AuthRequest, res) => {
  if (!req.user || !can(req.user, 'files', 'read')) {
    res.status(403).json({ error: 'Nu aveți permisiunea de vizualizare a documentelor' })
    return
  }
  res.json(managedFolders
    .filter((folder) => req.user?.role === 'SUPER_ADMIN' || folder.ownerId === req.user?.id)
    .map(publicManagedFolder))
})

app.post('/api/files/folders', requireAuth, async (req: AuthRequest, res) => {
  if (!req.user || !can(req.user, 'files', 'create')) {
    res.status(403).json({ error: 'Nu aveți permisiunea de a crea dosare' })
    return
  }
  const user = req.user
  const parsed = z.object({ name: z.string().trim().min(1).max(120) }).safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Numele dosarului este obligatoriu' })
    return
  }
  const name = parsed.data.name
  if (managedFolders.some((folder) => folder.ownerId === user.id && folder.name.toLowerCase() === name.toLowerCase())) {
    res.status(409).json({ error: 'Aveți deja un dosar cu acest nume' })
    return
  }
  if (!driveStorage) {
    res.status(503).json({ error: 'Stocarea Google Drive nu este disponibilă' })
    return
  }
  const folder: ManagedFolder = {
    id: `FOLDER-${randomUUID()}`,
    name,
    ownerId: user.id,
    owner: user.name,
    driveFolderId: await driveStorage.createFolder(name, user.id),
    createdAt: new Date().toISOString(),
  }
  managedFolders.push(folder)
  addAudit(req, 'Creare', 'Documente', `Dosarul ${folder.name} a fost creat`)
  res.status(201).json(publicManagedFolder(folder))
})

app.delete('/api/files/folders/:id', requireAuth, async (req: AuthRequest, res) => {
  if (!req.user || !can(req.user, 'files', 'delete')) {
    res.status(403).json({ error: 'Nu aveți permisiunea de a șterge dosare' })
    return
  }
  await refreshManagedFolderState(req.params.id, true)
  const index = managedFolders.findIndex((folder) => folder.id === req.params.id)
  if (index < 0) {
    res.status(404).json({ error: 'Dosarul nu a fost găsit' })
    return
  }
  const folder = managedFolders[index]
  if (folder.ownerId !== req.user.id && req.user.role !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Puteți șterge doar dosarele proprii' })
    return
  }
  if (!folder.deleted) {
    res.status(409).json({ error: 'Mutați dosarul în coș înainte de ștergerea definitivă.' })
    return
  }
  const filesInFolder = folderFileCount(folder.id)
  if (!statePersistence && folder.driveFolderId && driveStorage) {
    await driveStorage.removeFolder(folder.driveFolderId)
  }
  for (let fileIndex = managedFiles.length - 1; fileIndex >= 0; fileIndex -= 1) {
    if (managedFiles[fileIndex].folderId === folder.id) managedFiles.splice(fileIndex, 1)
  }
  managedFolders.splice(index, 1)
  addAudit(req, 'Ștergere', 'Documente', `Dosarul ${folder.name} și ${filesInFolder} fișiere au fost șterse definitiv`)
  res.json({ id: folder.id, deletedFiles: filesInFolder })
})

app.put('/api/files/folders/:id/trash', requireAuth, async (req: AuthRequest, res) => {
  if (!req.user || !can(req.user, 'files', 'delete')) {
    res.status(403).json({ error: 'Nu aveți permisiunea de ștergere' })
    return
  }
  await refreshManagedFolderState(req.params.id)
  const folder = managedFolders.find((item) => item.id === req.params.id)
  if (!folder) {
    res.status(404).json({ error: 'Dosarul nu a fost găsit' })
    return
  }
  if (folder.ownerId !== req.user.id && req.user.role !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Puteți muta doar dosarele proprii în coș' })
    return
  }
  if (folder.deleted) {
    res.status(409).json({ error: 'Dosarul este deja în coșul de gunoi.' })
    return
  }
  folder.deleted = true
  folder.deletedAt = new Date().toISOString()
  folder.deletedBy = req.user.name
  addAudit(req, 'Ștergere', 'Documente', `Dosarul ${folder.name} a fost mutat în coșul de gunoi`)
  res.json(publicManagedFolder(folder))
})

app.put('/api/files/folders/:id/restore', requireAuth, async (req: AuthRequest, res) => {
  if (!req.user || !can(req.user, 'files', 'delete')) {
    res.status(403).json({ error: 'Nu aveți permisiunea de restaurare' })
    return
  }
  await refreshManagedFolderState(req.params.id)
  const folder = managedFolders.find((item) => item.id === req.params.id)
  if (!folder) {
    res.status(404).json({ error: 'Dosarul nu a fost găsit' })
    return
  }
  if (folder.ownerId !== req.user.id && req.user.role !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Puteți restaura doar dosarele proprii' })
    return
  }
  if (!folder.deleted) {
    res.status(409).json({ error: 'Dosarul nu este în coșul de gunoi.' })
    return
  }
  folder.deleted = false
  folder.deletedAt = undefined
  folder.deletedBy = undefined
  addAudit(req, 'Restaurare', 'Documente', `Dosarul ${folder.name} a fost restaurat`)
  res.json(publicManagedFolder(folder))
})

app.get('/api/files', requireAuth, (req: AuthRequest, res) => {
  if (!req.user || !can(req.user, 'files', 'read')) {
    res.status(403).json({ error: 'Nu aveți permisiunea de vizualizare a documentelor' })
    return
  }
  res.json(managedFiles
    .filter((file) => canAccessFile(req, file) && !isFolderInTrash(file.folderId))
    .map(publicManagedFile))
})

app.post('/api/files', requireAuth, async (req: AuthRequest, res) => {
  if (!req.user || !can(req.user, 'files', 'create')) {
    res.status(403).json({ error: 'Nu aveți permisiunea de încărcare a documentelor' })
    return
  }
  const user = req.user
  const parsed = managedFileInputSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Datele fișierului nu sunt valide' })
    return
  }
  const body = parsed.data
  const dataUrlMatch = /^data:([^;,]+);base64,([A-Za-z0-9+/]*={0,2})$/.exec(body.content)
  if (!dataUrlMatch) {
    res.status(400).json({ error: 'Conținutul fișierului nu este valid' })
    return
  }
  const fileBytes = Buffer.from(dataUrlMatch[2], 'base64')
  if (fileBytes.toString('base64') !== dataUrlMatch[2]) {
    res.status(400).json({ error: 'Conținutul fișierului nu este valid' })
    return
  }
  const actualSize = fileBytes.length
  if (actualSize > 100_000_000 || actualSize !== body.size) {
    res.status(400).json({ error: 'Dimensiunea fișierului nu corespunde sau depășește limita de 100 MB' })
    return
  }
  const folder = managedFolders.find((item) => item.id === body.folderId && item.ownerId === user.id && !item.deleted)
  if (!folder) {
    res.status(400).json({ error: 'Selectați unul dintre dosarele proprii' })
    return
  }
  if (!driveStorage) {
    res.status(503).json({ error: 'Stocarea Google Drive nu este disponibilă' })
    return
  }
  const isAdmin = user.role === 'SUPER_ADMIN'
  if (!isAdmin && (body.shareMode && body.shareMode !== 'none' || body.sharedWith?.length || body.sharedUsers?.length)) {
    res.status(403).json({ error: 'Doar administratorul poate partaja documente' })
    return
  }
  const sharedUsers = isAdmin ? body.sharedUsers || [] : []
  if (isAdmin && sharedUsers.some((name) => !managedUsers.some((user) => user.name === name && user.status === 'Activ'))) {
    res.status(400).json({ error: 'Lista utilizatorilor pentru partajare nu este validă' })
    return
  }
  const sector = user.role === 'SUPER_ADMIN'
    ? body.sector?.trim() || 'Sector 1'
    : assignedSector(req)
  if (!folder.driveFolderId) folder.driveFolderId = await driveStorage.createFolder(folder.name, folder.ownerId)
  const file: ManagedFile = {
    id: `FILE-${String(nextManagedFileId++).padStart(4, '0')}`,
    name: body.name.trim(),
    type: dataUrlMatch[1],
    size: actualSize,
    folderId: folder.id,
    folder: folder.name,
    ownerId: user.id,
    driveFolderId: folder.driveFolderId,
    sector,
    owner: user.name,
    sharedWith: isAdmin ? body.sharedWith || [] : [],
    sharedUsers,
    shareMode: isAdmin ? body.shareMode || 'none' : 'none',
    deleted: false,
    content: body.content,
    createdAt: new Date().toISOString(),
  }
  managedFiles.unshift(file)
  addAudit(req, 'Creare', 'Documente', `Fișierul ${file.name} a fost încărcat`)
  res.status(201).json(publicManagedFile(file))
})

app.put('/api/files/:id/trash', requireAuth, (req: AuthRequest, res) => {
  const file = managedFiles.find((item) => item.id === req.params.id)
  if (!file) {
    res.status(404).json({ error: 'Fișierul nu a fost găsit' })
    return
  }
  if (!req.user || !can(req.user, 'files', 'delete') || (req.user.role !== 'SUPER_ADMIN' && file.ownerId !== req.user.id)) {
    res.status(403).json({ error: 'Nu aveți permisiunea de ștergere' })
    return
  }
  if (file.deleted || isFolderInTrash(file.folderId)) {
    res.status(409).json({ error: 'Fișierul sau mapa care îl conține este deja în coș.' })
    return
  }
  file.deleted = true
  file.deletedAt = new Date().toISOString()
  file.deletedBy = req.user.name
  addAudit(req, 'Ștergere', 'Documente', `Fișierul ${file.name} a fost mutat în coșul de gunoi`)
  res.json(file)
})

app.put('/api/files/:id/restore', requireAuth, (req: AuthRequest, res) => {
  const file = managedFiles.find((item) => item.id === req.params.id)
  if (!file) {
    res.status(404).json({ error: 'Fișierul nu a fost găsit' })
    return
  }
  if (!req.user || !can(req.user, 'files', 'delete') || (req.user.role !== 'SUPER_ADMIN' && file.ownerId !== req.user.id)) {
    res.status(403).json({ error: 'Doar proprietarul sau administratorul poate restaura un fișier din coș' })
    return
  }
  if (!file.deleted || isFolderInTrash(file.folderId)) {
    res.status(409).json({ error: 'Fișierul nu poate fi restaurat separat cât timp mapa este în coș.' })
    return
  }
  file.deleted = false
  file.deletedAt = undefined
  file.deletedBy = undefined
  addAudit(req, 'Restaurare', 'Documente', `Fișierul ${file.name} a fost restaurat`)
  res.json(file)
})

app.delete('/api/files/:id', requireAuth, (req: AuthRequest, res) => {
  const index = managedFiles.findIndex((item) => item.id === req.params.id)
  if (index < 0) {
    res.status(404).json({ error: 'Fișierul nu a fost găsit' })
    return
  }
  const file = managedFiles[index]
  if (
    !req.user ||
    !can(req.user, 'files', 'delete') ||
    (req.user.role !== 'SUPER_ADMIN' && file.ownerId !== req.user.id)
  ) {
    res.status(403).json({ error: 'Puteți șterge doar fișierele proprii' })
    return
  }
  if (!file.deleted || isFolderInTrash(file.folderId)) {
    res.status(409).json({ error: 'Mutați fișierul în coș înainte de ștergerea definitivă.' })
    return
  }
  const [deleted] = managedFiles.splice(index, 1)
  addAudit(req, 'Ștergere', 'Documente', `Fișierul ${deleted.name} a fost șters definitiv`)
  res.json(deleted)
})

app.get('/api/trash', requireAuth, (req: AuthRequest, res) => {
  if (!req.user || req.user.role !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Doar administratorul poate accesa coșul de gunoi' })
    return
  }
  const deletedRecords = records.filter((record) => record.deleted).map((record) => ({
    id: record.id,
    itemType: 'record' as const,
    module: record.type === 'aduceri' ? 'Aduceri silite' : record.type === 'procese' ? 'Procese verbale' : 'RAP',
    label: record.number || record.title,
    owner: record.owner,
    deletedAt: record.deletedAt || record.date,
    deletedBy: record.deletedBy || 'Nespecificat',
    recordType: record.type,
  }))
  const deletedFiles = managedFiles.filter((file) => file.deleted && !isFolderInTrash(file.folderId)).map((file) => ({
    id: file.id,
    itemType: 'file' as const,
    module: 'Documente',
    label: file.name,
    owner: file.owner,
    deletedAt: file.deletedAt || file.createdAt,
    deletedBy: file.deletedBy || 'Nespecificat',
  }))
  const deletedFolders = managedFolders.filter((folder) => folder.deleted).map((folder) => ({
    id: folder.id,
    itemType: 'folder' as const,
    module: 'Documente · mapă',
    label: `${folder.name} (${folderFileCount(folder.id)} fișiere)`,
    owner: folder.owner,
    deletedAt: folder.deletedAt || folder.createdAt,
    deletedBy: folder.deletedBy || 'Nespecificat',
  }))
  res.json([...deletedRecords, ...deletedFiles, ...deletedFolders]
    .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt)))
})

app.put('/api/trash/records/:type/:id/restore', requireAuth, (req: AuthRequest, res) => {
  if (!req.user || req.user.role !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Doar administratorul poate restaura înregistrări' })
    return
  }
  const record = records.find((item) => item.id === req.params.id && item.type === req.params.type && item.deleted)
  if (!record) {
    res.status(404).json({ error: 'Înregistrarea ștearsă nu a fost găsită' })
    return
  }
  record.deleted = false
  record.deletedAt = undefined
  record.deletedBy = undefined
  addAudit(req, 'Restaurare', record.type === 'aduceri' ? 'Aduceri silite' : record.type === 'procese' ? 'Procese verbale' : 'RAP', `Înregistrarea ${record.id} a fost restaurată`)
  res.json(withEffectiveStatus(record))
})

app.delete('/api/trash/records/:type/:id', requireAuth, (req: AuthRequest, res) => {
  if (!req.user || req.user.role !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Doar administratorul poate șterge definitiv înregistrări' })
    return
  }
  const index = records.findIndex((item) => item.id === req.params.id && item.type === req.params.type && item.deleted)
  if (index < 0) {
    res.status(404).json({ error: 'Înregistrarea ștearsă nu a fost găsită' })
    return
  }
  const [deleted] = records.splice(index, 1)
  addAudit(req, 'Ștergere', 'Coș de gunoi', `Înregistrarea ${deleted.id} a fost ștearsă definitiv`)
  res.json({ id: deleted.id })
})

app.put('/api/trash/files/:id/restore', requireAuth, (req: AuthRequest, res) => {
  if (!req.user || req.user.role !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Doar administratorul poate restaura fișiere' })
    return
  }
  const file = managedFiles.find((item) => item.id === req.params.id && item.deleted)
  if (!file) {
    res.status(404).json({ error: 'Fișierul șters nu a fost găsit' })
    return
  }
  if (isFolderInTrash(file.folderId)) {
    res.status(409).json({ error: 'Restaurați mapa înainte de a restaura separat un fișier din ea.' })
    return
  }
  file.deleted = false
  file.deletedAt = undefined
  file.deletedBy = undefined
  addAudit(req, 'Restaurare', 'Documente', `Fișierul ${file.name} a fost restaurat`)
  res.json({ id: file.id })
})

app.delete('/api/trash/files/:id', requireAuth, (req: AuthRequest, res) => {
  if (!req.user || req.user.role !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Doar administratorul poate șterge definitiv fișiere' })
    return
  }
  const index = managedFiles.findIndex((item) => item.id === req.params.id && item.deleted)
  if (index < 0) {
    res.status(404).json({ error: 'Fișierul șters nu a fost găsit' })
    return
  }
  if (isFolderInTrash(managedFiles[index].folderId)) {
    res.status(409).json({ error: 'Ștergeți mapa din coș pentru a elimina fișierele incluse.' })
    return
  }
  const [deleted] = managedFiles.splice(index, 1)
  addAudit(req, 'Ștergere', 'Coș de gunoi', `Fișierul ${deleted.name} a fost șters definitiv`)
  res.json({ id: deleted.id })
})

app.put('/api/trash/folders/:id/restore', requireAuth, async (req: AuthRequest, res) => {
  if (!req.user || req.user.role !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Doar administratorul poate restaura dosare din coș' })
    return
  }
  await refreshManagedFolderState(req.params.id)
  const folder = managedFolders.find((item) => item.id === req.params.id && item.deleted)
  if (!folder) {
    res.status(404).json({ error: 'Dosarul șters nu a fost găsit' })
    return
  }
  folder.deleted = false
  folder.deletedAt = undefined
  folder.deletedBy = undefined
  addAudit(req, 'Restaurare', 'Documente', `Dosarul ${folder.name} a fost restaurat`)
  res.json(publicManagedFolder(folder))
})

app.delete('/api/trash/folders/:id', requireAuth, async (req: AuthRequest, res) => {
  if (!req.user || req.user.role !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Doar administratorul poate șterge definitiv dosare' })
    return
  }
  await refreshManagedFolderState(req.params.id, true)
  const index = managedFolders.findIndex((item) => item.id === req.params.id && item.deleted)
  if (index < 0) {
    res.status(404).json({ error: 'Dosarul șters nu a fost găsit' })
    return
  }
  const folder = managedFolders[index]
  const deletedFiles = folderFileCount(folder.id)
  if (!statePersistence && folder.driveFolderId && driveStorage) {
    await driveStorage.removeFolder(folder.driveFolderId)
  }
  for (let fileIndex = managedFiles.length - 1; fileIndex >= 0; fileIndex -= 1) {
    if (managedFiles[fileIndex].folderId === folder.id) managedFiles.splice(fileIndex, 1)
  }
  managedFolders.splice(index, 1)
  addAudit(req, 'Ștergere', 'Coș de gunoi', `Dosarul ${folder.name} și ${deletedFiles} fișiere au fost șterse definitiv`)
  res.json({ id: folder.id, deletedFiles })
})

app.get('/api/statistics', requireAuth, (req: AuthRequest, res) => {
  if (!req.user || !can(req.user, 'statistics', 'read')) {
    res.status(403).json({ error: 'Nu aveți acces la statistici' })
    return
  }
  const allowedSectors = req.user.role === 'SUPER_ADMIN'
    ? ['Sector 1', 'Sector 2', 'Sector 3', 'Sector 4']
    : req.user.role === 'SECTOR_CHIEF'
      ? req.user.sectorIds.map((sector) => sector.replace('sector-', 'Sector '))
      : [req.user.sectorId?.replace('sector-', 'Sector ') || 'Sector 1']
  const requestedSector = typeof req.query.sector === 'string' ? req.query.sector : ''
  if (requestedSector && requestedSector !== 'Toate sectoarele' && !allowedSectors.includes(requestedSector)) {
    res.status(403).json({ error: 'Nu aveți acces la statisticile acestui sector' })
    return
  }
  const from = typeof req.query.from === 'string' ? req.query.from : ''
  const to = typeof req.query.to === 'string' ? req.query.to : ''
  const scopedRecords = records.filter((record) =>
    (req.user?.role === 'SUPER_ADMIN' || scopeRecord(req, record)) &&
    (!requestedSector || requestedSector === 'Toate sectoarele' || record.sector === requestedSector) &&
    (!from || record.date >= from) &&
    (!to || record.date <= to)
  )
  const scopedFiles = managedFiles.filter((file) =>
    !file.deleted &&
    canAccessFile(req, file) &&
    (!requestedSector || requestedSector === 'Toate sectoarele' || file.sector === requestedSector)
  )
  const trend = Array.from({ length: 6 }, (_value, index) => {
    const month = new Date()
    month.setDate(1)
    month.setMonth(month.getMonth() - (5 - index))
    const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`
    return {
      name: month.toLocaleDateString('ro-MD', { month: 'short' }),
      aduceri: scopedRecords.filter((record) => record.type === 'aduceri' && record.date.startsWith(key)).length,
      procese: scopedRecords.filter((record) => record.type === 'procese' && record.date.startsWith(key)).length,
      rap: scopedRecords.filter((record) => record.type === 'rap' && record.date.startsWith(key)).length,
    }
  })
  res.json({
    availableSectors: allowedSectors,
    totals: {
      records: scopedRecords.length,
      aduceriSilite: scopedRecords.filter((record) => record.type === 'aduceri').length,
      proceseVerbale: scopedRecords.filter((record) => record.type === 'procese').length,
      rap: scopedRecords.filter((record) => record.type === 'rap').length,
      files: scopedFiles.length,
    },
    bySector: allowedSectors.map((sector) => ({
      sector,
      records: scopedRecords.filter((record) => record.sector === sector).length,
    })),
    trend,
  })
})

function defineStateCollection<T extends { id: string }>(
  name: string,
  read: () => T[],
  replace: (values: T[]) => void,
  onDelete?: (value: T) => Promise<void>,
): StateCollection {
  return {
    name,
    read: () => structuredClone(read()) as unknown as Array<Record<string, unknown> & { id: string }>,
    replace: (values) => replace(structuredClone(values) as unknown as T[]),
    ...(onDelete ? {
      onDelete: (value) => onDelete(structuredClone(value) as unknown as T),
    } : {}),
  }
}

function replaceManagedFolders(values: ManagedFolder[]) {
  const validFolders = values.filter((folder) =>
    typeof folder.id === 'string' &&
    typeof folder.name === 'string' &&
    typeof folder.ownerId === 'string' &&
    typeof folder.owner === 'string'
  )
  managedFolders.splice(0, managedFolders.length, ...validFolders)

  for (const file of managedFiles) {
    if (file.folderId && managedFolders.some((folder) => folder.id === file.folderId)) continue
    const ownerId = file.ownerId ||
      managedUsers.find((user) => user.name === file.owner)?.id ||
      `LEGACY-${createHash('sha256').update(file.owner || 'unknown').digest('hex').slice(0, 24)}`
    const folderId = `LEGACY-${createHash('sha256').update(ownerId).digest('hex').slice(0, 24)}`
    let folder = managedFolders.find((candidate) => candidate.id === folderId)
    if (!folder) {
      folder = {
        id: folderId,
        name: 'Fișiere existente',
        ownerId,
        owner: file.owner || 'Utilizator necunoscut',
        createdAt: file.createdAt || new Date().toISOString(),
      }
      managedFolders.push(folder)
    }
    file.ownerId = ownerId
    file.folderId = folder.id
    file.folder = folder.name
  }
}

if (process.env.NODE_ENV === 'production' && process.env.STORAGE_PROVIDER !== 'google') {
  throw new Error('Production requires STORAGE_PROVIDER=google; in-memory storage is not durable')
}

const provider = createStorageProviderFromEnvironment()
driveStorage = provider.files

if (process.env.STORAGE_PROVIDER === 'google') {
  const collections: StateCollection[] = [
    defineStateCollection('records', () => records, (values) => records.splice(0, records.length, ...values)),
    defineStateCollection('audit', () => auditEntries, (values) => auditEntries.splice(0, auditEntries.length, ...values)),
    defineStateCollection('users', () => managedUsers, (values) => managedUsers.splice(0, managedUsers.length, ...values)),
    defineStateCollection('issues', () => issueReports, (values) => issueReports.splice(0, issueReports.length, ...values)),
    defineStateCollection('notes', () => personalNotes, (values) => personalNotes.splice(0, personalNotes.length, ...values)),
    defineStateCollection('vault', () => vaultEntries, (values) => vaultEntries.splice(0, vaultEntries.length, ...values)),
    defineStateCollection('notifications', () => notifications, (values) => notifications.splice(0, notifications.length, ...values)),
    defineStateCollection('files', () => managedFiles, (values) => managedFiles.splice(0, managedFiles.length, ...values)),
    defineStateCollection('profile_images', () => [...profileImages].map(([id, imageData]) => ({ id, imageData })), (values) => {
      profileImages.clear()
      values.forEach((value) => profileImages.set(value.id, value.imageData))
    }),
    defineStateCollection('presence', () => [...presenceLastSeen].map(([id, lastSeen]) => ({ id, lastSeen })), (values) => {
      presenceLastSeen.clear()
      values.forEach((value) => presenceLastSeen.set(value.id, value.lastSeen))
    }),
    defineStateCollection(
      'folders',
      () => managedFolders,
      (values) => replaceManagedFolders(values),
      async (folder) => {
        if (folder.driveFolderId) await provider.files.removeFolder(folder.driveFolderId)
      },
    ),
    defineStateCollection('settings', () => [{ id: 'settings', ...appSettings, sectors: configuredSectors, permissions: getPermissionMatrix() }], (values) => {
      const settings = values[0]
      if (!settings) return
      appSettings.appName = String(settings.appName)
      appSettings.logoUrl = String(settings.logoUrl || '')
      setPermissionMatrix(settings.permissions as ReturnType<typeof getPermissionMatrix>)
    }),
    defineStateCollection('counters', () => [{
      id: 'counters',
      recordIdCounters,
      nextManagedUserId,
      nextNotificationId,
      nextManagedFileId,
    }], (values) => {
      const counters = values[0]
      if (!counters) return
      Object.assign(recordIdCounters, counters.recordIdCounters)
      nextManagedUserId = Number(counters.nextManagedUserId)
      nextNotificationId = Number(counters.nextNotificationId)
      nextManagedFileId = Number(counters.nextManagedFileId)
    }),
  ]
  statePersistence = new AppPersistence(collections, (name) => provider.repository(name), provider.files)
  const initialized = await statePersistence.load()
  if (initialized) {
    for (const folder of managedFolders) {
      if (!folder.driveFolderId) folder.driveFolderId = await provider.files.createFolder(folder.name, folder.ownerId)
      for (const file of managedFiles) {
        if (file.folderId === folder.id) file.driveFolderId = folder.driveFolderId
      }
    }
  }
  await statePersistence.flush()
}

app.use(errorHandler)

if (!process.env.VERCEL) {
  const port = Number(process.env.PORT || 3001)
  app.listen(port, () => console.log(`API pornit pe portul ${port}`))
}

export default app

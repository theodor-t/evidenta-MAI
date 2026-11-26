import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import bcrypt from 'bcryptjs'
import { errorHandler, requireAuth, type AuthRequest } from './middleware.js'
import { can, canAccessSector } from './permissions.js'

dotenv.config()

const app = express()
app.use(cors({
  origin: (origin, callback) => {
    const allowed = ['http://localhost:5173', 'http://127.0.0.1:5173', process.env.CORS_ORIGIN].filter(Boolean)
    callback(null, !origin || allowed.includes(origin))
  },
}))
app.use(express.json({ limit: '250mb' }))

app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'IGP API', version: '0.1.0' }))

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

const auditEntries: AuditEntry[] = [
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

app.get('/api/dashboard', requireAuth, (req: AuthRequest, res) => {
  if (!req.user || !can(req.user, 'statistics', 'read')) {
    res.status(403).json({ error: 'Acces interzis' })
    return
  }
  res.json({
    totals: { records: 248, aduceriSilite: 86, proceseVerbale: 112, rap: 50, files: 64 },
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

type RecordType = 'aduceri' | 'procese' | 'rap'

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
  sector: string
  owner: string
  status: 'ACTIV' | 'FINISAT' | 'EXPIRAT'
}

const records: ModuleRecord[] = [
  { id: 'AS-001', type: 'aduceri', title: 'Popescu Vasile', number: '8824', location: 'Municipiul Chișinău', registrationDate: '2026-08-21', date: '2026-11-24', sector: 'Sector 2', owner: 'Ilie Munteanu', status: 'ACTIV' },
  { id: 'AS-002', type: 'aduceri', title: 'Constantin Marin', number: '8825', location: 'Bălți', registrationDate: '2026-08-21', date: '2026-11-22', sector: 'Sector 1', owner: 'Victor Moraru', status: 'ACTIV' },
  { id: 'PV-001', type: 'procese', title: 'Proces verbal', number: 'DCA-2026-0145', category: 'DCA', documentType: 'ONLINE', date: '2026-11-25', sector: 'Sector 3', owner: 'Ana Rusu', status: 'ACTIV' },
  { id: 'PV-002', type: 'procese', title: 'Proces verbal', number: 'MAI-2026-0088', category: 'MAI', documentType: 'FIZIC', date: '2026-11-21', sector: 'Sector 2', owner: 'Ilie Munteanu', status: 'ACTIV' },
  { id: 'RAP-001', type: 'rap', title: 'Raport operativ', number: 'RAP-2026-0031', materialNumber: 'R-2-2026-0045', date: '2026-11-26', sector: 'Sector 1', owner: 'Victor Moraru', status: 'ACTIV' },
]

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

app.get('/api/records/:type', requireAuth, (req: AuthRequest, res) => {
  const type = req.params.type as RecordType
  if (!['aduceri', 'procese', 'rap'].includes(type)) {
    res.status(400).json({ error: 'Tip de înregistrare nevalid' })
    return
  }
  res.json(records
    .filter((record) => record.type === type && scopeRecord(req, record))
    .map(withEffectiveStatus))
})

app.post('/api/records/:type', requireAuth, (req: AuthRequest, res) => {
  const type = req.params.type as RecordType
  if (!req.user || !can(req.user, 'records', 'create')) {
    res.status(403).json({ error: 'Nu aveți permisiunea de creare' })
    return
  }
  const body = req.body as Partial<ModuleRecord>
  if (!body.date) {
    res.status(400).json({ error: 'Data este obligatorie' })
    return
  }
  if (type === 'aduceri' && !body.title?.trim()) {
    res.status(400).json({ error: 'Titlul este obligatoriu' })
    return
  }
  if (type === 'aduceri' && (!body.number?.trim() || !body.location?.trim() || !body.registrationDate)) {
    res.status(400).json({ error: 'Numărul, data înregistrării și locul aducerii silite sunt obligatorii' })
    return
  }
  if (type === 'procese' && (!body.number?.trim() || !body.category || !body.documentType)) {
    res.status(400).json({ error: 'Numărul, categoria și tipul procesului verbal sunt obligatorii' })
    return
  }
  if (type === 'rap' && (!body.number?.trim() || !body.materialNumber?.trim())) {
    res.status(400).json({ error: 'Numărul RAP și numărul materialului R-2 sunt obligatorii' })
    return
  }
  const prefix = type === 'aduceri' ? 'AS' : type === 'procese' ? 'PV' : 'RAP'
  const nextNumber = records.filter((record) => record.type === type).length + 1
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
    sector: assignedSector(req, body.sector),
    owner: req.user.name,
    status: type === 'aduceri' && body.status === 'FINISAT' ? 'FINISAT' : 'ACTIV',
  }
  records.unshift(record)
  addAudit(req, 'Creare', type === 'aduceri' ? 'Aduceri silite' : type === 'procese' ? 'Procese verbale' : 'RAP', `Înregistrare ${record.id} adăugată`)
  res.status(201).json(record)
})

app.put('/api/records/:type/:id', requireAuth, (req: AuthRequest, res) => {
  const record = records.find((item) => item.id === req.params.id && item.type === req.params.type)
  if (!record) {
    res.status(404).json({ error: 'Înregistrarea nu a fost găsită' })
    return
  }
  if (!req.user || !scopeRecord(req, record) || !can(req.user, 'records', 'update')) {
    res.status(403).json({ error: 'Nu aveți permisiunea de modificare' })
    return
  }
  const body = req.body as Partial<ModuleRecord>
  if (body.title !== undefined) record.title = body.title.trim()
  if (body.number !== undefined) record.number = body.number
  if (body.materialNumber !== undefined) record.materialNumber = body.materialNumber.trim()
  if (body.category !== undefined) record.category = body.category
  if (body.documentType !== undefined) record.documentType = body.documentType
  if (body.date !== undefined) record.date = body.date
  if (body.registrationDate !== undefined) record.registrationDate = body.registrationDate
  if (body.location !== undefined) record.location = body.location.trim()
  if (req.user?.role === 'SUPER_ADMIN' && body.sector !== undefined) {
    record.sector = assignedSector(req, body.sector)
  }
  if (record.type === 'aduceri' && body.status === 'FINISAT') record.status = 'FINISAT'
  if (record.type === 'aduceri' && body.status === 'ACTIV') record.status = 'ACTIV'
  addAudit(req, 'Modificare', record.type === 'aduceri' ? 'Aduceri silite' : record.type === 'procese' ? 'Procese verbale' : 'RAP', `Înregistrare ${record.id} modificată`)
  res.json(withEffectiveStatus(record))
})

app.delete('/api/records/:type/:id', requireAuth, (req: AuthRequest, res) => {
  const index = records.findIndex((record) => record.id === req.params.id && record.type === req.params.type)
  if (index < 0) {
    res.status(404).json({ error: 'Înregistrarea nu a fost găsită' })
    return
  }
  if (!req.user || !scopeRecord(req, records[index]) || !can(req.user, 'records', 'delete')) {
    res.status(403).json({ error: 'Nu aveți permisiunea de ștergere' })
    return
  }
  const [deleted] = records.splice(index, 1)
  addAudit(req, 'Ștergere', deleted.type === 'aduceri' ? 'Aduceri silite' : deleted.type === 'procese' ? 'Procese verbale' : 'RAP', `Înregistrare ${deleted.id} ștearsă`)
  res.json(deleted)
})

interface ManagedUser {
  id: string
  name: string
  login: string
  role: 'SUPER_ADMIN' | 'SECTOR_CHIEF' | 'USER'
  sector: string
  status: 'Activ' | 'Blocat'
  passwordHash: string
}

interface ManagedUserInput extends Partial<ManagedUser> {
  password?: string
}

const managedUsers: ManagedUser[] = [
  { id: 'USR-001', name: 'Ana Rusu', login: 'ana.rusu', role: 'SUPER_ADMIN', sector: 'Toate sectoarele', status: 'Activ', passwordHash: bcrypt.hashSync('Admin2026!', 10) },
  { id: 'USR-002', name: 'Victor Moraru', login: 'victor.moraru', role: 'SECTOR_CHIEF', sector: 'Sector 1 • Sector 3', status: 'Activ', passwordHash: bcrypt.hashSync('Sef2026!', 10) },
  { id: 'USR-003', name: 'Ilie Munteanu', login: 'ilie.munteanu', role: 'USER', sector: 'Sector 2', status: 'Activ', passwordHash: bcrypt.hashSync('User2026!', 10) },
]

function publicUser(user: ManagedUser) {
  const { passwordHash: _passwordHash, ...publicData } = user
  return publicData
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
    id: `USR-${String(managedUsers.length + 1).padStart(3, '0')}`,
    name: body.name.trim(),
    login: body.login.trim(),
    role: body.role || 'USER',
    sector: body.role === 'SUPER_ADMIN' ? 'Toate sectoarele' : body.sector?.trim() || 'Sector 1',
    status: body.status || 'Activ',
    passwordHash: bcrypt.hashSync(body.password.trim(), 10),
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
  addAudit(undefined, 'Autentificare', 'Securitate', 'Autentificare reușită', managedUser.name, managedUser.role)
  res.json(publicUser(managedUser))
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
  addAudit(req, 'Ștergere', 'Administrare utilizatori', `Utilizatorul ${deleted.name} a fost șters`)
  res.json(deleted)
})

interface ManagedFile {
  id: string
  name: string
  type: string
  size: number
  folder: string
  sector: string
  owner: string
  sharedWith: string[]
  sharedUsers: string[]
  shareMode: 'none' | 'sector' | 'users'
  deleted: boolean
  content: string
  createdAt: string
}

const managedFolders = ['Dosare 2026', 'Rapoarte', 'Instruire', 'Șabloane', 'Arhivă']
const managedFiles: ManagedFile[] = []

function canAccessFile(req: AuthRequest, file: ManagedFile): boolean {
  if (!req.user) return false
  if (req.user.role === 'SUPER_ADMIN') return true
  if (file.owner === req.user.name) return true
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

app.get('/api/files/folders', requireAuth, (_req: AuthRequest, res) => {
  res.json(managedFolders)
})

app.post('/api/files/folders', requireAuth, (req: AuthRequest, res) => {
  if (!req.user || req.user.role !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Doar administratorul poate crea dosare globale' })
    return
  }
  const name = String(req.body?.name || '').trim()
  if (!name) {
    res.status(400).json({ error: 'Numele dosarului este obligatoriu' })
    return
  }
  if (managedFolders.some((folder) => folder.toLowerCase() === name.toLowerCase())) {
    res.status(409).json({ error: 'Există deja un dosar cu acest nume' })
    return
  }
  managedFolders.push(name)
  res.status(201).json({ name })
})

app.get('/api/files', requireAuth, (req: AuthRequest, res) => {
  res.json(managedFiles.filter((file) => canAccessFile(req, file)))
})

app.post('/api/files', requireAuth, (req: AuthRequest, res) => {
  if (!req.user) {
    res.status(401).json({ error: 'Neautorizat' })
    return
  }
  const body = req.body as Partial<ManagedFile>
  if (!body.name?.trim() || !body.content) {
    res.status(400).json({ error: 'Fișierul este obligatoriu' })
    return
  }
  const sector = req.user.role === 'SUPER_ADMIN'
    ? body.sector?.trim() || 'Sector 1'
    : assignedSector(req)
  const file: ManagedFile = {
    id: `FILE-${String(managedFiles.length + 1).padStart(4, '0')}`,
    name: body.name.trim(),
    type: body.type || 'application/octet-stream',
    size: Number(body.size || 0),
    folder: body.folder?.trim() || 'Dosare 2026',
    sector,
    owner: req.user.name,
    sharedWith: Array.isArray(body.sharedWith) ? body.sharedWith : [],
    sharedUsers: Array.isArray(body.sharedUsers) ? body.sharedUsers : [],
    shareMode: body.shareMode || 'none',
    deleted: false,
    content: body.content,
    createdAt: new Date().toISOString(),
  }
  managedFiles.unshift(file)
  addAudit(req, 'Creare', 'Documente', `Fișierul ${file.name} a fost încărcat`)
  res.status(201).json(file)
})

app.put('/api/files/:id/trash', requireAuth, (req: AuthRequest, res) => {
  const file = managedFiles.find((item) => item.id === req.params.id)
  if (!file) {
    res.status(404).json({ error: 'Fișierul nu a fost găsit' })
    return
  }
  if (!req.user || (!canAccessFile(req, file) && req.user.role !== 'SUPER_ADMIN') || (req.user.role === 'USER' && file.owner !== req.user.name)) {
    res.status(403).json({ error: 'Nu aveți permisiunea de ștergere' })
    return
  }
  file.deleted = true
  addAudit(req, 'Ștergere', 'Documente', `Fișierul ${file.name} a fost mutat în coșul de gunoi`)
  res.json(file)
})

app.put('/api/files/:id/restore', requireAuth, (req: AuthRequest, res) => {
  const file = managedFiles.find((item) => item.id === req.params.id)
  if (!file) {
    res.status(404).json({ error: 'Fișierul nu a fost găsit' })
    return
  }
  if (!req.user || req.user.role !== 'SUPER_ADMIN' || file.owner !== req.user.name) {
    res.status(403).json({ error: 'Doar proprietarul poate restaura fișierul' })
    return
  }
  file.deleted = false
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
  if (!req.user || req.user.role !== 'SUPER_ADMIN' || file.owner !== req.user.name) {
    res.status(403).json({ error: 'Doar proprietarul poate șterge definitiv fișierul' })
    return
  }
  const [deleted] = managedFiles.splice(index, 1)
  addAudit(req, 'Ștergere', 'Documente', `Fișierul ${deleted.name} a fost șters definitiv`)
  res.json(deleted)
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

app.use(errorHandler)

const port = Number(process.env.PORT || 3001)
app.listen(port, () => console.log(`API pornit pe portul ${port}`))

import { randomUUID } from 'node:crypto'
import { GoogleOAuthRefreshTokenClient, GoogleServiceAccountClient, type GoogleApiClient } from './googleApi.js'
import { GoogleDriveRepository, MAX_STORED_FILE_SIZE, type GoogleDriveStorage, type StoredFile } from './googleDriveRepository.js'
import { GoogleSheetsRepository } from './googleSheetsRepository.js'
import { MemoryRepository, type Repository } from './storage.js'

export interface StorageProvider {
  repository<T extends { id: string }>(collection: string): Repository<T>
  files: GoogleDriveStorage
}

export class MemoryFileStorage implements GoogleDriveStorage {
  private readonly values = new Map<string, Uint8Array>()
  private readonly folders = new Set<string>()

  async upload(file: StoredFile, content: Uint8Array): Promise<StoredFile> {
    if (file.size > MAX_STORED_FILE_SIZE) throw new Error('File exceeds the 100 MB size limit')
    if (file.size !== content.byteLength) throw new Error('File size does not match uploaded content')
    const storageId = `memory-${file.id}`
    this.values.set(storageId, new Uint8Array(content))
    return { ...file, storageId }
  }

  async download(fileId: string): Promise<Uint8Array> {
    const content = this.values.get(fileId)
    if (!content) throw new Error(`Stored file ${fileId} was not found`)
    return new Uint8Array(content)
  }

  async replace(fileId: string, file: StoredFile, content: Uint8Array): Promise<StoredFile> {
    if (file.size > MAX_STORED_FILE_SIZE) throw new Error('File exceeds the 100 MB size limit')
    if (file.size !== content.byteLength) throw new Error('File size does not match uploaded content')
    if (!this.values.has(fileId)) throw new Error(`Stored file ${fileId} was not found`)
    this.values.set(fileId, new Uint8Array(content))
    return { ...file, storageId: fileId }
  }

  async remove(fileId: string): Promise<boolean> {
    return this.values.delete(fileId)
  }

  async createFolder(name: string, ownerId: string): Promise<string> {
    if (!name.trim() || !ownerId.trim()) throw new Error('Folder name and owner ID are required')
    const folderId = `memory-folder-${randomUUID()}`
    this.folders.add(folderId)
    return folderId
  }

  async removeFolder(folderId: string): Promise<boolean> {
    return this.folders.delete(folderId)
  }

  async move(fileId: string, parentFolderId?: string): Promise<void> {
    if (!this.values.has(fileId)) throw new Error(`Stored file ${fileId} was not found`)
    if (parentFolderId && !this.folders.has(parentFolderId)) throw new Error(`Stored folder ${parentFolderId} was not found`)
  }
}

export class MemoryStorageProvider implements StorageProvider {
  readonly files = new MemoryFileStorage()
  private readonly repositories = new Map<string, Repository<{ id: string }>>()

  repository<T extends { id: string }>(collection: string): Repository<T> {
    if (!/^[A-Za-z0-9_-]+$/.test(collection)) throw new Error('Invalid storage collection name')
    let repository = this.repositories.get(collection)
    if (!repository) {
      repository = new MemoryRepository<{ id: string }>()
      this.repositories.set(collection, repository)
    }
    return repository as Repository<T>
  }
}

export class GoogleStorageProvider implements StorageProvider {
  readonly files: GoogleDriveStorage

  constructor(
    private readonly spreadsheetId: string,
    private readonly sheetName: string,
    private readonly client: GoogleServiceAccountClient,
    driveFolderId: string | undefined,
    driveClient: GoogleApiClient = client,
    createDriveFolderIfMissing = false,
  ) {
    this.files = new GoogleDriveRepository(driveFolderId, driveClient, createDriveFolderIfMissing)
  }

  repository<T extends { id: string }>(collection: string): Repository<T> {
    return new GoogleSheetsRepository<T>(this.spreadsheetId, collection, this.client, this.sheetName)
  }
}

export function createStorageProviderFromEnvironment(
  env: NodeJS.ProcessEnv = process.env,
): StorageProvider {
  const provider = env.STORAGE_PROVIDER || 'memory'
  if (provider === 'memory') return new MemoryStorageProvider()
  if (provider !== 'google') throw new Error(`Unsupported STORAGE_PROVIDER: ${provider}`)

  const required = (name: string): string => {
    const value = env[name]?.trim()
    if (!value) throw new Error(`${name} is required when STORAGE_PROVIDER=google`)
    return value
  }

  const driveAuth = env.GOOGLE_DRIVE_AUTH?.trim() || 'service_account'
  if (driveAuth !== 'oauth' && driveAuth !== 'service_account') {
    throw new Error(`Unsupported GOOGLE_DRIVE_AUTH: ${driveAuth}`)
  }

  const client = new GoogleServiceAccountClient({
    clientEmail: required('GOOGLE_SERVICE_ACCOUNT_EMAIL'),
    privateKey: required('GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY'),
    scopes: driveAuth === 'oauth'
      ? ['https://www.googleapis.com/auth/spreadsheets']
      : ['https://www.googleapis.com/auth/spreadsheets', 'https://www.googleapis.com/auth/drive'],
  })

  let driveClient: GoogleApiClient = client
  let driveFolderId: string | undefined
  let createDriveFolderIfMissing = false
  if (driveAuth === 'oauth') {
    driveClient = new GoogleOAuthRefreshTokenClient({
      clientId: required('GOOGLE_OAUTH_CLIENT_ID'),
      clientSecret: required('GOOGLE_OAUTH_CLIENT_SECRET'),
      refreshToken: required('GOOGLE_OAUTH_REFRESH_TOKEN'),
    })
    createDriveFolderIfMissing = true
  } else if (driveAuth === 'service_account') {
    driveFolderId = required('GOOGLE_DRIVE_FOLDER_ID')
  }

  return new GoogleStorageProvider(
    required('GOOGLE_SHEETS_SPREADSHEET_ID'),
    env.GOOGLE_SHEETS_TAB?.trim() || 'AppData',
    client,
    driveFolderId,
    driveClient,
    createDriveFolderIfMissing,
  )
}

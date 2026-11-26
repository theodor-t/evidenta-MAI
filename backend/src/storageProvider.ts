import { GoogleServiceAccountClient } from './googleApi.js'
import { GoogleDriveRepository, MAX_STORED_FILE_SIZE, type GoogleDriveStorage, type StoredFile } from './googleDriveRepository.js'
import { GoogleSheetsRepository } from './googleSheetsRepository.js'
import { MemoryRepository, type Repository } from './storage.js'

export interface StorageProvider {
  repository<T extends { id: string }>(collection: string): Repository<T>
  files: GoogleDriveStorage
}

export class MemoryFileStorage implements GoogleDriveStorage {
  private readonly values = new Map<string, Uint8Array>()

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
    driveFolderId: string,
  ) {
    this.files = new GoogleDriveRepository(driveFolderId, client)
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

  const client = new GoogleServiceAccountClient({
    clientEmail: required('GOOGLE_SERVICE_ACCOUNT_EMAIL'),
    privateKey: required('GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY'),
  })

  return new GoogleStorageProvider(
    required('GOOGLE_SHEETS_SPREADSHEET_ID'),
    env.GOOGLE_SHEETS_TAB?.trim() || 'AppData',
    client,
    required('GOOGLE_DRIVE_FOLDER_ID'),
  )
}

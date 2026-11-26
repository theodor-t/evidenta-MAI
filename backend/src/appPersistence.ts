import { createHash, randomUUID } from 'node:crypto'
import type { GoogleDriveStorage, StoredFile } from './googleDriveRepository.js'
import type { Repository } from './storage.js'

type StateRecord = Record<string, unknown> & { id: string }

export interface StateCollection {
  name: string
  read(): StateRecord[]
  replace(values: StateRecord[]): void
  onDelete?(value: StateRecord): Promise<void>
}

interface AssetReference {
  $drive: string
  mimeType: string
  parentFolderId?: string
}

const assetFields = new Set(['content', 'imageData', 'screenshotData', 'logoUrl'])

export class AppPersistence {
  private readonly repositories = new Map<string, Repository<StateRecord>>()
  private readonly baseline = new Map<string, Map<string, StateRecord>>()
  private readonly assetIds = new Map<string, string>()
  private readonly assetHashes = new Map<string, string>()
  private readonly assetParents = new Map<string, string | undefined>()

  constructor(
    private readonly collections: StateCollection[],
    private readonly repositoryFor: (collection: string) => Repository<StateRecord>,
    private readonly files: GoogleDriveStorage,
  ) {
    for (const collection of collections) {
      if (!/^[A-Za-z0-9_-]+$/.test(collection.name)) throw new Error('Invalid state collection name')
      this.repositories.set(collection.name, repositoryFor(collection.name))
    }
  }

  async load(): Promise<boolean> {
    const loaded = await Promise.all(this.collections.map(async (collection) => ({
      name: collection.name,
      rows: await this.repositories.get(collection.name)!.list(),
    })))
    const storedCollections = new Map(loaded.map(({ name, rows }) => [name, rows]))
    const hasRows = loaded.some(({ rows }) => rows.length > 0)
    if (!hasRows) return false

    for (const collection of this.collections) {
      const rows = storedCollections.get(collection.name) || []
      const hydrated = await Promise.all(rows.map((row) => this.hydrate(collection.name, row)))
      collection.replace(hydrated)
      this.baseline.set(collection.name, new Map(rows.map((row) => [row.id, structuredClone(row)])))
    }
    return true
  }

  async refreshCollection(name: string, filters: Record<string, unknown>): Promise<void> {
    const collection = this.collections.find((item) => item.name === name)
    const repository = this.repositories.get(name)
    if (!collection || !repository) throw new Error(`Unknown state collection: ${name}`)

    repository.invalidateCache?.()
    const rows = await repository.list(filters)
    const matches = (value: StateRecord) =>
      Object.entries(filters).every(([key, expected]) => value[key] === expected)
    const current = collection.read().filter((value) => !matches(value))
    const hydrated = await Promise.all(rows.map((row) => this.hydrate(name, row)))
    collection.replace([...current, ...hydrated])

    const baseline = this.baseline.get(name) || new Map<string, StateRecord>()
    for (const [id, value] of baseline) {
      if (matches(value)) baseline.delete(id)
    }
    for (const row of rows) baseline.set(row.id, structuredClone(row))
    this.baseline.set(name, baseline)
  }

  async flush(): Promise<void> {
    for (const collection of this.collections) {
      const repository = this.repositories.get(collection.name)!
      const previous = this.baseline.get(collection.name) || new Map<string, StateRecord>()
      const current = new Map<string, StateRecord>()

      for (const value of collection.read()) {
        if (!value || typeof value.id !== 'string' || !value.id) throw new Error(`Invalid record in ${collection.name}`)
        const stored = await this.externalize(collection.name, value)
        current.set(stored.id, stored)
        const old = previous.get(stored.id)
        if (!old) await repository.create(stored)
        else if (JSON.stringify(old) !== JSON.stringify(stored)) {
          if (!await repository.update(stored.id, stored)) throw new Error(`Could not update ${collection.name} record`)
          await this.removeStaleAssets(collection.name, stored.id, old, stored)
        }
      }

      for (const id of previous.keys()) {
        if (!current.has(id)) {
          const old = previous.get(id)!
          await this.removeStaleAssets(collection.name, id, old)
          await collection.onDelete?.(old)
          if (!await repository.delete(id)) throw new Error(`Could not delete ${collection.name} record`)
        }
      }
      this.baseline.set(collection.name, current)
    }
  }

  private async externalize(collection: string, value: StateRecord): Promise<StateRecord> {
    const stored = structuredClone(value) as StateRecord
    await this.walk(stored, async (parent, key, fieldPath) => {
      const input = parent[key]
      if (typeof input !== 'string' || !assetFields.has(key)) return
      const match = /^data:([^;,]+);base64,([A-Za-z0-9+/]*={0,2})$/.exec(input)
      if (!match) return

      const bytes = Buffer.from(match[2], 'base64')
      const hash = createHash('sha256').update(bytes).digest('hex')
      const assetKey = `${collection}:${value.id}:${fieldPath}`
      const parentFolderId = typeof value.driveFolderId === 'string' ? value.driveFolderId : undefined
      let storageId = this.assetIds.get(assetKey)
      const hadStoredFile = Boolean(storageId)
      const previousParentFolderId = this.assetParents.get(assetKey)
      if (!storageId || this.assetHashes.get(assetKey) !== hash) {
        const file: StoredFile = {
          id: randomUUID(),
          parentFolderId,
          name: `${collection}-${value.id}-${key}`,
          ownerId: typeof value.ownerId === 'string' ? value.ownerId : 'system',
          sectorId: typeof value.sector === 'string' ? value.sector : 'global',
          mimeType: match[1],
          size: bytes.byteLength,
        }
        const saved = storageId
          ? await this.files.replace(storageId, file, bytes)
          : await this.files.upload(file, bytes)
        storageId = saved.storageId
        if (!storageId) throw new Error('Google Drive did not return a file ID')
        if (hadStoredFile && this.assetParents.has(assetKey) && previousParentFolderId !== parentFolderId) {
          await this.files.move(storageId, parentFolderId)
        }
        this.assetIds.set(assetKey, storageId)
        this.assetHashes.set(assetKey, hash)
        this.assetParents.set(assetKey, parentFolderId)
      } else if (this.assetParents.has(assetKey) && this.assetParents.get(assetKey) !== parentFolderId) {
        await this.files.move(storageId, parentFolderId)
        this.assetParents.set(assetKey, parentFolderId)
      }
      parent[key] = {
        $drive: storageId,
        mimeType: match[1],
        ...(parentFolderId ? { parentFolderId } : {}),
      } satisfies AssetReference
    })
    return stored
  }

  private async hydrate(collection: string, value: StateRecord): Promise<StateRecord> {
    const result = structuredClone(value)
    await this.walk(result, async (parent, key, fieldPath) => {
      const reference = parent[key]
      if (!reference || typeof reference !== 'object' || !('$drive' in reference)) return
      const asset = reference as AssetReference
      if (typeof asset.$drive !== 'string' || typeof asset.mimeType !== 'string') {
        throw new Error(`Invalid Drive reference in ${collection}`)
      }
      const bytes = await this.files.download(asset.$drive)
      const assetKey = `${collection}:${value.id}:${fieldPath}`
      this.assetIds.set(assetKey, asset.$drive)
      this.assetHashes.set(assetKey, createHash('sha256').update(bytes).digest('hex'))
      this.assetParents.set(assetKey, asset.parentFolderId)
      parent[key] = `data:${asset.mimeType};base64,${Buffer.from(bytes).toString('base64')}`
    })
    return result
  }

  private async removeStaleAssets(
    collection: string,
    recordId: string,
    previous: StateRecord,
    next?: StateRecord,
  ): Promise<void> {
    const retained = new Set<string>()
    if (next) {
      await this.walk(structuredClone(next), async (_parent, _key, _path) => {
        const reference = _parent[_key]
        if (reference && typeof reference === 'object' && '$drive' in reference) {
          const storageId = (reference as AssetReference).$drive
          if (typeof storageId === 'string') retained.add(storageId)
        }
      })
    }

    await this.walk(structuredClone(previous), async (parent, key, fieldPath) => {
      const reference = parent[key]
      if (!reference || typeof reference !== 'object' || !('$drive' in reference)) return
      const asset = reference as AssetReference
      if (typeof asset.$drive !== 'string' || retained.has(asset.$drive)) return
      await this.files.remove(asset.$drive)
      const assetKey = `${collection}:${recordId}:${fieldPath}`
      this.assetIds.delete(assetKey)
      this.assetHashes.delete(assetKey)
      this.assetParents.delete(assetKey)
    })

    if (!next) {
      const assetPrefix = `${collection}:${recordId}:`
      for (const assetKey of this.assetIds.keys()) {
        if (assetKey.startsWith(assetPrefix)) {
          this.assetIds.delete(assetKey)
          this.assetHashes.delete(assetKey)
          this.assetParents.delete(assetKey)
        }
      }
    }
  }

  private async walk(
    value: Record<string, unknown>,
    visit: (parent: Record<string, unknown>, key: string, path: string) => Promise<void>,
    parentPath = '',
  ): Promise<void> {
    for (const [key, child] of Object.entries(value)) {
      const path = parentPath ? `${parentPath}.${key}` : key
      await visit(value, key, path)
      const updated = value[key]
      if (updated && typeof updated === 'object' && !Array.isArray(updated)) {
        await this.walk(updated as Record<string, unknown>, visit, path)
      } else if (Array.isArray(updated)) {
        for (let index = 0; index < updated.length; index += 1) {
          const item = updated[index]
          if (item && typeof item === 'object' && !Array.isArray(item)) {
            await this.walk(item as Record<string, unknown>, visit, `${path}.${index}`)
          }
        }
      }
    }
  }
}

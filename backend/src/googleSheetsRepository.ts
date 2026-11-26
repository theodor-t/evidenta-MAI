import type { Repository } from './storage.js'
import { googleApiError, type GoogleApiClient } from './googleApi.js'

export class GoogleSheetsRepository<T extends { id: string }> implements Repository<T> {
  private readonly baseUrl: string
  private readonly sheetName: string
  private readonly initializationKey: string

  constructor(
    private readonly spreadsheetId: string,
    private readonly collection: string,
    private readonly client: GoogleApiClient,
    sheetName = 'AppData',
  ) {
    if (!spreadsheetId.trim()) throw new Error('Google Sheets spreadsheet ID is required')
    if (!/^[A-Za-z0-9_-]+$/.test(collection)) throw new Error('Invalid Google Sheets collection name')
    if (!sheetName.trim()) throw new Error('Google Sheets tab name is required')
    this.baseUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}`
    this.sheetName = sheetName
    this.initializationKey = `${spreadsheetId}:${sheetName}`
  }

  async list(filters: Record<string, unknown> = {}): Promise<T[]> {
    const values = await this.readCollection()
    return values.filter((value) =>
      Object.entries(filters).every(([key, expected]) => value[key as keyof T] === expected))
  }

  invalidateCache(): void {
    sheetValueCache.delete(this.initializationKey)
  }

  async getById(id: string): Promise<T | null> {
    const values = await this.readCollection()
    return values.find((value) => value.id === id) || null
  }

  async create(value: T): Promise<T> {
    if (await this.getById(value.id)) throw new Error(`Record ${value.id} already exists in ${this.collection}`)
    await this.appendEvent(value.id, 'UPSERT', value)
    return value
  }

  async update(id: string, value: Partial<T>): Promise<T | null> {
    const current = await this.getById(id)
    if (!current) return null
    const updated = { ...current, ...value, id } as T
    await this.appendEvent(id, 'UPSERT', updated)
    return updated
  }

  async delete(id: string): Promise<boolean> {
    if (!await this.getById(id)) return false
    await this.appendEvent(id, 'DELETE')
    return true
  }

  private async readCollection(): Promise<T[]> {
    await this.ensureSheet()
    const rows = await this.readSheetValues()
    const current = new Map<string, T>()

    for (const row of rows.slice(1)) {
      if (String(row[0] || '') !== this.collection) continue
      const id = String(row[1] || '')
      const operation = String(row[2] || '')
      if (!id || (operation !== 'UPSERT' && operation !== 'DELETE')) {
        throw new Error(`Invalid event row in Google Sheets collection ${this.collection}`)
      }
      if (operation === 'DELETE') {
        current.delete(id)
        continue
      }

      const payload = String(row[3] || '')
      let value: T
      try {
        value = JSON.parse(payload) as T
      } catch {
        throw new Error(`Invalid JSON for ${this.collection} record ${id} in Google Sheets`)
      }
      if (!value || value.id !== id) {
        throw new Error(`Mismatched ID for ${this.collection} record ${id} in Google Sheets`)
      }
      current.set(id, value)
    }

    return [...current.values()]
  }

  private async readSheetValues(): Promise<unknown[][]> {
    const cached = sheetValueCache.get(this.initializationKey)
    if (cached?.values && cached.expiresAt > Date.now()) return cached.values
    if (cached?.pending) return cached.pending

    const range = encodeURIComponent(`${this.quoteSheetName()}!A:E`)
    const pending = (async () => {
      const response = await this.client.request(`${this.baseUrl}/values/${range}`)
      if (!response.ok) throw await googleApiError(response, 'Google Sheets read')
      const body = await response.json() as { values?: unknown[][] }
      const values = body.values || []
      sheetValueCache.set(this.initializationKey, {
        values,
        expiresAt: Date.now() + 1_000,
      })
      return values
    })()
    sheetValueCache.set(this.initializationKey, { pending, expiresAt: 0 })

    try {
      return await pending
    } catch (error) {
      sheetValueCache.delete(this.initializationKey)
      throw error
    }
  }

  private async appendEvent(id: string, operation: 'UPSERT' | 'DELETE', value?: T): Promise<void> {
    await this.ensureSheet()
    const payload = value ? JSON.stringify(value) : ''
    if (payload.length > 49_000) {
      throw new Error('Google Sheets record exceeds the cell limit; store large file content in Google Drive')
    }

    const range = encodeURIComponent(`${this.quoteSheetName()}!A:E`)
    const url = `${this.baseUrl}/values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`
    const response = await this.client.request(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        values: [[this.collection, id, operation, payload, new Date().toISOString()]],
      }),
    })
    if (!response.ok) throw await googleApiError(response, 'Google Sheets write')
    const cached = sheetValueCache.get(this.initializationKey)
    if (cached?.values) {
      sheetValueCache.set(this.initializationKey, {
        values: [...cached.values, [this.collection, id, operation, payload, new Date().toISOString()]],
        expiresAt: Date.now() + 1_000,
      })
    }
  }

  private async ensureSheet(): Promise<void> {
    const existing = initializationPromises.get(this.initializationKey)
    if (existing) return existing

    const initialization = this.initializeSheet()
    initializationPromises.set(this.initializationKey, initialization)
    try {
      await initialization
    } catch (error) {
      initializationPromises.delete(this.initializationKey)
      throw error
    }
  }

  private async initializeSheet(): Promise<void> {
    const metadataResponse = await this.client.request(`${this.baseUrl}?fields=sheets.properties(title)`)
    if (!metadataResponse.ok) throw await googleApiError(metadataResponse, 'Google Sheets metadata read')
    const metadata = await metadataResponse.json() as {
      sheets?: Array<{ properties?: { title?: string } }>
    }
    const hasSheet = metadata.sheets?.some((sheet) => sheet.properties?.title === this.sheetName)

    if (!hasSheet) {
      const addSheetResponse = await this.client.request(`${this.baseUrl}:batchUpdate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requests: [{ addSheet: { properties: { title: this.sheetName } } }] }),
      })
      if (!addSheetResponse.ok) throw await googleApiError(addSheetResponse, 'Google Sheets tab creation')
    }

    const headerRange = encodeURIComponent(`${this.quoteSheetName()}!A1:E1`)
    const headerResponse = await this.client.request(`${this.baseUrl}/values/${headerRange}`)
    if (!headerResponse.ok) throw await googleApiError(headerResponse, 'Google Sheets header read')
    const headerBody = await headerResponse.json() as { values?: unknown[][] }
    const expectedHeader = ['collection', 'id', 'operation', 'payload', 'updatedAt']
    const actualHeader = headerBody.values?.[0]

    if (!actualHeader || actualHeader.length === 0) {
      const writeHeader = await this.client.request(
        `${this.baseUrl}/values/${headerRange}?valueInputOption=RAW`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ values: [expectedHeader] }),
        },
      )
      if (!writeHeader.ok) throw await googleApiError(writeHeader, 'Google Sheets header creation')
      return
    }
    if (expectedHeader.some((value, index) => actualHeader[index] !== value)) {
      throw new Error(`Google Sheets tab ${this.sheetName} has an unexpected schema`)
    }
  }

  private quoteSheetName(): string {
    return `'${this.sheetName.replace(/'/g, "''")}'`
  }
}

const initializationPromises = new Map<string, Promise<void>>()
const sheetValueCache = new Map<string, {
  values?: unknown[][]
  pending?: Promise<unknown[][]>
  expiresAt: number
}>()

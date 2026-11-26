import type { Repository } from './storage.js'

export class GoogleSheetsRepository<T extends { id: string }> implements Repository<T> {
  constructor(_spreadsheetId: string) {}
  async list(): Promise<T[]> { return [] }
  async getById(): Promise<T | null> { return null }
  async create(value: T): Promise<T> { return value }
  async update(id: string, value: Partial<T>): Promise<T | null> { return { id, ...value } as T }
  async delete(): Promise<boolean> { return true }
}

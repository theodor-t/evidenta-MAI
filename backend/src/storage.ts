export interface Repository<T extends { id: string }> {
  list(filters?: Record<string, unknown>): Promise<T[]>
  getById(id: string): Promise<T | null>
  create(value: T): Promise<T>
  update(id: string, value: Partial<T>): Promise<T | null>
  delete(id: string): Promise<boolean>
  invalidateCache?(): void
}

export class MemoryRepository<T extends { id: string }> implements Repository<T> {
  private readonly values = new Map<string, T>()

  constructor(initialValues: readonly T[] = []) {
    for (const value of initialValues) {
      if (this.values.has(value.id)) throw new Error(`Duplicate record ID: ${value.id}`)
      this.values.set(value.id, structuredClone(value))
    }
  }

  async list(filters: Record<string, unknown> = {}): Promise<T[]> {
    return [...this.values.values()]
      .filter((value) => Object.entries(filters).every(([key, expected]) => value[key as keyof T] === expected))
      .map((value) => structuredClone(value))
  }

  async getById(id: string): Promise<T | null> {
    const value = this.values.get(id)
    return value ? structuredClone(value) : null
  }

  async create(value: T): Promise<T> {
    if (this.values.has(value.id)) throw new Error(`Record ${value.id} already exists`)
    this.values.set(value.id, structuredClone(value))
    return structuredClone(value)
  }

  async update(id: string, value: Partial<T>): Promise<T | null> {
    const current = this.values.get(id)
    if (!current) return null
    const updated = { ...current, ...value, id }
    this.values.set(id, structuredClone(updated))
    return structuredClone(updated)
  }

  async delete(id: string): Promise<boolean> {
    return this.values.delete(id)
  }
}

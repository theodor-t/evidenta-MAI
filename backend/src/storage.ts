export interface Repository<T> {
  list(filters?: Record<string, unknown>): Promise<T[]>
  getById(id: string): Promise<T | null>
  create(value: T): Promise<T>
  update(id: string, value: Partial<T>): Promise<T | null>
  delete(id: string): Promise<boolean>
}

export type Role = 'SUPER_ADMIN' | 'SECTOR_CHIEF' | 'USER'

export interface AuthenticatedUser {
  id: string
  name: string
  role: Role
  sectorId: string | null
  sectorIds: string[]
}

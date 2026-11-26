import type { AuthenticatedUser } from './types.js'

export type Resource = 'records' | 'files' | 'users' | 'audit' | 'statistics' | 'settings'
export type Action = 'create' | 'read' | 'update' | 'delete' | 'manage'

export function can(user: AuthenticatedUser, resource: Resource, action: Action): boolean {
  if (user.role === 'SUPER_ADMIN') return true
  if (resource === 'users' || resource === 'audit' || resource === 'settings') return false
  if (resource === 'statistics') return user.role === 'SECTOR_CHIEF' || action === 'read'
  if (user.role === 'SECTOR_CHIEF') return action !== 'delete'
  if (user.role === 'USER') {
    if (resource === 'records' || resource === 'files') return action !== 'manage'
  }
  return false
}

export function canAccessSector(user: AuthenticatedUser, sectorId: string): boolean {
  if (user.role === 'SUPER_ADMIN') return true
  if (user.role === 'SECTOR_CHIEF') return user.sectorIds.includes(sectorId)
  return user.sectorId === sectorId
}

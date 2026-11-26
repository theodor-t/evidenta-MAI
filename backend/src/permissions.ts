import type { AuthenticatedUser } from './types.js'

export type Resource = 'records' | 'files' | 'users' | 'audit' | 'statistics' | 'settings'
export type Action = 'create' | 'read' | 'update' | 'delete' | 'manage'
export type EditableRole = 'SECTOR_CHIEF' | 'USER'
export type EditableResource = 'records' | 'files' | 'statistics'
export type PermissionMatrix = Record<EditableRole, Record<EditableResource, Record<Action, boolean>>>

const rolePermissions: PermissionMatrix = {
  SECTOR_CHIEF: {
    records: { create: true, read: true, update: true, delete: false, manage: false },
    files: { create: true, read: true, update: true, delete: false, manage: false },
    statistics: { create: false, read: true, update: false, delete: false, manage: false },
  },
  USER: {
    records: { create: true, read: true, update: true, delete: true, manage: false },
    files: { create: true, read: true, update: true, delete: true, manage: false },
    statistics: { create: false, read: true, update: false, delete: false, manage: false },
  },
}

export function getPermissionMatrix(): PermissionMatrix {
  return {
    SECTOR_CHIEF: {
      records: { ...rolePermissions.SECTOR_CHIEF.records },
      files: { ...rolePermissions.SECTOR_CHIEF.files },
      statistics: { ...rolePermissions.SECTOR_CHIEF.statistics },
    },
    USER: {
      records: { ...rolePermissions.USER.records },
      files: { ...rolePermissions.USER.files },
      statistics: { ...rolePermissions.USER.statistics },
    },
  }
}

export function setPermissionMatrix(next: PermissionMatrix) {
  for (const role of ['SECTOR_CHIEF', 'USER'] as const) {
    for (const resource of ['records', 'files', 'statistics'] as const) {
      Object.assign(rolePermissions[role][resource], next[role][resource])
    }
  }
}

export function can(user: AuthenticatedUser, resource: Resource, action: Action): boolean {
  if (user.role === 'SUPER_ADMIN') return true
  if (resource === 'users' || resource === 'audit' || resource === 'settings') return false
  return rolePermissions[user.role][resource][action]
}

export function canAccessSector(user: AuthenticatedUser, sectorId: string): boolean {
  if (user.role === 'SUPER_ADMIN') return true
  if (user.role === 'SECTOR_CHIEF') return user.sectorIds.includes(sectorId)
  return user.sectorId === sectorId
}

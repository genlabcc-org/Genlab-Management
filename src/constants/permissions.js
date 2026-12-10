import { NAV_ITEMS } from './navigation.js'

export const MODULE_GROUPS = NAV_ITEMS.map((group) => ({
  id: group.id,
  label: group.label,
  icon: group.icon,
  items: (group.children || []).map((child) => ({
    id: child.id,
    label: child.label,
    path: child.path,
  })),
}))

export const ALL_PERMISSION_IDS = MODULE_GROUPS.flatMap((g) => g.items.map((item) => item.id))

export function getGroupItemIds(groupId) {
  return MODULE_GROUPS.find((g) => g.id === groupId)?.items.map((i) => i.id) || []
}

export const ACCESS_PRESETS = [
  {
    id: 'full',
    label: 'Full access',
    ids: () => [...ALL_PERMISSION_IDS],
  },
  {
    id: 'people',
    label: 'People (HRM) only',
    ids: () => ['home-dashboard', ...getGroupItemIds('people')],
  },
  {
    id: 'finance',
    label: 'Finance only',
    ids: () => ['home-dashboard', ...getGroupItemIds('finance')],
  },
  {
    id: 'sales',
    label: 'Sales & Clients only',
    ids: () => ['home-dashboard', ...getGroupItemIds('sales-clients')],
  },
  {
    id: 'projects',
    label: 'Projects only',
    ids: () => ['home-dashboard', ...getGroupItemIds('projects-work')],
  },
]

export const PERMISSIONS_VERSION = 2

/** Filters out permission IDs for removed routes while keeping active permissions intact. */
export function normalizePermissions(permissions) {
  if (!Array.isArray(permissions)) return permissions
  return permissions.filter((id) => ALL_PERMISSION_IDS.includes(id))
}

/**
 * Resolves the effective permission ID array for editing in the UI.
 * - `null` / `undefined` on an admin means full access (all IDs checked).
 * - `null` / `undefined` on an employee means no admin modules yet (`[]`).
 */
export function resolvePermissionIds(permissions, accountRole) {
  if (Array.isArray(permissions)) return normalizePermissions(permissions)
  return accountRole === 'admin' ? [...ALL_PERMISSION_IDS] : []
}

/** Short label for the Users & Roles table column. */
export function summarizePermissions(permissions, accountRole) {
  if (!Array.isArray(permissions)) {
    return accountRole === 'admin' ? 'Full access' : 'Employee portal'
  }
  const set = new Set(normalizePermissions(permissions))
  if (set.size === 0) {
    return accountRole === 'admin' ? 'No modules' : 'Employee portal'
  }
  if (ALL_PERMISSION_IDS.every((id) => set.has(id))) {
    return 'Full access'
  }

  const activeGroups = MODULE_GROUPS.filter(
    (g) => g.id !== 'home' && g.items.some((item) => set.has(item.id)),
  )
  if (activeGroups.length === 1) {
    return activeGroups[0].label
  }
  if (activeGroups.length > 1) {
    return `${activeGroups.length} modules (${set.size})`
  }
  return `${set.size} ${set.size === 1 ? 'page' : 'pages'}`
}

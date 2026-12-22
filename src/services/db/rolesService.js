import { supabase } from '../supabase.js'
import { logActivity } from './activityLogsService.js'
import { normalizePermissions } from '../../constants/permissions.js'
import {
  TABLES,
  assertOk,
  createdStamp,
  notifyTable,
  patchRow,
  subscribeTable,
} from './supabaseDb.js'

export const ROLE_OWNER_UID = '__role__'
const ROLE_ID_PREFIX = 'role_'

export function isRoleRow(row) {
  if (!row) return false
  return (
    row.kind === 'role' ||
    row.owner_uid === ROLE_OWNER_UID ||
    row.ownerUid === ROLE_OWNER_UID ||
    String(row.id || '').startsWith(ROLE_ID_PREFIX)
  )
}

function normalizeRole(row) {
  if (!isRoleRow(row)) return null
  const orgScope = row.organizationScope === 'selected' ? 'selected' : 'all'
  const orgIds = Array.isArray(row.organizationIds)
    ? [...new Set(row.organizationIds.map((v) => String(v || '').trim()).filter(Boolean))]
    : []
  return {
    id: row.id,
    kind: 'role',
    name: String(row.name || '').trim(),
    description: String(row.description || '').trim(),
    permissions: Array.isArray(row.permissions) ? normalizePermissions(row.permissions) : [],
    organizationScope: orgScope,
    organizationIds: orgScope === 'selected' ? orgIds : [],
    createdByName: String(row.createdByName || '').trim(),
    createdByEmail: String(row.createdByEmail || '').trim(),
    createdAt: Number(row.createdAt || 0),
    updatedAt: Number(row.updatedAt || 0),
  }
}

export function subscribeRoles(onData, onError) {
  return subscribeTable(TABLES.tasks, {
    filter: { column: 'owner_uid', value: ROLE_OWNER_UID },
    onData: (rows) => {
      const list = rows
        .map(normalizeRole)
        .filter(Boolean)
        .sort((a, b) => a.name.localeCompare(b.name))
      onData(list)
    },
    onError,
  })
}

export async function createRole(data) {
  const id = `${ROLE_ID_PREFIX}${crypto.randomUUID()}`
  const nowIso = new Date().toISOString()
  const name = String(data.name || '').trim()
  const permissions = Array.isArray(data.permissions)
    ? normalizePermissions(data.permissions)
    : []
  const organizationScope = data.organizationScope === 'selected' ? 'selected' : 'all'
  const organizationIds =
    organizationScope === 'selected' && Array.isArray(data.organizationIds)
      ? [...new Set(data.organizationIds.map((v) => String(v || '').trim()).filter(Boolean))]
      : []
  const payload = {
    kind: 'role',
    ownerUid: ROLE_OWNER_UID,
    name,
    description: String(data.description || '').trim(),
    permissions,
    organizationScope,
    organizationIds,
    createdByName: String(data.createdByName || 'Admin').trim(),
    createdByEmail: String(data.createdByEmail || '').trim(),
    ...createdStamp(),
  }

  assertOk(
    await supabase.from(TABLES.tasks).insert({
      id,
      owner_uid: ROLE_OWNER_UID,
      data: payload,
      created_at: nowIso,
      updated_at: nowIso,
    }),
  )

  notifyTable(TABLES.tasks)
  logActivity({
    action: 'Created role',
    module: 'Users & Roles',
    target: name,
    details: `${permissions.length} ${permissions.length === 1 ? 'page' : 'pages'} enabled`,
    tone: 'success',
  })
  return { ...payload, id }
}

export async function updateRole(id, patch) {
  const nextScope =
    patch.organizationScope !== undefined
      ? patch.organizationScope === 'selected'
        ? 'selected'
        : 'all'
      : undefined
  const cleanPatch = {
    ...(patch.name !== undefined ? { name: String(patch.name || '').trim() } : {}),
    ...(patch.description !== undefined
      ? { description: String(patch.description || '').trim() }
      : {}),
    ...(Array.isArray(patch.permissions)
      ? { permissions: normalizePermissions(patch.permissions) }
      : {}),
    ...(nextScope !== undefined
      ? {
          organizationScope: nextScope,
          organizationIds:
            nextScope === 'selected' && Array.isArray(patch.organizationIds)
              ? [...new Set(patch.organizationIds.map((v) => String(v || '').trim()).filter(Boolean))]
              : [],
        }
      : {}),
  }

  const updated = await patchRow(TABLES.tasks, id, cleanPatch)
  logActivity({
    action: 'Updated role',
    module: 'Users & Roles',
    target: cleanPatch.name || updated?.name || id,
    details: Array.isArray(cleanPatch.permissions)
      ? `${cleanPatch.permissions.length} ${cleanPatch.permissions.length === 1 ? 'page' : 'pages'} enabled`
      : '',
  })
  return updated
}

export async function deleteRole(id, name = '') {
  assertOk(await supabase.from(TABLES.tasks).delete().eq('id', id))
  notifyTable(TABLES.tasks)
  logActivity({
    action: 'Deleted role',
    module: 'Users & Roles',
    target: name || id,
    tone: 'danger',
  })
}

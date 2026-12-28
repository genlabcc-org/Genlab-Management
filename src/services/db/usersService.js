import { authenticatedPost } from '../authenticatedPost.js'
import { auth } from '../firebase.js'
import { logActivity } from './activityLogsService.js'
import { clearUserRoleAssignment, saveUserRoleAssignment } from './rolesService.js'
import { TABLES, notifyTable, subscribeTable } from './supabaseDb.js'

export function subscribeUsers(onData, onError) {
  return subscribeTable(TABLES.users, { onData, onError })
}

export function subscribeUserRole(userId, onRole) {
  if (!userId) return () => {}
  return subscribeTable(TABLES.users, {
    filter: { column: 'id', value: userId },
    onData: (rows) => {
      const role = rows[0]?.role
      onRole(role === 'admin' ? 'admin' : 'employee', rows[0]?.permissions)
    },
  })
}

async function accountRequest(body) {
  const result = await authenticatedPost('/api/users', body)
  notifyTable(TABLES.users)
  return result
}

export async function verifyPortalAccess(user, portal = 'employee') {
  if (!user?.id) return { allowed: false, error: 'Sign in again.' }
  try {
    const { refreshToken, ...access } = await accountRequest({ action: 'login', portal })
    // The first sign-in adds a database role to the account; a new token is needed to carry it.
    if (refreshToken) await auth.currentUser?.getIdToken(true)
    return access
  } catch (error) {
    return { allowed: false, error: error.message }
  }
}

export async function addAdminUser({ name, email }) {
  await accountRequest({ action: 'invite', name, email })
  logActivity({
    action: 'Added admin',
    module: 'Users & Roles',
    target: name,
    details: email,
    tone: 'success',
  })
}

export async function deleteAdminUser({ userId, name, email }) {
  await accountRequest({ action: 'delete', id: userId })
  await clearUserRoleAssignment({ userId, email }).catch(() => {})
  logActivity({
    action: 'Removed admin',
    module: 'Users & Roles',
    target: name,
    details: email,
    tone: 'danger',
  })
}

export async function updateUserRole({ userId, employeeId, name, email }, role) {
  await accountRequest({ action: 'role', id: userId, employeeId, email, role })
  if (role === 'employee') {
    await clearUserRoleAssignment({ userId, email }).catch(() => {})
  }
  logActivity({
    action: 'Changed user role',
    module: 'Users & Roles',
    target: name,
    details: `Role set to ${role === 'admin' ? 'Admin' : 'Employee'}`,
  })
}

export async function updateUserPermissions(
  { userId, name, email = '' },
  permissions,
  { organizationScope = 'all', organizationIds = [], customRoleId = '', customRoleName = '' } = {},
) {
  const scope = organizationScope === 'selected' ? 'selected' : 'all'
  const orgIds =
    scope === 'selected' && Array.isArray(organizationIds)
      ? [...new Set(organizationIds.map((v) => String(v || '').trim()).filter(Boolean))]
      : []
  const roleId = String(customRoleId || '').trim()
  const roleName = roleId ? String(customRoleName || '').trim() : ''
  await accountRequest({
    action: 'permissions',
    id: userId,
    permissions,
    organizationScope: scope,
    organizationIds: orgIds,
    customRoleId: roleId,
    customRoleName: roleName,
  })
  await saveUserRoleAssignment({
    userId,
    email,
    customRoleId: roleId,
    customRoleName: roleName,
    organizationScope: scope,
    organizationIds: orgIds,
  })
  logActivity({
    action: roleName ? 'Assigned role' : 'Updated module access',
    module: 'Users & Roles',
    target: name,
    details: roleName
      ? `${roleName} (${permissions.length} pages · ${
          scope === 'selected' ? `${orgIds.length} org${orgIds.length === 1 ? '' : 's'}` : 'All orgs'
        })`
      : `${permissions.length} pages · ${
          scope === 'selected' ? `${orgIds.length} org${orgIds.length === 1 ? '' : 's'}` : 'All orgs'
        }`,
  })
}

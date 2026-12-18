import { authenticatedPost } from '../authenticatedPost.js'
import { logActivity } from './activityLogsService.js'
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
    return await accountRequest({ action: 'login', portal })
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
  logActivity({
    action: 'Changed user role',
    module: 'Users & Roles',
    target: name,
    details: `Role set to ${role === 'admin' ? 'Admin' : 'Employee'}`,
  })
}

export async function updateUserPermissions({ userId, name }, permissions) {
  await accountRequest({ action: 'permissions', id: userId, permissions })
  logActivity({
    action: 'Updated module access',
    module: 'Users & Roles',
    target: name,
    details: `${permissions.length} pages enabled`,
  })
}

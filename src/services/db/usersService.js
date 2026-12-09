import { supabase } from '../supabase.js'
import { PERMISSIONS_VERSION } from '../../constants/permissions.js'
import { logActivity } from './activityLogsService.js'
import { TABLES, assertOk, notifyTable, subscribeTable } from './supabaseDb.js'

export function subscribeUsers(onData, onError) {
  return subscribeTable(TABLES.users, { onData, onError })
}

export function subscribeUserRole(userId, onRole) {
  if (!userId) return () => {}
  return subscribeTable(TABLES.users, {
    filter: { column: 'id', value: userId },
    onData: (rows) => {
      const role = rows[0]?.role
      if (role === 'admin' || role === 'employee') onRole(role)
    },
  })
}

/**
 * Checks whether a signed-in Firebase user is authorized for the requested login portal:
 *  - 'employee' portal: user's email MUST match an organization email in `public.employees`.
 *  - 'admin' portal: user MUST have admin role in `public.users` or `public.employees` (`accessRole`).
 *
 * Returns { allowed, portal, accountRole, error } without mutating stored privileges.
 */
export async function verifyPortalAccess(user, requestedPortal = 'employee') {
  const portal = requestedPortal === 'admin' ? 'admin' : 'employee'
  const emailLower = String(user?.email || '').trim().toLowerCase()

  const [{ data: existingUserRow }, { data: emailUserRows }, { data: empRow }] = await Promise.all([
    user?.id
      ? supabase.from(TABLES.users).select('data').eq('id', user.id).maybeSingle()
      : Promise.resolve({ data: null }),
    emailLower
      ? supabase.from(TABLES.users).select('id, data').ilike('data->>email', emailLower)
      : Promise.resolve({ data: [] }),
    emailLower
      ? supabase.from(TABLES.employees).select('id, email, data').eq('email', emailLower).maybeSingle()
      : Promise.resolve({ data: null }),
  ])

  const existingUser = existingUserRow?.data || null
  const matchedEmailAdmin = (emailUserRows || []).some((row) => row?.data?.role === 'admin')
  const isEmployee = Boolean(empRow)
  const isOffboarded = empRow?.data?.status === 'Inactive'
  const isAdmin =
    existingUser?.role === 'admin' ||
    matchedEmailAdmin ||
    (!isOffboarded && empRow?.data?.accessRole === 'admin')

  if (portal === 'employee') {
    if (!isEmployee) {
      return {
        allowed: false,
        error: 'You are not an employee. Only organization email addresses are allowed.',
      }
    }
    if (isOffboarded) {
      return {
        allowed: false,
        error: 'Your employee account has been offboarded. Contact HR if you believe this is a mistake.',
      }
    }
    return {
      allowed: true,
      portal: 'employee',
      accountRole: isAdmin ? 'admin' : 'employee',
      canAccessAdmin: isAdmin,
      canAccessEmployee: true,
    }
  }

  // portal === 'admin'
  if (!isAdmin) {
    return {
      allowed: false,
      error: isEmployee
        ? "You don't have admin access. Please sign in using Employee login."
        : 'You are not authorized for admin access. Only organization admin emails are allowed.',
    }
  }

  return {
    allowed: true,
    portal: 'admin',
    accountRole: 'admin',
    canAccessAdmin: true,
    canAccessEmployee: isEmployee && !isOffboarded,
  }
}

/**
 * Keeps users/{uid} in sync with the signed-in Firebase account (called on verified sign-in).
 * Never downgrades an admin's stored `role` when they sign into the Employee portal.
 */
export async function saveUserProfile(user, accountRole) {
  if (!user?.id) return
  const emailLower = String(user.email || '').trim().toLowerCase()
  const [{ data: existingRow }, { data: emailRows }] = await Promise.all([
    supabase.from(TABLES.users).select('data').eq('id', user.id).maybeSingle(),
    emailLower
      ? supabase.from(TABLES.users).select('id, data').ilike('data->>email', emailLower)
      : Promise.resolve({ data: [] }),
  ])

  const preCreatedRows = (emailRows || []).filter((r) => r.id !== user.id)
  const preCreatedAdmin = preCreatedRows.some((r) => r?.data?.role === 'admin')
  const existingData = existingRow?.data || {}
  const inheritedPermissions =
    existingData.permissions !== undefined
      ? existingData.permissions
      : preCreatedRows[0]?.data?.permissions
  const inheritedPermissionsVersion =
    existingData.permissions !== undefined
      ? existingData.permissionsVersion
      : preCreatedRows[0]?.data?.permissionsVersion
  const storedRole =
    existingData.role === 'admin' || preCreatedAdmin || accountRole === 'admin'
      ? 'admin'
      : existingData.role || accountRole || 'employee'

  assertOk(
    await supabase.from(TABLES.users).upsert({
      id: user.id,
      data: {
        ...existingData,
        name: user.name || existingData.name || preCreatedRows[0]?.data?.name || '',
        email: emailLower || user.email,
        photoURL: user.photoURL || existingData.photoURL || null,
        provider: user.provider,
        role: storedRole,
        ...(inheritedPermissions !== undefined ? { permissions: inheritedPermissions } : {}),
        ...(inheritedPermissionsVersion !== undefined
          ? { permissionsVersion: inheritedPermissionsVersion }
          : {}),
        lastLoginAt: Date.now(),
      },
      updated_at: new Date().toISOString(),
    }),
  )

  if (preCreatedRows.length) {
    await Promise.all(
      preCreatedRows.map((row) => supabase.from(TABLES.users).delete().eq('id', row.id)),
    )
  }

  notifyTable(TABLES.users)
}

export async function addAdminUser({ name, email }) {
  const emailLower = String(email || '').trim().toLowerCase()
  const cleanName = String(name || '').trim()
  const id = `admin:${emailLower}`

  assertOk(
    await supabase.from(TABLES.users).upsert({
      id,
      data: {
        name: cleanName,
        email: emailLower,
        role: 'admin',
        photoURL: null,
        provider: 'invited',
        lastLoginAt: 0,
        createdAt: Date.now(),
      },
      updated_at: new Date().toISOString(),
    }),
  )
  notifyTable(TABLES.users)
  logActivity({
    action: 'Added admin',
    module: 'Users & Roles',
    target: cleanName,
    details: emailLower,
    tone: 'success',
  })
  return { id, name: cleanName, email: emailLower, role: 'admin' }
}

export async function deleteAdminUser(id) {
  if (!id) return
  const { data: existingRow } = await supabase
    .from(TABLES.users)
    .select('data')
    .eq('id', id)
    .maybeSingle()
  assertOk(await supabase.from(TABLES.users).delete().eq('id', id))
  notifyTable(TABLES.users)
  logActivity({
    action: 'Removed admin',
    module: 'Users & Roles',
    target: existingRow?.data?.name || existingRow?.data?.email || id,
    details: existingRow?.data?.email || '',
    tone: 'danger',
  })
}

export async function updateUserRole(id, role) {
  const existingRow = assertOk(
    await supabase.from(TABLES.users).select('data').eq('id', id).maybeSingle(),
  )
  const merged = { ...(existingRow?.data || {}), role }
  assertOk(
    await supabase
      .from(TABLES.users)
      .update({ data: merged, updated_at: new Date().toISOString() })
      .eq('id', id),
  )
  notifyTable(TABLES.users)
  logActivity({
    action: 'Changed user role',
    module: 'Users & Roles',
    target: merged.name || merged.email || id,
    details: `Role set to ${role === 'admin' ? 'Admin' : 'Employee'}`,
  })
}

export async function updateUserPermissions(id, permissions, permissionsVersion = PERMISSIONS_VERSION) {
  const existingRow = assertOk(
    await supabase.from(TABLES.users).select('data').eq('id', id).maybeSingle(),
  )
  const merged = { ...(existingRow?.data || {}), permissions, permissionsVersion }
  assertOk(
    await supabase
      .from(TABLES.users)
      .update({ data: merged, updated_at: new Date().toISOString() })
      .eq('id', id),
  )
  notifyTable(TABLES.users)
  logActivity({
    action: 'Updated module access',
    module: 'Users & Roles',
    target: merged.name || merged.email || id,
    details: `${Array.isArray(permissions) ? permissions.length : 0} pages enabled`,
  })
}

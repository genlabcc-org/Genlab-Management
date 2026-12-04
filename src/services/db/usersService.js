import { supabase } from '../supabase.js'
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

  const [{ data: existingUserRow }, { data: empRow }] = await Promise.all([
    user?.id
      ? supabase.from(TABLES.users).select('data').eq('id', user.id).maybeSingle()
      : Promise.resolve({ data: null }),
    emailLower
      ? supabase.from(TABLES.employees).select('id, email, data').eq('email', emailLower).maybeSingle()
      : Promise.resolve({ data: null }),
  ])

  const existingUser = existingUserRow?.data || null
  const isEmployee = Boolean(empRow)
  const isOffboarded = empRow?.data?.status === 'Inactive'
  const isAdmin =
    existingUser?.role === 'admin' || (!isOffboarded && empRow?.data?.accessRole === 'admin')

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
  }
}

/**
 * Keeps users/{uid} in sync with the signed-in Firebase account (called on verified sign-in).
 * Never downgrades an admin's stored `role` when they sign into the Employee portal.
 */
export async function saveUserProfile(user, accountRole) {
  if (!user?.id) return
  const { data: existingRow } = await supabase
    .from(TABLES.users)
    .select('data')
    .eq('id', user.id)
    .maybeSingle()

  const existingData = existingRow?.data || {}
  const storedRole =
    existingData.role === 'admin' || accountRole === 'admin'
      ? 'admin'
      : existingData.role || accountRole || 'employee'

  assertOk(
    await supabase.from(TABLES.users).upsert({
      id: user.id,
      data: {
        ...existingData,
        name: user.name,
        email: user.email,
        photoURL: user.photoURL || existingData.photoURL || null,
        provider: user.provider,
        role: storedRole,
        lastLoginAt: Date.now(),
      },
      updated_at: new Date().toISOString(),
    }),
  )
  notifyTable(TABLES.users)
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
}

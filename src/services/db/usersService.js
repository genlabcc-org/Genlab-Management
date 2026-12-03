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
 * Keeps users/{uid} in sync with the signed-in Firebase account (called on every sign-in)
 * and resolves the authoritative role ('admin' | 'employee') from Supabase.
 */
export async function saveUserProfile(user) {
  if (!user?.id) return 'admin'
  let fallbackRole = 'admin'
  try {
    fallbackRole = localStorage.getItem('genlab.auth.role') || 'admin'
  } catch {
    /* ignore storage errors */
  }

  const emailLower = String(user.email || '').trim().toLowerCase()

  const [{ data: existingRow }, { data: empRow }] = await Promise.all([
    supabase.from(TABLES.users).select('data').eq('id', user.id).maybeSingle(),
    emailLower
      ? supabase.from(TABLES.employees).select('data').eq('email', emailLower).maybeSingle()
      : Promise.resolve({ data: null }),
  ])

  const existingData = existingRow?.data || {}
  const empData = empRow?.data || null

  let resolvedRole = fallbackRole
  if (existingData.role === 'admin' || existingData.role === 'employee') {
    resolvedRole = existingData.role
  } else if (empData) {
    resolvedRole = empData.accessRole === 'admin' ? 'admin' : 'employee'
  }

  try {
    localStorage.setItem('genlab.auth.role', resolvedRole)
  } catch {
    /* ignore storage errors */
  }

  assertOk(
    await supabase.from(TABLES.users).upsert({
      id: user.id,
      data: {
        ...existingData,
        name: user.name,
        email: user.email,
        photoURL: user.photoURL || existingData.photoURL || null,
        provider: user.provider,
        role: resolvedRole,
        lastLoginAt: Date.now(),
      },
      updated_at: new Date().toISOString(),
    }),
  )
  notifyTable(TABLES.users)
  return resolvedRole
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

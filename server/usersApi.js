import { handleAuthenticatedRequest } from './authenticatedRequest.js'
import { ensureDatabaseRole } from './databaseRole.js'
import { check, FinanceError } from './financeRules.js'
import { ALL_PERMISSION_IDS, PERMISSIONS_VERSION } from '../src/constants/permissions.js'
import { isValidEmail } from '../src/utils/validators.js'

export async function usersRequest(db, user, body, verifiedGmail = false) {
  const {
    action,
    id,
    role,
    permissions,
    employeeId,
    organizationScope,
    organizationIds,
    customRoleId,
    customRoleName,
  } = body
  const email = String(body.email || '')
    .trim()
    .toLowerCase()
  const name = String(body.name || '').trim()
  let input
  switch (action) {
    case 'login':
      input = {
        portal: body.portal === 'admin' ? 'admin' : 'employee',
        name: user.displayName,
        photoURL: user.photoUrl,
        provider: verifiedGmail
          ? 'google.com'
          : user.providerUserInfo?.[0]?.providerId || 'password',
        verified: user.emailVerified === true,
      }
      break
    case 'invite':
      check(name && name.length <= 200 && isValidEmail(email), 'Enter a name and email.')
      input = { name, email }
      break
    case 'role':
      check(['admin', 'employee'].includes(role), 'Invalid role.')
      check(id || (employeeId && isValidEmail(email)), 'Check the employee work email.')
      input = { id, role, employeeId, email }
      break
    case 'permissions':
      check(
        id &&
          Array.isArray(permissions) &&
          permissions.every((p) => ALL_PERMISSION_IDS.includes(p)),
        'Invalid page selection.',
      )
      if (organizationScope === 'selected') {
        check(
          Array.isArray(organizationIds) &&
            organizationIds.length > 0 &&
            organizationIds.every((orgId) => typeof orgId === 'string' && orgId.trim()),
          'Select at least one organization.',
        )
      }
      input = {
        id,
        permissions: [...new Set(permissions)],
        permissionsVersion: PERMISSIONS_VERSION,
      }
      break
    case 'delete':
      check(id, 'Missing account.')
      input = { id }
      break
    default:
      throw new FinanceError('Unknown account request.')
  }
  const args = { p_uid: user.localId, p_email: user.email, p_input: input }
  const { data, error } =
    action === 'login' && verifiedGmail
      ? await db.rpc('google_profile_login', args)
      : await db.rpc('user_access', { ...args, p_action: action })
  if (!error) {
    if (action === 'permissions' && (organizationScope !== undefined || customRoleId !== undefined)) {
      const scope = organizationScope === 'selected' ? 'selected' : 'all'
      const cleanOrgIds =
        scope === 'selected' && Array.isArray(organizationIds)
          ? [...new Set(organizationIds.map((v) => String(v || '').trim()).filter(Boolean))]
          : []
      const cleanRoleId = String(customRoleId || '').trim()
      const cleanRoleName = cleanRoleId ? String(customRoleName || '').trim() : ''
      const userRes = await db.from('users').select('data').eq('id', id)
      const existing = Array.isArray(userRes?.data) ? userRes.data[0] : userRes?.data
      if (existing?.data) {
        await db
          .from('users')
          .update({
            data: {
              ...existing.data,
              ...(organizationScope !== undefined
                ? { organizationScope: scope, organizationIds: cleanOrgIds }
                : {}),
              ...(customRoleId !== undefined
                ? { customRoleId: cleanRoleId, customRoleName: cleanRoleName }
                : {}),
            },
            updated_at: new Date().toISOString(),
          })
          .eq('id', id)
      }
    } else if (action === 'role' && role === 'employee' && id) {
      const userRes = await db.from('users').select('data').eq('id', id)
      const existing = Array.isArray(userRes?.data) ? userRes.data[0] : userRes?.data
      if (existing?.data) {
        await db
          .from('users')
          .update({
            data: {
              ...existing.data,
              customRoleId: '',
              customRoleName: '',
              organizationScope: 'all',
              organizationIds: [],
            },
            updated_at: new Date().toISOString(),
          })
          .eq('id', id)
      }
    }
    return data
  }
  if (
    action === 'login' &&
    input.portal === 'employee' &&
    error.code === 'P0001' &&
    error.message === 'No active account for this email.' &&
    typeof db.from === 'function'
  ) {
    const userEmail = String(user.email || '').trim().toLowerCase()
    if (userEmail) {
      const actorRes = await db.from('users').select('id,data').eq('id', user.localId)
      const actorRow = Array.isArray(actorRes?.data) ? actorRes.data[0] : actorRes?.data
      const actorEmail = String(actorRow?.data?.email || '').trim().toLowerCase()
      const actorEmployeeId = actorRow?.data?.employeeId || null
      if (!actorRow || !actorEmail || actorEmail === userEmail) {
        const empRes = await db.from('employees').select('id,email,data').ilike('email', userEmail)
        const empRows = Array.isArray(empRes?.data) ? empRes.data : empRes?.data ? [empRes.data] : []
        const matched = empRows.find(
          (row) =>
            String(row?.email || '').trim().toLowerCase() === userEmail &&
            (!actorEmployeeId || row.id === actorEmployeeId) &&
            row?.data?.status === 'Inactive',
        )
        if (matched) {
          return {
            allowed: true,
            portal: 'employee',
            permissions: null,
            canAccessAdmin: false,
            canAccessEmployee: true,
          }
        }
      }
    }
  }
  if (action === 'login' && error.code === '23505')
    throw new FinanceError(
      'An existing account uses this email or employee record. Sign in with the original Google account or contact your administrator.',
      409,
    )
  if (action === 'login' && error.code === '42501')
    throw new FinanceError(
      'This sign-in does not match the linked profile. Contact your administrator.',
      403,
    )
  if (error.code === '42501')
    throw new FinanceError('You cannot change this account. Check Users & Role access.', 403)
  if (error.code === 'P0001') throw new FinanceError(error.message, 403)
  if (error.code === '23505')
    throw new FinanceError('This email already has an account. Refresh and retry.', 409)
  throw new FinanceError(
    'Unable to check account access. Check the Users & Role migration and server configuration.',
    503,
  )
}

export function handleUsers(req, res, env = process.env) {
  return handleAuthenticatedRequest(req, res, env, async (db, user, body, verifiedGmail) => {
    const result = await usersRequest(db, user, body, verifiedGmail)
    if (body?.action !== 'login' || !result?.allowed) return result
    const refreshToken = await ensureDatabaseRole(user, env).catch((error) => {
      console.error('[users] database role not set:', error.message)
      return false
    })
    return { ...result, refreshToken }
  })
}

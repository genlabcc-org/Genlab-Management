import { handleAuthenticatedRequest } from './authenticatedRequest.js'
import { check, FinanceError } from './financeRules.js'
import { ALL_PERMISSION_IDS, PERMISSIONS_VERSION } from '../src/constants/permissions.js'
import { isValidEmail } from '../src/utils/validators.js'

export async function usersRequest(db, user, body) {
  const { action, id, role, permissions, employeeId } = body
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
        provider: user.providerUserInfo?.[0]?.providerId || 'password',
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
  const { data, error } = await db.rpc('user_access', {
    p_uid: user.localId,
    p_email: user.email,
    p_action: action,
    p_input: input,
  })
  if (!error) return data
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
  return handleAuthenticatedRequest(req, res, env, usersRequest)
}

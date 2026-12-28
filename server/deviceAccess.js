import { authenticateRequest } from './authenticatedRequest.js'
import { check, FinanceError } from './financeRules.js'
import { normalizeId } from '../src/utils/personIdentity.js'

/** Days covered by `latest-punches`, which runs when an employee opens or refreshes the app. */
export const LATEST_DAYS = 7

/** The only device action employees may use; they get back just their own scans. */
const EMPLOYEE_ACTIONS = new Set(['latest-punches'])

const lower = (value) => String(value || '').trim().toLowerCase()

async function readRows(query) {
  const { data, error } = await query
  check(!error, 'Could not check your access. Please try again.', 503)
  return data || []
}

/** Role and device link come from the database, never from the browser. */
export async function resolveDeviceAccess(db, user) {
  const email = lower(user.email)
  const [profile] = await readRows(db.from('users').select('id,data').eq('id', user.localId))
  check(profile && lower(profile.data?.email) === email, 'No active account for this sign-in.', 403)

  const employeeId = profile.data.employeeId || ''
  const employees = employeeId
    ? await readRows(db.from('employees').select('id,email,device_person_id,data').eq('id', employeeId))
    : []
  const employee = employees.find((row) => lower(row.email) === email) || null
  const activeEmployee = Boolean(employee) && employee.data?.status !== 'Inactive'

  return {
    // Same rule as user_access in the database: a linked admin must still be an active employee.
    isAdmin: profile.data.role === 'admin' && (!employeeId || activeEmployee),
    personId: normalizeId(employee?.device_person_id || employee?.data?.devicePersonId),
  }
}

export function assertDeviceAction(access, action) {
  check(
    access.isAdmin || EMPLOYEE_ACTIONS.has(action),
    'Only administrators can manage the attendance device.',
    403,
  )
}

/** Admins see every scan; anyone else only scans made with their own Person ID. */
export function visiblePunches(access, punches = []) {
  if (access.isAdmin) return punches
  if (!access.personId) return []
  return punches.filter((punch) => normalizeId(punch.employeeNo) === access.personId)
}

/** Verifies the sign-in and that this account may run `action`. Throws FinanceError otherwise. */
export async function authorizeDeviceRequest(req, action, env = process.env) {
  const { db, user } = await authenticateRequest(req, env)
  const access = await resolveDeviceAccess(db, user)
  assertDeviceAction(access, action)
  return access
}

/** HTTP status for a failed sign-in or permission check, or 0 for any other error. */
export const accessErrorStatus = (error) => (error instanceof FinanceError ? error.status : 0)

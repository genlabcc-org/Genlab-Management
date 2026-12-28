import { matchPunchToEmployee, personIdOf } from '../utils/personIdentity.js'
import { auth } from './firebase.js'

const DEVICE_CONFIG_KEY = 'genlab.hikvision.config'

/** Days of scans an admin's browser syncs when the app is opened or refreshed. */
export const RECENT_SYNC_DAYS = 7

// Older versions kept the terminal's address and password in the browser: remove them.
try {
  localStorage.removeItem(DEVICE_CONFIG_KEY)
} catch {
  /* localStorage unavailable */
}

/**
 * The employee's device Person ID, or '' when not linked. Never derived from the
 * employee code: guessing "GL-003" → "3" pushed names onto other people's device IDs.
 */
export function getEmployeePersonId(emp) {
  return personIdOf(emp)
}

export { matchPunchToEmployee }

function getLocalTzOffset() {
  const offsetMin = -new Date().getTimezoneOffset()
  const sign = offsetMin >= 0 ? '+' : '-'
  const abs = Math.abs(offsetMin)
  const h = String(Math.floor(abs / 60)).padStart(2, '0')
  const m = String(abs % 60).padStart(2, '0')
  return `${sign}${h}:${m}`
}

/** The device API only answers signed-in accounts. */
async function authHeaders() {
  const token = await auth.currentUser?.getIdToken()
  if (!token) throw new Error('Your session has expired. Please sign in again.')
  return { Authorization: `Bearer ${token}` }
}

async function callDevice(action, payload = {}) {
  const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) }
  let response
  try {
    response = await fetch(`/api/hikvision/${action}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    })
  } catch {
    throw new Error('Could not reach the server. Check your internet connection and try again.')
  }

  const data = await response.json().catch(() => ({}))
  if (!response.ok || !data.ok) {
    throw new Error(data.error || `The attendance device request failed (HTTP ${response.status}).`)
  }
  return data
}

/** Device people and scans: from `startDate`, or the full available history without it. */
export async function pullAllHikvisionData({ startDate } = {}) {
  const data = await callDevice('full-dump', {
    startDate,
    tzOffset: getLocalTzOffset(),
  })
  return {
    deviceInfo: data.deviceInfo || null,
    users: data.users || [],
    punches: data.punches || [],
    historyComplete: data.historyComplete !== false,
  }
}

function requirePersonId(employee) {
  const id = getEmployeePersonId(employee)
  if (!id) throw new Error(`${employee?.name || 'This employee'} has no device Person ID yet.`)
  return id
}

/**
 * Creates or updates employees on the device (by exact Person ID only).
 * `expectedName` is the name last synced, so the device can tell a rename from a
 * different person. Pass { force: true } only after a user confirmed an overwrite.
 */
async function pushEmployeesToHikvision(employees, { force = false } = {}) {
  const payload = employees
    .filter((emp) => getEmployeePersonId(emp))
    .map((emp) => ({
      employeeNo: getEmployeePersonId(emp),
      name: emp.name,
      expectedName: emp.deviceName || '',
      force,
      phone: emp.phone || '',
      email: emp.email || '',
      cardNo: emp.cardNo || '',
      password: emp.devicePin || '',
    }))
  if (!payload.length) return []
  const data = await callDevice('push-users', { employees: payload })
  return data.results || []
}

/** Error raised when the Person ID already belongs to someone else on the device. */
export class DeviceConflictError extends Error {
  constructor(result) {
    super(result.error)
    this.conflict = true
    this.nameOnDevice = result.nameOnDevice
    this.employeeNo = result.employeeNo
  }
}

/** Registers or updates one employee; returns { employeeNo, faceUploaded, deviceName }. */
export async function pushSingleEmployeeToHikvision(employee, { faceBase64, force = false } = {}) {
  const employeeNo = requirePersonId(employee)
  const [userResult] = await pushEmployeesToHikvision([employee], { force })
  if (!userResult?.ok) {
    if (userResult?.conflict) throw new DeviceConflictError(userResult)
    throw new Error(userResult?.error || `The device did not accept ${employee.name} (#${employeeNo}).`)
  }

  let faceUploaded = false
  if (faceBase64) {
    await callDevice('upload-face', { employeeNo, faceBase64 })
    faceUploaded = true
  }
  // accessLevelError (cloud mode): saved in Hik-Connect, but it could not be put in the access
  // level that sends people to the device, so the device may not update.
  return { employeeNo, faceUploaded, deviceName: userResult.name, accessLevelError: userResult.accessLevelError || '' }
}

/** Removes the person with this employee's exact Person ID from the device. */
export async function deleteEmployeeFromHikvision(employee) {
  const employeeNo = getEmployeePersonId(employee)
  if (!employeeNo) return { result: { skipped: true, reason: 'Not linked to the device.' } }
  return callDevice('delete-user', { employeeNo })
}

/** Asks the server to save the signed-in employee's own scans from the last few days. */
export async function syncMyRecentPunches() {
  const data = await callDevice('latest-punches', { tzOffset: getLocalTzOffset() })
  return data.saved || 0
}

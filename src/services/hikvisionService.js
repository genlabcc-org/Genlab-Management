import { matchPunchToEmployee, personIdOf } from '../utils/personIdentity.js'
import { auth } from './firebase.js'

const DEVICE_CONFIG_KEY = 'genlab.hikvision.config'

/** Days of scans an admin's browser syncs when the app is opened or refreshed. */
export const RECENT_SYNC_DAYS = 14

const DEFAULT_DEVICE_CONFIG = {
  cloudDomain: '',
  webhookToken: '',
  deviceInfo: null,
  lastSyncAt: null,
}

export function loadDeviceConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(DEVICE_CONFIG_KEY) || '{}')
    const config = Object.fromEntries(
      Object.entries(DEFAULT_DEVICE_CONFIG).map(([key, fallback]) => [key, saved[key] ?? fallback]),
    )
    // Older versions kept the terminal's IP and password in the browser: remove them.
    if (Object.keys(saved).some((key) => !(key in config))) saveDeviceConfig(config)
    return config
  } catch {
    return DEFAULT_DEVICE_CONFIG
  }
}

export function saveDeviceConfig(config) {
  try {
    localStorage.setItem(DEVICE_CONFIG_KEY, JSON.stringify(config))
  } catch {
    /* localStorage unavailable */
  }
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

export async function pullHikvisionAttendance({ startDate, endDate, allHistory = false } = {}) {
  const data = await callDevice('events', {
    startDate,
    endDate: endDate || startDate,
    tzOffset: getLocalTzOffset(),
    allHistory,
  })
  return data.punches || []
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

export async function listHikvisionUsers() {
  const data = await callDevice('users')
  return data.users || []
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
export async function pushEmployeesToHikvision(employees, { force = false } = {}) {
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

/** The signed-in employee's own scans from the last few days (the server filters them). */
export async function fetchMyRecentPunches() {
  const data = await callDevice('latest-punches', { tzOffset: getLocalTzOffset() })
  return data.punches || []
}

/**
 * Simulates a real Hikvision DS-K1T320EFWX HTTP Listening (AccessControllerEvent) POST
 * to /api/hikvision/webhook. It saves a real attendance record for the chosen employee.
 */
export async function sendTestCloudWebhookPunch({ employee, token = '', date, time, verifyMode = 'Face' }) {
  const minor = verifyMode === 'Fingerprint' ? 38 : verifyMode === 'Card' ? 1 : 75
  const personId = getEmployeePersonId(employee)
  const payload = {
    dateTime: `${date}T${time}:00${getLocalTzOffset()}`,
    eventType: 'AccessControllerEvent',
    eventState: 'active',
    eventDescription: 'Access Controller Event',
    AccessControllerEvent: {
      deviceName: 'DS-K1T320EFWX',
      majorEventType: 5,
      subEventType: minor,
      minor,
      name: employee.name,
      employeeNoString: personId,
      currentVerifyMode: verifyMode.toLowerCase(),
    },
  }

  const query = token.trim() ? `?token=${encodeURIComponent(token.trim())}` : ''
  const res = await fetch(`/api/hikvision/webhook${query}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `Webhook test failed (HTTP ${res.status})`)
  }
  return data
}

/**
 * Parses a CSV/TSV attendance report exported from Hikvision USB drive or iVMS-4200.
 * Supports columns like: Person ID / Employee No / ID, Name, Time / DateTime / Date, Attendance Status, Auth Type.
 */
export function parseHikvisionCsvLog(csvText) {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  if (lines.length < 2) return []

  const splitLine = (line) =>
    line
      .split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)|\t/)
      .map((cell) => cell.replace(/^"|"$/g, '').trim())

  const headers = splitLine(lines[0]).map((h) => h.toLowerCase())
  const idIdx = headers.findIndex((h) =>
    ['person id', 'employee no', 'employeeno', 'employee id', 'id', 'card no'].some((k) => h.includes(k)),
  )
  const nameIdx = headers.findIndex((h) => h.includes('name') || h.includes('person'))
  const timeIdx = headers.findIndex((h) => h.includes('time') || h.includes('date'))
  const dateOnlyIdx = headers.findIndex((h) => h === 'date')
  const clockOnlyIdx = headers.findIndex((h) => h === 'time' || h === 'clock')
  const modeIdx = headers.findIndex((h) =>
    ['verify', 'auth', 'mode', 'type'].some((k) => h.includes(k)),
  )

  const punches = []
  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitLine(lines[i])
    const employeeNo = idIdx >= 0 ? cols[idIdx] || '' : cols[0] || ''
    const name = nameIdx >= 0 ? cols[nameIdx] || '' : cols[1] || ''

    let rawDateTime
    if (dateOnlyIdx >= 0 && clockOnlyIdx >= 0 && dateOnlyIdx !== clockOnlyIdx) {
      rawDateTime = `${cols[dateOnlyIdx]} ${cols[clockOnlyIdx]}`
    } else if (timeIdx >= 0) {
      rawDateTime = cols[timeIdx] || ''
    } else {
      rawDateTime = cols[2] || ''
    }

    const isoDateMatch = /(\d{4})[-/](\d{2})[-/](\d{2})/.exec(rawDateTime)
    const timeMatch = /(\d{2}:\d{2})/.exec(rawDateTime)
    if (!isoDateMatch || !timeMatch) continue

    const date = `${isoDateMatch[1]}-${isoDateMatch[2]}-${isoDateMatch[3]}`
    const time = timeMatch[1]

    punches.push({
      employeeNo: employeeNo.replace(/^'/, ''),
      name,
      date,
      time,
      timestamp: `${date}T${time}:00`,
      verifyMode: (modeIdx >= 0 && cols[modeIdx]) || 'Biometric',
    })
  }

  return punches
}

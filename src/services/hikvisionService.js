import { matchPunchToEmployee, personIdOf } from '../utils/personIdentity.js'
const DEVICE_CONFIG_KEY = 'genlab.hikvision.config'

export const DEFAULT_DEVICE_CONFIG = {
  connectionMode: 'hik-cloud', // 'hik-cloud' | 'lan'
  cloudApiDomain: 'https://iind.hikcentralconnect.com',
  ip: '192.168.29.204',
  port: '80',
  protocol: 'http',
  username: 'admin',
  password: '',
  bridgeUrl: '',
  cloudDomain: '',
  webhookToken: '',
  autoSync: true,
  deviceInfo: null,
  lastSyncAt: null,
}

/** In Hik-Connect Cloud mode, credentials live on the server (.env) so no LAN IP/password is needed in browser. */
export function isDeviceConfigured(config) {
  if (!config || config.connectionMode !== 'lan') return true
  return Boolean(config.ip && config.password)
}

export function loadDeviceConfig() {
  try {
    const raw = localStorage.getItem(DEVICE_CONFIG_KEY)
    return raw ? { ...DEFAULT_DEVICE_CONFIG, ...JSON.parse(raw) } : DEFAULT_DEVICE_CONFIG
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

function apiUrl(config, endpoint) {
  const base = (config?.bridgeUrl || '').trim().replace(/\/+$/, '')
  return `${base}/api/hikvision/${endpoint}`
}

/**
 * In Hik-Connect Cloud mode (default), `/api/hikvision/*` talks directly to
 * https://iind.hikcentralconnect.com from both dev and deployed cloud servers.
 * In LAN mode, it requires the local office bridge.
 */
export function isBridgeAvailable(config) {
  if (!config || config.connectionMode !== 'lan') return true
  if ((config?.bridgeUrl || '').trim()) return true
  if (import.meta.env.DEV) return true
  return typeof window !== 'undefined' && ['localhost', '127.0.0.1'].includes(window.location.hostname)
}

/** True when this browser can talk to the device / Hik-Connect Cloud right now. */
export function canReachDevice(config) {
  if (!config || config.connectionMode !== 'lan') return true
  return Boolean(isBridgeAvailable(config) && config?.ip && config?.password)
}

async function postBridge(config, endpoint, payload) {
  if (!isBridgeAvailable(config)) {
    throw new Error('The device can only be reached directly from the office network.')
  }
  let response
  try {
    response = await fetch(apiUrl(config, endpoint), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  } catch {
    throw new Error(
      'Could not reach the local Hikvision ISAPI bridge. Make sure `npm run dev` or `npm run bridge` is running.',
    )
  }

  const data = await response.json().catch(() => ({}))
  if (!response.ok || !data.ok) {
    throw new Error(data.error || `Bridge error (HTTP ${response.status})`)
  }
  return data
}

export async function testHikvisionConnection(config) {
  const data = await postBridge(config, 'ping', { config })
  return data.deviceInfo
}

export async function pullHikvisionAttendance(config, { startDate, endDate, allHistory = false } = {}) {
  const data = await postBridge(config, 'events', {
    config,
    startDate,
    endDate: endDate || startDate,
    tzOffset: getLocalTzOffset(),
    allHistory,
  })
  return data.punches || []
}

/** Full device history for ONE employee (matched by their terminal Person ID or name). */
export async function pullEmployeeHistoryFromHikvision(config, employee) {
  const data = await postBridge(config, 'events', {
    config,
    allHistory: true,
    tzOffset: getLocalTzOffset(),
    employeeNo: getEmployeePersonId(employee),
    name: employee.name,
  })
  return data.punches || []
}

export async function pullAllHikvisionData(config) {
  const data = await postBridge(config, 'full-dump', {
    config,
    tzOffset: getLocalTzOffset(),
  })
  return {
    deviceInfo: data.deviceInfo || null,
    users: data.users || [],
    punches: data.punches || [],
    historyComplete: data.historyComplete !== false,
  }
}

export async function listHikvisionUsers(config) {
  const data = await postBridge(config, 'users', { config })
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
export async function pushEmployeesToHikvision(config, employees, { force = false } = {}) {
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
  const data = await postBridge(config, 'push-users', { config, employees: payload })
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
export async function pushSingleEmployeeToHikvision(config, employee, { faceBase64, force = false } = {}) {
  const employeeNo = requirePersonId(employee)
  const [userResult] = await pushEmployeesToHikvision(config, [employee], { force })
  if (!userResult?.ok) {
    if (userResult?.conflict) throw new DeviceConflictError(userResult)
    throw new Error(userResult?.error || `The device did not accept ${employee.name} (#${employeeNo}).`)
  }

  let faceUploaded = false
  if (faceBase64) {
    await postBridge(config, 'upload-face', { config, employeeNo, faceBase64 })
    faceUploaded = true
  }
  // accessLevelError (cloud mode): saved in Hik-Connect, but it could not be put in the access
  // level that sends people to the device, so the device may not update.
  return { employeeNo, faceUploaded, deviceName: userResult.name, accessLevelError: userResult.accessLevelError || '' }
}

/** Sends a face photo for an employee already on the device. Never renames anyone. */
export async function uploadEmployeeFaceToHikvision(config, employee, faceBase64) {
  const employeeNo = requirePersonId(employee)
  await postBridge(config, 'upload-face', { config, employeeNo, faceBase64 })
  return { employeeNo }
}

export async function captureFaceFromHikvisionTerminal(config) {
  const data = await postBridge(config, 'capture-face', { config })
  return data.result?.faceBase64 || ''
}

/** Removes the person with this employee's exact Person ID from the device. */
export async function deleteEmployeeFromHikvision(config, employee) {
  const employeeNo = getEmployeePersonId(employee)
  if (!employeeNo) return { result: { skipped: true, reason: 'Not linked to the device.' } }
  return postBridge(config, 'delete-user', { config, employeeNo })
}

export async function pollWebhookPunches(config) {
  if (!isBridgeAvailable(config)) return []
  try {
    const res = await fetch(apiUrl(config, 'webhook-events'))
    if (!res.ok) return []
    const data = await res.json()
    return data.punches || []
  } catch {
    return []
  }
}

export async function pollLatestDevicePunches(config) {
  if (!isDeviceConfigured(config)) {
    return pollWebhookPunches(config)
  }
  try {
    const data = await postBridge(config, 'latest-punches', {
      config,
      tzOffset: getLocalTzOffset(),
    })
    return data.punches || []
  } catch {
    return pollWebhookPunches(config)
  }
}

export async function syncBridgeAuthToken(config, idToken) {
  if (!idToken || !isBridgeAvailable(config)) return
  try {
    await fetch(apiUrl(config, 'auth-token'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    })
  } catch {
    /* bridge optional when viewing remotely */
  }
}

/**
 * Simulates a real Hikvision DS-K1T320EFWX HTTP Listening (AccessControllerEvent) POST
 * to /api/hikvision/webhook to verify Option 1 (Direct Cloud Push -> Firestore).
 */
export async function sendTestCloudWebhookPunch(config, { employee, date, time, verifyMode = 'Face' }) {
  const minor = verifyMode === 'Fingerprint' ? 38 : verifyMode === 'Card' ? 1 : 75
  const personId = getEmployeePersonId(employee)
  const payload = {
    ipAddress: config?.ip || '192.168.1.64',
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

  const token = (config?.webhookToken || '').trim()
  const res = await fetch(apiUrl(config, 'webhook') + (token ? `?token=${encodeURIComponent(token)}` : ''), {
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

const DEVICE_CONFIG_KEY = 'genlab.hikvision.config'

export const DEFAULT_DEVICE_CONFIG = {
  ip: '192.168.1.64',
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
 * Extracts the default numeric Person ID for a GenLab employee.
 * e.g. emp.devicePersonId || 'GL-001' -> '1'
 */
export function getEmployeePersonId(emp) {
  if (!emp) return ''
  if (emp.devicePersonId && String(emp.devicePersonId).trim()) {
    return String(emp.devicePersonId).trim()
  }
  const digits = String(emp.code || '').replace(/\D/g, '')
  return digits ? String(Number(digits)) : String(emp.id || '')
}

/**
 * Matches a Hikvision AcsEvent punch ({ employeeNo, name }) to a GenLab employee.
 * Prioritizes explicit `emp.devicePersonId` so two different device IDs never collide with `GL-00X` codes.
 */
export function matchPunchToEmployee(punch, employees = []) {
  const rawNo = String(punch.employeeNo || '').trim()
  const rawNoLower = rawNo.toLowerCase()
  const rawDigits = rawNo.replace(/\D/g, '')
  const rawNumber = rawDigits ? Number(rawDigits) : null
  const rawNameLower = String(punch.name || '').trim().toLowerCase()

  if (rawNo) {
    // 1. Exact match on explicit devicePersonId
    const byExplicitId = employees.find(
      (emp) =>
        emp.devicePersonId &&
        String(emp.devicePersonId).trim().toLowerCase() === rawNoLower,
    )
    if (byExplicitId) return byExplicitId

    // 2. Numeric match on explicit devicePersonId (e.g. "001" == "1")
    if (rawNumber != null && Number.isFinite(rawNumber)) {
      const byExplicitNum = employees.find((emp) => {
        if (!emp.devicePersonId) return false
        const d = String(emp.devicePersonId).replace(/\D/g, '')
        return d && Number(d) === rawNumber
      })
      if (byExplicitNum) return byExplicitNum
    }

    // 3. Fallback to employee code (GL-001) ONLY for employees that don't have a different devicePersonId set
    const byCode = employees.find((emp) => {
      if (emp.devicePersonId && String(emp.devicePersonId).trim()) return false
      const codeLower = String(emp.code || '').toLowerCase()
      if (codeLower === rawNoLower || codeLower.replace('-', '') === rawNoLower) return true
      if (rawNumber != null && Number.isFinite(rawNumber)) {
        const codeDigits = codeLower.replace(/\D/g, '')
        return Boolean(codeDigits && Number(codeDigits) === rawNumber)
      }
      return false
    })
    if (byCode) return byCode
  }

  // 4. Fallback: case-insensitive name match (only if employee doesn't have a conflicting devicePersonId)
  if (rawNameLower) {
    const byName = employees.find((emp) => {
      if (rawNo && emp.devicePersonId && String(emp.devicePersonId).trim().toLowerCase() !== rawNoLower) {
        return false
      }
      return emp.name?.trim().toLowerCase() === rawNameLower
    })
    if (byName) return byName
  }

  return null
}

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
 * The office bridge is optional. It exists on the dev server, on localhost, or at an
 * explicit bridge URL; a deployed site has none, and device details are never sent there.
 */
export function isBridgeAvailable(config) {
  if ((config?.bridgeUrl || '').trim()) return true
  if (import.meta.env.DEV) return true
  return typeof window !== 'undefined' && ['localhost', '127.0.0.1'].includes(window.location.hostname)
}

/** True when this browser can talk to the device right now (office bridge + credentials). */
export function canReachDevice(config) {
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

export async function pushEmployeesToHikvision(config, employees) {
  const payload = employees.map((emp) => ({
    employeeNo: getEmployeePersonId(emp),
    name: emp.name,
    cardNo: emp.cardNo || '',
    password: emp.devicePin || '',
  }))
  const data = await postBridge(config, 'push-users', {
    config,
    employees: payload,
  })
  return data.results || []
}

export async function pushSingleEmployeeToHikvision(config, employee, { faceBase64 } = {}) {
  const employeeNo = getEmployeePersonId(employee)
  const results = await pushEmployeesToHikvision(config, [employee])
  const userResult = results[0]
  if (!userResult?.ok) {
    throw new Error(
      `Terminal rejected user creation for #${employeeNo} (${employee.name}). Check connection settings.`,
    )
  }

  let faceUploaded = false
  if (faceBase64) {
    await postBridge(config, 'upload-face', {
      config,
      employeeNo,
      faceBase64,
    })
    faceUploaded = true
  }

  return { employeeNo, faceUploaded }
}

export async function uploadEmployeeFaceToHikvision(config, employee, faceBase64) {
  const employeeNo = getEmployeePersonId(employee)
  await pushEmployeesToHikvision(config, [employee])
  await postBridge(config, 'upload-face', {
    config,
    employeeNo,
    faceBase64,
  })
  return { employeeNo }
}

export async function captureFaceFromHikvisionTerminal(config) {
  const data = await postBridge(config, 'capture-face', { config })
  return data.result?.faceBase64 || ''
}

export async function deleteEmployeeFromHikvision(config, employee) {
  const employeeNo = getEmployeePersonId(employee)
  return postBridge(config, 'delete-user', {
    config,
    employeeNo,
  })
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
  if (!config?.ip || !config?.password) {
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

import crypto from 'node:crypto'
import http from 'node:http'
import https from 'node:https'
import { fileURLToPath } from 'node:url'
import { compareWithDeviceUser, sameName } from '../src/utils/personIdentity.js'
import { writePunchToSupabase } from './hikvisionCloudSync.js'
import {
  hccDeletePerson,
  hccFetchAttendanceEvents,
  hccListPersons,
  hccPingDevice,
  hccPushUsers,
  hccUploadFace,
  shouldUseHcc,
} from './hikCentralConnect.js'

/**
 * Hikvision MinMoe (DS-K1T320EFWX) ISAPI Bridge
 * Supports:
 *  - RFC 2617 / RFC 7616 HTTP Digest Authentication (MD5 / SHA-256)
 *  - GET  /ISAPI/System/deviceInfo
 *  - POST /ISAPI/AccessControl/AcsEvent?format=json (pull face/fingerprint/card logs)
 *  - POST /ISAPI/AccessControl/UserInfo/Search?format=json (list enrolled users)
 *  - POST /ISAPI/AccessControl/UserInfo/Record?format=json (push employees to terminal)
 *  - POST /api/hikvision/webhook (real-time HTTP Listening / Alarm Host receiver)
 */

/** First date asked for when reading the device's full history. */
const HISTORY_START = '2025-01-01'
/** Safety limit on paging (24 events per page). Hitting it is reported as incomplete. */
const HISTORY_MAX_PAGES = 1000

/** Always past today, so history never stops at a fixed date. */
const historyEnd = () => `${new Date().getFullYear() + 1}-12-31`

/**
 * Access-control events that are definitely NOT a successful check: failed face (76) and
 * fingerprint (39), wrong card password (3), no permission (6), outside valid period (7),
 * expired (8) and unknown card (9). Unlisted codes are kept so no real scan is dropped.
 */
/**
 * Only these access-control minor codes mean the person was SUCCESSFULLY authenticated.
 * Everything else (face/fingerprint/card failures, anti-spoofing failures, door events,
 * remote logins…) is ignored so a rejected scan never creates an attendance record.
 *   1  (0x01) Card pass                 2  (0x02) Card + password pass
 *   38 (0x26) Fingerprint pass          40 (0x28) Card + fingerprint pass
 *   43 (0x2b) Card + FP + password pass 46 (0x2e) Fingerprint + password pass
 *   75 (0x4b) Face authentication pass
 * If your device uses another combined mode, add its pass code here
 * (the bridge logs ignored codes to the terminal so you can see them).
 */
const SUCCESS_MINORS = new Set([1, 2, 38, 40, 43, 46, 75])
const loggedIgnoredMinors = new Set()

const webhookQueue = []
const MAX_WEBHOOK_QUEUE = 500

/* ---------- HTTP Digest Authentication Client ---------- */

function md5(value) {
  return crypto.createHash('md5').update(value).digest('hex')
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex')
}

function parseDigestHeader(header = '') {
  const challenge = {}
  const raw = header.replace(/^Digest\s+/i, '')
  const regex = /([a-zA-Z0-9_-]+)=(?:"([^"]*)"|([^,\s]*))/g
  let match
  while ((match = regex.exec(raw)) !== null) {
    challenge[match[1]] = match[2] !== undefined ? match[2] : match[3]
  }
  return challenge
}

function buildDigestHeader({ method, path, username, password, challenge }) {
  const realm = challenge.realm || ''
  const nonce = challenge.nonce || ''
  const opaque = challenge.opaque
  const algorithm = (challenge.algorithm || 'MD5').toUpperCase()
  const hashFn = algorithm.startsWith('SHA-256') ? sha256 : md5

  const qopList = (challenge.qop || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  const qop = qopList.includes('auth') ? 'auth' : qopList[0] || ''

  const nc = '00000001'
  const cnonce = crypto.randomBytes(8).toString('hex')

  let ha1 = hashFn(`${username}:${realm}:${password}`)
  if (algorithm.endsWith('-SESS')) {
    ha1 = hashFn(`${ha1}:${nonce}:${cnonce}`)
  }
  const ha2 = hashFn(`${method}:${path}`)

  const response = qop
    ? hashFn(`${ha1}:${nonce}:${nc}:${cnonce}:${qop}:${ha2}`)
    : hashFn(`${ha1}:${nonce}:${ha2}`)

  const parts = [
    `username="${username}"`,
    `realm="${realm}"`,
    `nonce="${nonce}"`,
    `uri="${path}"`,
    `response="${response}"`,
  ]
  if (challenge.algorithm) parts.push(`algorithm=${challenge.algorithm}`)
  if (opaque) parts.push(`opaque="${opaque}"`)
  if (qop) {
    parts.push(`qop=${qop}`)
    parts.push(`nc=${nc}`)
    parts.push(`cnonce="${cnonce}"`)
  }
  return `Digest ${parts.join(', ')}`
}

function rawRequest({ protocol = 'http', host, port = 80, method = 'GET', path, headers = {}, body, timeout = 8000 }) {
  return new Promise((resolve, reject) => {
    const transport = protocol === 'https' ? https : http
    const payload = body ? (typeof body === 'string' ? Buffer.from(body) : body) : null

    const reqHeaders = {
      Accept: 'application/json, application/xml, text/xml, */*',
      ...headers,
    }
    if (payload) {
      reqHeaders['Content-Length'] = payload.length
      if (!reqHeaders['Content-Type']) {
        reqHeaders['Content-Type'] = 'application/json'
      }
    }

    const req = transport.request(
      {
        host,
        port: Number(port) || (protocol === 'https' ? 443 : 80),
        method,
        path,
        headers: reqHeaders,
        rejectUnauthorized: false,
        timeout,
      },
      (res) => {
        const chunks = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('end', () => {
          const rawBuffer = Buffer.concat(chunks)
          const text = rawBuffer.toString('utf8')
          resolve({
            statusCode: res.statusCode || 0,
            headers: res.headers,
            body: text,
            rawBuffer,
          })
        })
      },
    )

    req.on('timeout', () => {
      req.destroy(new Error(`Connection to ${host}:${port} timed out after ${timeout}ms`))
    })
    req.on('error', (err) => reject(err))

    if (payload) req.write(payload)
    req.end()
  })
}

export async function isapiRequest({
  ip,
  port = 80,
  protocol = 'http',
  username = 'admin',
  password = '',
  method = 'GET',
  path,
  headers = {},
  body,
  timeout = 8000,
}) {
  if (!ip) throw new Error('Device IP address is required.')

  const isMultipart = String(headers['Content-Type'] || '').startsWith('multipart/')

  // Probe without large multipart binary payload first to obtain the 401 Digest challenge cleanly
  const first = await rawRequest({
    protocol,
    host: ip,
    port,
    method,
    path,
    headers: isMultipart ? {} : headers,
    body: isMultipart ? undefined : body,
    timeout,
  })

  if (first.statusCode !== 401) {
    return first
  }

  const wwwAuth = first.headers['www-authenticate']
  const authHeader = Array.isArray(wwwAuth) ? wwwAuth.find((h) => /^Digest/i.test(h)) || wwwAuth[0] : wwwAuth

  if (!authHeader) {
    throw new Error('Device returned 401 Unauthorized without a WWW-Authenticate challenge.')
  }

  let authorization
  if (/^Digest/i.test(authHeader)) {
    const challenge = parseDigestHeader(authHeader)
    authorization = buildDigestHeader({
      method,
      path,
      username,
      password,
      challenge,
    })
  } else {
    const token = Buffer.from(`${username}:${password}`).toString('base64')
    authorization = `Basic ${token}`
  }

  return rawRequest({
    protocol,
    host: ip,
    port,
    method,
    path,
    headers: { ...headers, Authorization: authorization },
    body,
    timeout,
  })
}

/* ---------- XML & Event Helpers ---------- */

function extractXmlTag(xml, tag) {
  const match = new RegExp(`<${tag}[^>]*>([^<]*)</${tag}>`, 'i').exec(xml)
  return match ? match[1].trim() : ''
}

/**
 * Minor event codes on Hikvision DS-K1T320EFWX (Major 5 = Access Control):
 *  - 75 (0x4b): Face authentication succeeded
 *  - 38 (0x26): Fingerprint matched
 *  - 1  (0x01): Legal card authentication completed
 *  - 21 / 105 / etc.: Door/password/combined verification
 */
function verifyModeFromMinor(minor, currentVerifyMode) {
  if (minor === 75) return 'Face'
  if (minor === 38) return 'Fingerprint'
  if (minor === 1 || minor === 2) return 'Card'
  if (currentVerifyMode) {
    const m = String(currentVerifyMode).toLowerCase()
    if (m.includes('face')) return 'Face'
    if (m.includes('fp') || m.includes('finger')) return 'Fingerprint'
    if (m.includes('card')) return 'Card'
  }
  return 'Biometric'
}

function normalizeEvent(ev) {
  if (!ev) return null
  const empNo =
    ev.employeeNoString ??
    ev.employeeNo ??
    ev.cardNo ??
    ''
  const name = ev.name || ''
  if (!empNo && !name) return null
  const minor = Number(ev.minor ?? ev.subEventType)
  if (!SUCCESS_MINORS.has(minor)) {
    if (Number.isFinite(minor) && !loggedIgnoredMinors.has(minor)) {
      loggedIgnoredMinors.add(minor)
      console.log(
        `[Hikvision Bridge] Ignoring non-successful event minor=${minor} (e.g. ${name || empNo}) — not counted as attendance`,
      )
    }
    return null
  }

  const rawTime = ev.time || ev.dateTime || ''
  // Example Hikvision ISO timestamp: "2026-11-30T09:04:18+05:30"
  const datePart = rawTime.slice(0, 10)
  const timeMatch = /T(\d{2}:\d{2})/.exec(rawTime)
  const timePart = timeMatch ? timeMatch[1] : ''
  if (!datePart || !timePart) return null

  return {
    employeeNo: String(empNo).trim(),
    name: String(name).trim(),
    date: datePart,
    time: timePart,
    timestamp: rawTime,
    minor,
    verifyMode: verifyModeFromMinor(minor, ev.currentVerifyMode),
    attendanceStatus: ev.attendanceStatus || '',
    serialNo: ev.serialNo ?? '',
  }
}

/* ---------- High-Level Actions ---------- */

export async function pingDevice(config) {
  const res = await isapiRequest({
    ...config,
    method: 'GET',
    path: '/ISAPI/System/deviceInfo',
  })

  if (res.statusCode === 401) {
    throw new Error('Authentication failed (401). Check the device username and activation password.')
  }
  if (res.statusCode < 200 || res.statusCode >= 300) {
    throw new Error(`Device responded with HTTP ${res.statusCode}: ${res.body.slice(0, 160)}`)
  }

  let deviceTime = ''
  try {
    const timeRes = await isapiRequest({
      ...config,
      method: 'GET',
      path: '/ISAPI/System/time',
    })
    if (timeRes.statusCode >= 200 && timeRes.statusCode < 300) {
      deviceTime = extractXmlTag(timeRes.body, 'localTime')
    }
  } catch {
    /* ignore optional time query failure */
  }

  return {
    deviceName: extractXmlTag(res.body, 'deviceName') || 'Hikvision MinMoe Terminal',
    model: extractXmlTag(res.body, 'model') || 'DS-K1T320EFWX',
    serialNumber: extractXmlTag(res.body, 'serialNumber') || '—',
    macAddress: extractXmlTag(res.body, 'macAddress') || '—',
    firmwareVersion: extractXmlTag(res.body, 'firmwareVersion') || '—',
    deviceTime,
  }
}

async function queryAcsEventsWithCond(config, baseCond, maxPages = 15) {
  const searchID = `genlab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  const maxResults = 24
  let position = 0
  let truncated = true
  const allPunches = []

  for (let page = 0; page < maxPages; page += 1) {
    const payload = JSON.stringify({
      AcsEventCond: {
        searchID,
        searchResultPosition: position,
        maxResults,
        major: 5,
        minor: 0,
        ...baseCond,
      },
    })

    let res
    try {
      res = await isapiRequest({
        ...config,
        method: 'POST',
        path: '/ISAPI/AccessControl/AcsEvent?format=json',
        body: payload,
        timeout: 6000,
      })
    } catch (error) {
      // Keep the pages already read; the caller sees ok: false and can report it.
      if (allPunches.length === 0) throw error
      return { ok: false, statusCode: 0, body: error.message, punches: allPunches }
    }

    if (res.statusCode === 401) {
      throw new Error('Authentication failed (401). Check your Hikvision admin password.')
    }
    if (res.statusCode < 200 || res.statusCode >= 300) {
      return { ok: false, statusCode: res.statusCode, body: res.body, punches: allPunches }
    }

    let parsed
    try {
      parsed = JSON.parse(res.body)
    } catch {
      return { ok: false, statusCode: res.statusCode, body: res.body, punches: allPunches }
    }

    const acs = parsed?.AcsEvent || {}
    const rawList = acs.InfoList
    const infoList = Array.isArray(rawList) ? rawList : rawList ? [rawList] : []

    infoList.forEach((ev) => {
      const normalized = normalizeEvent(ev)
      if (normalized) {
        allPunches.push(normalized)
      }
    })

    const status = String(acs.responseStatusStrg || '').toUpperCase()
    const numMatches = Number(acs.numOfMatches || infoList.length)
    const totalMatches = Number(acs.totalMatches || 0)
    const nextPos = position + numMatches

    if (numMatches > 0 && (status === 'MORE' || (totalMatches > 0 && nextPos < totalMatches))) {
      position = nextPos
    } else {
      truncated = false
      break
    }
  }

  return { ok: true, truncated, punches: allPunches }
}

function deduplicatePunches(punches = []) {
  const seen = new Set()
  const unique = []
  punches.forEach((p) => {
    const key = `${p.employeeNo}::${p.date}::${p.time}::${p.serialNo || ''}`
    if (!seen.has(key)) {
      seen.add(key)
      unique.push(p)
    }
  })
  return unique.sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1))
}

/**
 * Reads the whole event history. Some firmware rejects certain filters, so a few variants
 * are tried; the one returning the most is used. `complete` is false if anything was cut off.
 */
async function fetchHistory(config, tzOffset, baseCond = {}) {
  const withZone = {
    startTime: `${HISTORY_START}T00:00:00${tzOffset}`,
    endTime: `${historyEnd()}T23:59:59${tzOffset}`,
  }
  const withoutZone = {
    startTime: `${HISTORY_START}T00:00:00`,
    endTime: `${historyEnd()}T23:59:59`,
  }
  const variants = [{ ...withZone, timeReverseOrder: true }, withZone, withoutZone, {}]

  let best = { ok: false, truncated: true, punches: [] }
  for (const variant of variants) {
    const res = await queryAcsEventsWithCond(
      config,
      { minor: 0, ...baseCond, ...variant },
      HISTORY_MAX_PAGES,
    ).catch(() => ({ ok: false, truncated: true, punches: [] }))
    if (res.ok && res.punches.length) {
      best = res
      break
    }
    if (res.punches.length > best.punches.length || (res.ok && !best.ok && !best.punches.length)) {
      best = res
    }
  }
  return {
    punches: deduplicatePunches(best.punches),
    complete: Boolean(best.ok && !best.truncated),
  }
}

export async function fetchEmployeeAttendanceEvents(config, employeeNo, tzOffset = '+05:30') {
  const empNo = String(employeeNo || '').trim()
  if (!empNo) return []
  return (await fetchHistory(config, tzOffset, { employeeNoString: empNo })).punches
}

export async function fetchAttendanceEvents({
  config,
  startDate,
  endDate,
  tzOffset = '+05:30',
  allHistory = false,
}) {
  if (allHistory) return (await fetchHistory(config, tzOffset)).punches

  const startTime = `${startDate}T00:00:00${tzOffset}`
  const endTime = `${endDate || startDate}T23:59:59${tzOffset}`

  let result = await queryAcsEventsWithCond(config, { startTime, endTime }, HISTORY_MAX_PAGES)
  if (!result.ok || result.punches.length === 0) {
    const fallback = await queryAcsEventsWithCond(
      config,
      {
        startTime: `${startDate}T00:00:00`,
        endTime: `${endDate || startDate}T23:59:59`,
      },
      HISTORY_MAX_PAGES,
    )
    if (fallback.ok && fallback.punches.length > 0) {
      return deduplicatePunches(fallback.punches)
    }
  }

  if (!result.ok) {
    throw new Error(`Failed to fetch events (HTTP ${result.statusCode}): ${(result.body || '').slice(0, 180)}`)
  }
  return deduplicatePunches(result.punches)
}

const MAX_FACE_BYTES = 250 * 1024

/**
 * Downloads the enrolled face picture for one Person ID from the terminal's face library
 * and returns it as a data URL ('' when there is none or it cannot be read).
 */
export async function fetchDeviceFace(config, employeeNo) {
  try {
    const res = await isapiRequest({
      ...config,
      method: 'POST',
      path: '/ISAPI/Intelligent/FDLib/FDSearch?format=json',
      body: JSON.stringify({
        searchResultPosition: 0,
        maxResults: 1,
        faceLibType: 'blackFD',
        FDID: '1',
        FPID: String(employeeNo).trim(),
      }),
      timeout: 8000,
    })
    if (res.statusCode < 200 || res.statusCode >= 300) return ''
    const match = (JSON.parse(res.body)?.MatchList || []).find(
      (m) => String(m.FPID ?? '').trim() === String(employeeNo).trim(),
    )
    if (!match?.faceURL) return ''

    // faceURL points at the terminal itself; fetch its path with the same login.
    const facePath = (() => {
      try {
        const u = new URL(match.faceURL)
        return `${u.pathname}${u.search}`
      } catch {
        return String(match.faceURL)
      }
    })()
    const pic = await isapiRequest({ ...config, method: 'GET', path: facePath, timeout: 10000 })
    if (pic.statusCode < 200 || pic.statusCode >= 300) return ''
    const jpeg = extractJpegFromBuffer(pic.rawBuffer)
    if (!jpeg || jpeg.length > MAX_FACE_BYTES) return ''
    return `data:image/jpeg;base64,${jpeg.toString('base64')}`
  } catch {
    return ''
  }
}

/** Adds `photoURL` to device users that have a face enrolled (one at a time: the terminal is slow). */
export async function attachDeviceFaces(config, users) {
  for (const user of users) {
    if (user.employeeNo && user.numOfFace > 0 && !user.photoURL) {
      user.photoURL = await fetchDeviceFace(config, user.employeeNo)
    }
  }
  return users
}

export async function fetchDeviceUsers(config) {
  const searchID = `genlab-users-${Date.now()}`
  // DS-K1T320EFWX returns up to 10 user records per page; paginate until all totalMatches are fetched.
  const maxResults = 10
  let position = 0
  const userMap = new Map()

  for (let page = 0; page < 50; page += 1) {
    const payload = JSON.stringify({
      UserInfoSearchCond: {
        searchID,
        searchResultPosition: position,
        maxResults,
      },
    })

    const res = await isapiRequest({
      ...config,
      method: 'POST',
      path: '/ISAPI/AccessControl/UserInfo/Search?format=json',
      body: payload,
      timeout: 12000,
    })

    if (res.statusCode === 401) {
      throw new Error('Authentication failed (401).')
    }
    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw new Error(`Failed to list device users (HTTP ${res.statusCode}): ${res.body.slice(0, 160)}`)
    }

    const parsed = JSON.parse(res.body)
    const searchObj = parsed?.UserInfoSearch || {}
    const list = searchObj.UserInfo || []
    const users = Array.isArray(list) ? list : list ? [list] : []

    users.forEach((u) => {
      if (!u || (!u.employeeNo && !u.name)) return
      const empNo = String(u.employeeNo || '').trim()
      const key = empNo || String(u.name || '').trim()
      userMap.set(key, {
        employeeNo: empNo,
        name: String(u.name || '').trim(),
        userType: u.userType || 'normal',
        numOfFace: Number(u.numOfFace ?? 0),
        numOfFP: Number(u.numOfFP ?? 0),
        numOfCard: Number(u.numOfCard ?? 0),
      })
    })

    const status = String(searchObj.responseStatusStrg || '').toUpperCase()
    const numMatches = Number(searchObj.numOfMatches || users.length)
    const totalMatches = Number(searchObj.totalMatches || 0)
    const nextPos = position + numMatches

    if (numMatches > 0 && (status === 'MORE' || (totalMatches > 0 && nextPos < totalMatches))) {
      position = nextPos
    } else {
      break
    }
  }

  return [...userMap.values()]
}

/** The device user with exactly this Person ID, or null. */
export async function fetchDeviceUser(config, employeeNo) {
  const res = await isapiRequest({
    ...config,
    method: 'POST',
    path: '/ISAPI/AccessControl/UserInfo/Search?format=json',
    body: JSON.stringify({
      UserInfoSearchCond: {
        searchID: `genlab-one-${Date.now()}`,
        searchResultPosition: 0,
        maxResults: 1,
        EmployeeNoList: [{ employeeNo: String(employeeNo).trim() }],
      },
    }),
    timeout: 8000,
  })
  if (res.statusCode === 401) throw new Error('Authentication failed (401).')
  if (res.statusCode < 200 || res.statusCode >= 300) {
    throw new Error(`Could not look up Person ID ${employeeNo} (HTTP ${res.statusCode}).`)
  }
  const list = JSON.parse(res.body)?.UserInfoSearch?.UserInfo
  const users = Array.isArray(list) ? list : list ? [list] : []
  const user = users.find((u) => String(u.employeeNo).trim() === String(employeeNo).trim())
  return user ? { employeeNo: String(user.employeeNo).trim(), name: String(user.name || '').trim() } : null
}

/**
 * Creates or updates people on the terminal, identified ONLY by exact Person ID.
 * An existing person is updated only when it is clearly the same person (same name, or the
 * name we last synced); otherwise it is reported as a conflict and left untouched,
 * unless `force` is set because a user confirmed it.
 * Each employee: { employeeNo, name, expectedName?, force?, cardNo?, password? }
 */
export async function pushUsersToDevice(config, employees = []) {
  const results = []

  for (const emp of employees) {
    const employeeNo = String(emp.employeeNo || '').trim()
    const name = String(emp.name || '').trim().replace(/\s+/g, ' ')
    if (!employeeNo || !name) {
      results.push({ employeeNo, name, ok: false, error: 'A Person ID and a name are both required.' })
      continue
    }

    let existing
    try {
      existing = await fetchDeviceUser(config, employeeNo)
    } catch (err) {
      results.push({ employeeNo, name, ok: false, error: err.message })
      continue
    }

    if (existing && !emp.force) {
      const relation = compareWithDeviceUser({ name, deviceName: emp.expectedName }, existing)
      if (relation === 'conflict') {
        results.push({
          employeeNo,
          name,
          ok: false,
          conflict: true,
          nameOnDevice: existing.name,
          error: `Person ID ${employeeNo} already belongs to "${existing.name}" on the device. Nothing was changed.`,
        })
        continue
      }
    }

    const userInfo = {
      employeeNo,
      name,
      userType: 'normal',
      Valid: {
        enable: true,
        beginTime: '2020-01-01T00:00:00',
        endTime: '2037-12-31T23:59:59',
        timeType: 'local',
      },
      doorRight: '1',
      RightPlan: [{ doorNo: 1, planTemplateNo: '1' }],
    }
    if (emp.password) userInfo.password = String(emp.password).trim()
    const userPayload = JSON.stringify({ UserInfo: userInfo })

    let res = null
    let action = 'unchanged'
    if (!existing) {
      // Create only: if the ID was taken in the meantime the device refuses instead of overwriting.
      res = await isapiRequest({
        ...config,
        method: 'POST',
        path: '/ISAPI/AccessControl/UserInfo/Record?format=json',
        body: userPayload,
      })
      action = 'created'
    } else if (!sameName(existing.name, name) || emp.password) {
      res = await isapiRequest({
        ...config,
        method: 'PUT',
        path: '/ISAPI/AccessControl/UserInfo/Modify?format=json',
        body: userPayload,
      })
      action = 'updated'
    }
    const ok = !res || (res.statusCode >= 200 && res.statusCode < 300)

    if (emp.cardNo && ok) {
      await isapiRequest({
        ...config,
        method: 'PUT',
        path: '/ISAPI/AccessControl/CardInfo/SetUp?format=json',
        body: JSON.stringify({
          CardInfo: { employeeNo, cardNo: String(emp.cardNo).trim(), cardType: 'normalCard' },
        }),
      }).catch(() => {})
    }

    results.push({
      employeeNo,
      name,
      action,
      ok,
      statusCode: res?.statusCode ?? 200,
      ...(ok ? {} : { error: `Device refused (HTTP ${res.statusCode}): ${String(res.body).slice(0, 160)}` }),
    })
  }

  return results
}

export async function deleteUserFromDevice(config, employeeNo) {
  const payload = JSON.stringify({
    UserInfoDetail: {
      mode: 'byEmployeeNo',
      EmployeeNoList: [{ employeeNo: String(employeeNo).trim() }],
    },
  })

  const res = await isapiRequest({
    ...config,
    method: 'PUT',
    path: '/ISAPI/AccessControl/UserInfoDetail/Delete?format=json',
    body: payload,
  })

  return {
    ok: res.statusCode >= 200 && res.statusCode < 300,
    statusCode: res.statusCode,
  }
}

/**
 * Uploads a JPEG face image (base64 data URL) for an employeeNo to Hikvision DS-K1T320EFWX
 * via multipart/form-data to /ISAPI/Intelligent/FDLib/FDSetUp?format=json (or FaceDataRecord).
 */
export async function uploadFaceToDevice(config, { employeeNo, faceBase64 }) {
  const cleanBase64 = String(faceBase64 || '').replace(/^data:image\/[a-zA-Z+]+;base64,/, '')
  const imageBuffer = Buffer.from(cleanBase64, 'base64')
  if (!imageBuffer.length) {
    throw new Error('Invalid face image data.')
  }

  const empNo = String(employeeNo).trim()
  // Brief pause so the terminal finishes indexing a newly created UserInfo record before binding face data
  await new Promise((r) => setTimeout(r, 350))

  // First clear any existing face for this FPID so re-uploading never fails with duplicate face record
  const deleteFacePayload = JSON.stringify({
    FPID: [{ value: empNo }],
  })
  await isapiRequest({
    ...config,
    method: 'PUT',
    path: '/ISAPI/Intelligent/FDLib/FDSearch/Delete?format=json&FDID=1&faceLibType=blackFD',
    body: deleteFacePayload,
  }).catch(() => {})

  const boundary = `----HikvisionBoundary${crypto.randomBytes(6).toString('hex')}`
  const metaJson = JSON.stringify({
    faceLibType: 'blackFD',
    FDID: '1',
    FPID: empNo,
  })

  const buildMultipart = (imageFieldName = 'img') => {
    const headerPart = Buffer.from(
      `--${boundary}\r\n` +
        'Content-Disposition: form-data; name="FaceDataRecord"\r\n' +
        'Content-Type: application/json\r\n\r\n' +
        `${metaJson}\r\n` +
        `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="${imageFieldName}"; filename="face.jpg"\r\n` +
        'Content-Type: image/jpeg\r\n\r\n',
      'utf8',
    )
    const footerPart = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8')
    return Buffer.concat([headerPart, imageBuffer, footerPart])
  }

  // 1. Try PUT /ISAPI/Intelligent/FDLib/FDSetUp?format=json (upserts face for FPID)
  let res = await isapiRequest({
    ...config,
    method: 'PUT',
    path: '/ISAPI/Intelligent/FDLib/FDSetUp?format=json',
    headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` },
    body: buildMultipart('img'),
    timeout: 15000,
  })

  // 2. Fallback: POST /ISAPI/Intelligent/FDLib/FaceDataRecord?format=json with "img"
  if (res.statusCode < 200 || res.statusCode >= 300) {
    res = await isapiRequest({
      ...config,
      method: 'POST',
      path: '/ISAPI/Intelligent/FDLib/FaceDataRecord?format=json',
      headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` },
      body: buildMultipart('img'),
      timeout: 15000,
    })
  }

  // 3. Fallback: POST /ISAPI/Intelligent/FDLib/FaceDataRecord?format=json with "FaceImage"
  if (res.statusCode < 200 || res.statusCode >= 300) {
    res = await isapiRequest({
      ...config,
      method: 'POST',
      path: '/ISAPI/Intelligent/FDLib/FaceDataRecord?format=json',
      headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` },
      body: buildMultipart('FaceImage'),
      timeout: 15000,
    })
  }

  if (res.statusCode < 200 || res.statusCode >= 300) {
    throw new Error(`Face upload rejected by terminal (HTTP ${res.statusCode}): ${res.body.slice(0, 180)}`)
  }

  return { ok: true, statusCode: res.statusCode }
}

function extractJpegFromBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4) return null
  const start = buf.indexOf(Buffer.from([0xff, 0xd8, 0xff]))
  if (start === -1) return null
  const end = buf.lastIndexOf(Buffer.from([0xff, 0xd9]))
  if (end === -1 || end <= start) return null
  return buf.subarray(start, end + 2)
}

/**
 * Triggers the physical DS-K1T320EFWX camera to capture a face JPEG and returns it as base64 data URL.
 */
export async function captureFaceOnDevice(config) {
  const xmlPayload =
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<CaptureFaceDataCond xmlns="http://www.isapi.org/ver20/XMLSchema" version="2.0">' +
    '<captureInfrared>false</captureInfrared>' +
    '<dataType>binary</dataType>' +
    '</CaptureFaceDataCond>'

  // 1. Try ISAPI CaptureFaceData (prompts terminal screen camera and returns captured face JPEG)
  const res = await isapiRequest({
    ...config,
    method: 'POST',
    path: '/ISAPI/AccessControl/CaptureFaceData',
    headers: { 'Content-Type': 'application/xml' },
    body: xmlPayload,
    timeout: 20000,
  }).catch(() => null)

  if (res && res.statusCode >= 200 && res.statusCode < 300) {
    const jpeg = extractJpegFromBuffer(res.rawBuffer)
    if (jpeg) {
      return {
        ok: true,
        faceBase64: `data:image/jpeg;base64,${jpeg.toString('base64')}`,
      }
    }
  }

  // 2. Fallback: live camera snapshot from channel 101 or channel 1
  for (const chPath of ['/ISAPI/Streaming/channels/101/picture', '/ISAPI/Streaming/channels/1/picture']) {
    const snap = await isapiRequest({
      ...config,
      method: 'GET',
      path: chPath,
      timeout: 10000,
    }).catch(() => null)
    if (snap && snap.statusCode >= 200 && snap.statusCode < 300) {
      const jpeg = extractJpegFromBuffer(snap.rawBuffer)
      if (jpeg) {
        return {
          ok: true,
          faceBase64: `data:image/jpeg;base64,${jpeg.toString('base64')}`,
        }
      }
    }
  }

  throw new Error(
    'Could not capture from terminal camera (make sure a face is in front of the DS-K1T320EFWX, or use your computer/phone camera instead).',
  )
}

/**
 * Fast 1-page poll for live attendance scans on the terminal.
 * Checks the terminal's own clock date (via /ISAPI/System/time) + today's date
 * so live face/fingerprint scans appear in the app within seconds even if the Mac clock differs.
 */
export async function fetchLatestLivePunches(config, tzOffset = '+05:30') {
  let deviceDate = ''
  let deviceTz = tzOffset
  try {
    const timeRes = await isapiRequest({
      ...config,
      method: 'GET',
      path: '/ISAPI/System/time',
      timeout: 4000,
    })
    if (timeRes.statusCode >= 200 && timeRes.statusCode < 300) {
      const localTime = extractXmlTag(timeRes.body, 'localTime')
      if (localTime && localTime.length >= 10) {
        deviceDate = localTime.slice(0, 10)
        const tzMatch = /([+-]\d{2}:\d{2})$/.exec(localTime)
        if (tzMatch) deviceTz = tzMatch[1]
      }
    }
  } catch {
    /* ignore */
  }

  const startYear = deviceDate ? deviceDate.slice(0, 4) : HISTORY_START.slice(0, 4)
  const endDate = deviceDate || historyEnd()

  // Fetch the newest 2 pages of events (timeReverseOrder: true)
  let res = await queryAcsEventsWithCond(
    config,
    {
      minor: 0,
      startTime: `${startYear}-01-01T00:00:00${deviceTz}`,
      endTime: `${endDate}T23:59:59${deviceTz}`,
      timeReverseOrder: true,
    },
    3,
  ).catch(() => ({ ok: false, punches: [] }))

  if (!res.ok || res.punches.length === 0) {
    res = await queryAcsEventsWithCond(
      config,
      {
        minor: 0,
        startTime: `${ deviceDate || HISTORY_START }T00:00:00${deviceTz}`,
        endTime: `${endDate}T23:59:59${deviceTz}`,
      },
      5,
    ).catch(() => ({ ok: false, punches: [] }))
  }

  // Drain any queued webhook pushes too
  const drained = webhookQueue.splice(0, webhookQueue.length)
  return deduplicatePunches([...drained, ...(res.punches || [])])
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function sendJson(res, status, data) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  res.end(JSON.stringify(data))
}

/** Returns the balanced {...} starting at `start`, or '' (braces inside strings are ignored). */
function readJsonObject(text, start, maxLength = 64 * 1024) {
  let depth = 0
  let inString = false
  const end = Math.min(text.length, start + maxLength)
  for (let i = start; i < end; i += 1) {
    const ch = text[i]
    if (inString) {
      if (ch === '\\') i += 1
      else if (ch === '"') inString = false
    } else if (ch === '"') inString = true
    else if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) return text.slice(start, i + 1)
    }
  }
  return ''
}

/**
 * Finds the attendance event in a pushed message. The device sends plain JSON, or
 * multipart/form-data that may also contain a photo, so each JSON object is read on its own.
 */
export function parseHikvisionWebhookPayload(rawBody = '') {
  let start = rawBody.indexOf('{')
  for (let tries = 0; start !== -1 && tries < 200; tries += 1) {
    const block = readJsonObject(rawBody, start)
    let parsed = null
    if (block) {
      try {
        parsed = JSON.parse(block)
      } catch {
        /* not JSON (e.g. photo bytes) — keep looking */
      }
    }
    if (parsed) {
      const event = parsed.AccessControllerEvent || parsed.AcsEvent || parsed
      const punch = normalizeEvent({ ...event, time: parsed.dateTime || event.time })
      if (punch) return punch
    }
    start = rawBody.indexOf('{', start + (parsed ? block.length : 1))
  }
  return null
}

export function createHikvisionMiddleware() {
  return async (req, res, next) => {
    const url = new URL(req.url || '/', 'http://localhost')
    if (!url.pathname.startsWith('/api/hikvision')) {
      if (typeof next === 'function') return next()
      return sendJson(res, 404, { ok: false, error: 'Not found' })
    }

    if (req.method === 'OPTIONS') {
      return sendJson(res, 200, { ok: true })
    }

    try {
      if (url.pathname === '/api/hikvision/webhook' && req.method === 'GET') {
        return sendJson(res, 200, {
          ok: true,
          service: 'GenLab Hikvision DS-K1T320EFWX Cloud Webhook',
          status: 'listening',
        })
      }

      if (url.pathname === '/api/hikvision/webhook' && req.method === 'POST') {
        const raw = await readBody(req)
        const punch = parseHikvisionWebhookPayload(raw)
        let cloudResult = null
        if (punch) {
          cloudResult = await writePunchToSupabase(punch).catch(() => null)
          // Only queue for browser if not already written directly to Supabase
          if (!cloudResult?.syncedToSupabase) {
            webhookQueue.push(punch)
            if (webhookQueue.length > MAX_WEBHOOK_QUEUE) webhookQueue.shift()
          }
        }
        return sendJson(res, 200, {
          ok: true,
          received: Boolean(punch),
          punch,
          ...(cloudResult || {}),
        })
      }

      if (url.pathname === '/api/hikvision/auth-token' && req.method === 'POST') {
        return sendJson(res, 200, { ok: true })
      }

      if (url.pathname === '/api/hikvision/webhook-events' && req.method === 'GET') {
        const drained = webhookQueue.splice(0, webhookQueue.length)
        return sendJson(res, 200, { ok: true, punches: drained })
      }

      const raw = await readBody(req)
      const body = raw ? JSON.parse(raw) : {}

      if (url.pathname === '/api/hikvision/latest-punches' && req.method === 'POST') {
        const cfg = body.config || body
        const tzOffset = body.tzOffset || '+05:30'
        if (shouldUseHcc(cfg)) {
          const today = new Date()
          const yesterday = new Date(Date.now() - 86400000)
          const iso = (d) =>
            `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
          const punches = await hccFetchAttendanceEvents(cfg, {
            startDate: iso(yesterday),
            endDate: iso(today),
            tzOffset,
          })
          return sendJson(res, 200, { ok: true, punches, mode: 'hik-cloud' })
        }
        const punches = await fetchLatestLivePunches(cfg, tzOffset)
        return sendJson(res, 200, { ok: true, punches })
      }

      if (url.pathname === '/api/hikvision/ping' && req.method === 'POST') {
        const cfg = body.config || body
        const info = shouldUseHcc(cfg) ? await hccPingDevice(cfg) : await pingDevice(cfg)
        return sendJson(res, 200, { ok: true, deviceInfo: info, mode: shouldUseHcc(cfg) ? 'hik-cloud' : 'lan' })
      }

      if (url.pathname === '/api/hikvision/events' && req.method === 'POST') {
        const cfg = body.config || body
        const tzOffset = body.tzOffset || '+05:30'

        if (shouldUseHcc(cfg)) {
          const users = await hccListPersons(cfg).catch(() => [])
          const nameByNo = new Map(users.map((u) => [String(u.employeeNo).trim().toLowerCase(), u.name]))
          let punches = await hccFetchAttendanceEvents(cfg, {
            startDate: body.startDate,
            endDate: body.endDate,
            tzOffset,
            allHistory: Boolean(body.allHistory),
          })
          punches = punches.map((p) => ({
            ...p,
            name: p.name || nameByNo.get(String(p.employeeNo).trim().toLowerCase()) || '',
          }))
          if (body.employeeNo || body.name) {
            const wantNo = String(body.employeeNo || '').trim().toLowerCase()
            const wantName = String(body.name || '').trim().toLowerCase()
            punches = punches.filter(
              (p) =>
                (wantNo && String(p.employeeNo || '').trim().toLowerCase() === wantNo) ||
                (wantName && String(p.name || '').trim().toLowerCase() === wantName),
            )
          }
          return sendJson(res, 200, { ok: true, punches, mode: 'hik-cloud' })
        }

        // When querying for a specific employee (from EmployeeDetailPage), resolve their true employeeNo from device UserInfo as well
        if (body.employeeNo || body.name) {
          const users = await fetchDeviceUsers(cfg).catch(() => [])
          const nameByNo = new Map(users.map((u) => [String(u.employeeNo).trim(), u.name]))
          const wantName = String(body.name || '').trim().toLowerCase()
          const matchedDevUser =
            (wantName && users.find((u) => String(u.name || '').trim().toLowerCase() === wantName)) ||
            users.find((u) => String(u.employeeNo).trim() === String(body.employeeNo || '').trim())

          const candidateNos = [
            ...new Set(
              [
                matchedDevUser?.employeeNo,
                body.employeeNo,
              ]
                .map((v) => String(v || '').trim())
                .filter(Boolean),
            ),
          ]

          const collected = []
          for (const empNo of candidateNos) {
            const list = await fetchEmployeeAttendanceEvents(cfg, empNo, tzOffset).catch(() => [])
            if (list.length) collected.push(...list)
          }

          // Fallback: if direct employeeNo filter on device returned 0, pull general history and filter in Node
          if (collected.length === 0) {
            const allPunches = await fetchAttendanceEvents({
              config: cfg,
              tzOffset,
              allHistory: true,
            }).catch(() => [])
            collected.push(...allPunches)
          }

          const enriched = deduplicatePunches(collected).map((p) => ({
            ...p,
            name: p.name || nameByNo.get(String(p.employeeNo).trim()) || '',
          }))

          const wantNums = candidateNos
            .map((n) => (n.replace(/\D/g, '') ? Number(n.replace(/\D/g, '')) : null))
            .filter((n) => n != null)

          const filtered = enriched.filter((p) => {
            const no = String(p.employeeNo || '').trim()
            if (candidateNos.includes(no)) return true
            const noDigits = no.replace(/\D/g, '')
            if (noDigits && wantNums.includes(Number(noDigits))) return true
            return Boolean(wantName && String(p.name || '').trim().toLowerCase() === wantName)
          })

          return sendJson(res, 200, { ok: true, punches: filtered })
        }

        const punches = await fetchAttendanceEvents({
          config: cfg,
          startDate: body.startDate,
          endDate: body.endDate,
          tzOffset,
          allHistory: Boolean(body.allHistory),
        })
        return sendJson(res, 200, { ok: true, punches })
      }

      if (url.pathname === '/api/hikvision/full-dump' && req.method === 'POST') {
        const cfg = body.config || body
        const tzOffset = body.tzOffset || '+05:30'

        if (shouldUseHcc(cfg)) {
          const [deviceInfo, users, punches] = await Promise.all([
            hccPingDevice(cfg).catch(() => null),
            hccListPersons(cfg, { includePhotos: true }).catch(() => []),
            hccFetchAttendanceEvents(cfg, { tzOffset, allHistory: true }).catch(() => []),
          ])
          const nameByNo = new Map(users.map((u) => [String(u.employeeNo).trim().toLowerCase(), u.name]))
          const enrichedPunches = punches.map((p) => ({
            ...p,
            name: p.name || nameByNo.get(String(p.employeeNo).trim().toLowerCase()) || '',
          }))
          return sendJson(res, 200, {
            ok: true,
            mode: 'hik-cloud',
            deviceInfo,
            users,
            punches: enrichedPunches,
          })
        }

        // Run sequentially so the embedded DS-K1T320EFWX HTTP server is never overwhelmed by concurrent Digest sockets
        const deviceInfo = await pingDevice(cfg).catch(() => null)
        const users = await fetchDeviceUsers(cfg)
          .then((list) => attachDeviceFaces(cfg, list))
          .catch(() => [])
        const { punches: generalPunches, complete } = await fetchHistory(cfg, tzOffset)

        // Enrich punch names from enrolled device users when an older event only logged employeeNo
        const nameByNo = new Map(users.map((u) => [String(u.employeeNo).trim(), u.name]))
        const enrichedPunches = generalPunches.map((p) => ({
          ...p,
          name: p.name || nameByNo.get(String(p.employeeNo).trim()) || '',
        }))
        return sendJson(res, 200, {
          ok: true,
          deviceInfo,
          users,
          punches: enrichedPunches,
          historyComplete: complete,
        })
      }

      if (url.pathname === '/api/hikvision/users' && req.method === 'POST') {
        const cfg = body.config || body
        const users = shouldUseHcc(cfg) ? await hccListPersons(cfg) : await fetchDeviceUsers(cfg)
        return sendJson(res, 200, { ok: true, users })
      }

      if (url.pathname === '/api/hikvision/push-users' && req.method === 'POST') {
        const cfg = body.config || {}
        const results = shouldUseHcc(cfg)
          ? await hccPushUsers(cfg, body.employees)
          : await pushUsersToDevice(cfg, body.employees)
        return sendJson(res, 200, { ok: true, results })
      }

      if (url.pathname === '/api/hikvision/delete-user' && req.method === 'POST') {
        const cfg = body.config || {}
        const result = shouldUseHcc(cfg)
          ? await hccDeletePerson(cfg, body.employeeNo)
          : await deleteUserFromDevice(cfg, body.employeeNo)
        return sendJson(res, 200, { ok: true, result })
      }

      if (url.pathname === '/api/hikvision/upload-face' && req.method === 'POST') {
        const cfg = body.config || {}
        if (shouldUseHcc(cfg)) {
          const result = await hccUploadFace(cfg, body.employeeNo, body.faceBase64)
          return sendJson(res, 200, { ok: true, result })
        }
        const result = await uploadFaceToDevice(cfg, {
          employeeNo: body.employeeNo,
          faceBase64: body.faceBase64,
        })
        return sendJson(res, 200, { ok: true, result })
      }

      if (url.pathname === '/api/hikvision/capture-face' && req.method === 'POST') {
        const result = await captureFaceOnDevice(body.config, {
          employeeNo: body.employeeNo,
        })
        return sendJson(res, 200, { ok: true, result })
      }

      return sendJson(res, 404, { ok: false, error: `Unknown endpoint ${url.pathname}` })
    } catch (err) {
      let message = err?.message || 'Unable to communicate with Hikvision terminal.'
      if (err?.code === 'EHOSTUNREACH' || message.includes('EHOSTUNREACH')) {
        message =
          `${message} — On macOS, enable System Settings → Privacy & Security → Local Network for your terminal/IDE, and verify the device is connected to the same Wi-Fi (not Guest Wi-Fi).`
      }
      return sendJson(res, 502, {
        ok: false,
        error: message,
      })
    }
  }
}

/* ---------- Standalone CLI mode (`npm run bridge`) ---------- */

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]
if (isMain) {
  const port = Number(process.env.HIKVISION_BRIDGE_PORT || 4000)
  const middleware = createHikvisionMiddleware()
  const server = http.createServer((req, res) => middleware(req, res))
  server.listen(port, '0.0.0.0', () => {
    console.log(`[Hikvision DS-K1T320EFWX Bridge] Listening on http://0.0.0.0:${port}/api/hikvision`)
    console.log(`[Hikvision Webhook Receiver]     POST http://<your-pc-lan-ip>:${port}/api/hikvision/webhook`)
  })
}

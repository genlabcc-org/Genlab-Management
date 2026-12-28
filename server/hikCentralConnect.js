import { loadLocalEnv } from './hikvisionCloudSync.js'
import { compareWithDeviceUser, normalizeId, sameName } from '../src/utils/personIdentity.js'

/**
 * Hik-Connect / HikCentral Connect India OpenAPI Client
 * Default domain: https://iind.hikcentralconnect.com
 *
 * Works from ANY network (cloud-to-cloud) — no same Wi-Fi, no port forwarding, no office PC required.
 */

const DEFAULT_HCC_DOMAIN = 'https://iind.hikcentralconnect.com'

let tokenCache = {
  key: '',
  accessToken: '',
  areaDomain: DEFAULT_HCC_DOMAIN,
  expireAt: 0,
}

/**
 * Keys and cloud address come only from the server environment. Taking the address from a
 * request would let the caller have the keys sent to a server of their choice.
 */
export function resolveHccCredentials() {
  loadLocalEnv()
  const appKey = String(
    process.env.HIK_CLOUD_APP_KEY || process.env.HIKCLOUD_APP_KEY || '',
  ).trim()
  const secretKey = String(
    process.env.HIK_CLOUD_SECRET_KEY || process.env.HIKCLOUD_SECRET_KEY || '',
  ).trim()
  const rawDomain = String(process.env.HIK_CLOUD_DOMAIN || DEFAULT_HCC_DOMAIN)
    .trim()
    .replace(/\/+$/, '')
  const domain =
    rawDomain && !/^https?:\/\//i.test(rawDomain) ? `https://${rawDomain}` : rawDomain

  return {
    enabled: Boolean(appKey && secretKey),
    appKey,
    secretKey,
    domain: domain || DEFAULT_HCC_DOMAIN,
  }
}

async function getAccessToken() {
  const { appKey, secretKey, domain } = resolveHccCredentials()
  if (!appKey || !secretKey) {
    throw new Error('Missing Hik-Connect OpenAPI App Key or Secret Key.')
  }

  const cacheKey = `${domain}::${appKey}`
  if (
    tokenCache.key === cacheKey &&
    tokenCache.accessToken &&
    Date.now() < tokenCache.expireAt - 60_000
  ) {
    return {
      accessToken: tokenCache.accessToken,
      areaDomain: tokenCache.areaDomain,
    }
  }

  const res = await fetch(`${domain}/api/hccgw/platform/v1/token/get`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ appKey, secretKey }),
    signal: AbortSignal.timeout(12000),
  })

  if (!res.ok) {
    throw new Error(`Hik-Connect token request failed (HTTP ${res.status}).`)
  }

  const json = await res.json()
  if (String(json.errorCode) !== '0' || !json.data?.accessToken) {
    throw new Error(
      `Hik-Connect authentication failed (errorCode=${json.errorCode}): ${json.message || 'Check App Key and Secret Key.'}`,
    )
  }

  const expireTimeSec = Number(json.data.expireTime || 0)
  const expireAt =
    expireTimeSec > 1e12
      ? expireTimeSec
      : expireTimeSec > 0
        ? expireTimeSec * 1000
        : Date.now() + 6 * 24 * 3600 * 1000

  tokenCache = {
    key: cacheKey,
    accessToken: json.data.accessToken,
    areaDomain: (json.data.areaDomain || domain).replace(/\/+$/, ''),
    expireAt,
  }

  return {
    accessToken: tokenCache.accessToken,
    areaDomain: tokenCache.areaDomain,
  }
}

async function hccPost(path, payload = {}) {
  const { accessToken, areaDomain } = await getAccessToken()
  const res = await fetch(`${areaDomain}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Token: accessToken,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  })

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Hik-Connect API ${path} failed (HTTP ${res.status}): ${text.slice(0, 160)}`)
  }

  const json = await res.json()
  if (json.errorCode !== undefined && String(json.errorCode) !== '0') {
    throw new Error(
      `Hik-Connect API error (${json.errorCode}): ${json.message || JSON.stringify(json).slice(0, 160)}`,
    )
  }
  return json.data || {}
}

/* ---------- High-Level Cloud Operations ---------- */

export async function hccPingDevice() {
  const data = await hccPost('/api/hccgw/resource/v1/devices/get', {
    pageIndex: 1,
    pageSize: 20,
  })
  const devices = Array.isArray(data.device) ? data.device : []
  const dev =
    devices.find((d) => String(d.category || '').toLowerCase().includes('access')) || devices[0]

  if (!dev) {
    return {
      deviceName: 'Hik-Connect Cloud (No device bound yet)',
      model: 'HikCentral Connect',
      serialNumber: '—',
      macAddress: 'Cloud OpenAPI',
      firmwareVersion: '—',
      onlineStatus: 0,
      source: 'hik-cloud',
    }
  }

  return {
    deviceId: dev.id,
    deviceName: dev.name || dev.type || 'Hikvision Cloud Terminal',
    model: dev.type || 'DS-K1T320EFWX',
    serialNumber: dev.serialNo || '—',
    macAddress: dev.onlineStatus === 1 ? 'Online (Hik-Connect Cloud)' : 'Offline (Hik-Connect Cloud)',
    firmwareVersion: dev.version || '—',
    onlineStatus: dev.onlineStatus,
    source: 'hik-cloud',
  }
}

async function fetchPhotoAsDataUrl(url) {
  if (!url) return ''
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) })
    if (!res.ok) return ''
    const contentType = res.headers.get('content-type') || 'image/jpeg'
    const buf = Buffer.from(await res.arrayBuffer())
    if (!buf.length || buf.length > 250 * 1024) return ''
    return `data:${contentType.split(';')[0]};base64,${buf.toString('base64')}`
  } catch {
    return ''
  }
}

export async function hccListPersons({ includePhotos = false } = {}) {
  const all = []
  const pageSize = 50

  for (let pageIndex = 1; pageIndex <= 20; pageIndex += 1) {
    const data = await hccPost('/api/hccgw/person/v1/persons/list', {
      pageIndex,
      pageSize,
    })
    const list = Array.isArray(data.personList) ? data.personList : []

    list.forEach((item) => {
      const info = item.personInfo || item
      if (!info) return
      const fullName = [info.firstName, info.lastName].filter(Boolean).join(' ').trim()
      const employeeNo = String(info.personCode || info.personId || '').trim()
      all.push({
        hccPersonId: String(info.personId || ''),
        employeeNo,
        name: fullName,
        phone: String(info.phone || '').trim(),
        email: String(info.email || '').trim(),
        photoUrl: info.headPicUrl || '',
        photoURL: '',
        groupId: String(info.groupId || '1'),
        gender: info.gender,
        startDate: info.startDate || '',
        endDate: info.endDate || '',
        numOfFace: info.headPicUrl ? 1 : 0,
        numOfFP: Array.isArray(item.fingerList) ? item.fingerList.length : 0,
        numOfCard: Array.isArray(item.cardList) ? item.cardList.length : 0,
      })
    })

    const total = Number(data.totalCount ?? data.totalNum ?? 0)
    if (list.length < pageSize || (total > 0 && all.length >= total)) {
      break
    }
  }

  if (includePhotos) {
    await Promise.all(
      all.map(async (person) => {
        if (!person.photoUrl) return
        const dataUrl = await fetchPhotoAsDataUrl(person.photoUrl)
        if (dataUrl) person.photoURL = dataUrl
      }),
    )
  }

  return all
}

/**
 * Cloud access-record meanings, checked against the device's own event log:
 *   swipeAuthResult 1 = the device accepted the person (e.g. type 110013 "Authenticated via Face")
 *   swipeAuthResult 0 = rejected (e.g. type 110533 "Face Anti-Spoofing" failure) or a door event
 * Only accepted scans count as attendance.
 */
export function isAcceptedHccRecord(ev) {
  return Number(ev?.swipeAuthResult) === 1
}

const HCC_VERIFY_MODES = { 110013: 'Face' }

function verifyModeFromHccEvent(ev) {
  return HCC_VERIFY_MODES[Number(ev.eventType)] || 'Biometric'
}

function normalizeHccEvent(ev) {
  if (!ev) return null
  // Rejected attempts (anti-spoofing, unknown face…) and door events are not attendance.
  if (!isAcceptedHccRecord(ev)) return null

  const base = ev.personInfo?.baseInfo || {}
  const empNo = String(base.personCode || ev.personInfo?.id || ev.cardNumber || '').trim()
  const name = [base.firstName, base.lastName].filter(Boolean).join(' ').trim()
  if (!empNo && !name) return null

  const rawTime = ev.deviceTime || ev.occurTime || ''
  const datePart = rawTime.slice(0, 10)
  const timeMatch = /T(\d{2}:\d{2})/.exec(rawTime)
  const timePart = timeMatch ? timeMatch[1] : ''
  if (!datePart || !timePart) return null

  return {
    employeeNo: empNo,
    hccPersonId: String(ev.personInfo?.id || ''),
    name,
    date: datePart,
    time: timePart,
    timestamp: rawTime,
    eventType: ev.eventType,
    verifyMode: verifyModeFromHccEvent(ev),
    serialNo: ev.recordGuid || ev.devSerialNo || '',
  }
}

/** Limits for one history read, so it always ends before the 60 s server limit. */
const EVENTS_PAGE_SIZE = 200
const EVENTS_MAX_PAGES = 200
const EVENTS_TIME_BUDGET_MS = 40_000

/** Scans in a date range. `complete` is false when a limit stopped the read early. */
export async function hccFetchAttendanceHistory(
  { startDate, endDate, tzOffset = '+05:30', allHistory = false } = {},
) {
  const now = new Date()
  const iso = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

  const resolvedEnd = endDate || iso(now)
  const resolvedStart =
    startDate ||
    (allHistory
      ? iso(new Date(now.getTime() - 90 * 86400000))
      : resolvedEnd)

  // The cloud silently ignores unknown names here (such as startTime) and returns everything.
  const searchCriteria = {
    beginTime: `${resolvedStart}T00:00:00${tzOffset}`,
    endTime: `${resolvedEnd}T23:59:59${tzOffset}`,
  }

  const punches = []
  const pageSize = EVENTS_PAGE_SIZE
  const startedAt = Date.now()
  let complete = false

  for (let pageIndex = 1; pageIndex <= EVENTS_MAX_PAGES; pageIndex += 1) {
    if (Date.now() - startedAt > EVENTS_TIME_BUDGET_MS) break
    const data = await hccPost('/api/hccgw/acs/v1/event/certificaterecords/search', {
      pageIndex,
      pageSize,
      searchCriteria,
    })
    const list = Array.isArray(data.recordList) ? data.recordList : []
    list.forEach((ev) => {
      const normalized = normalizeHccEvent(ev)
      if (normalized) punches.push(normalized)
    })

    const total = Number(data.totalNum ?? data.totalCount ?? 0)
    if (total > 0 ? pageIndex * pageSize >= total : list.length < pageSize) {
      complete = true
      break
    }
    if (!list.length) break
  }

  return { punches, complete }
}

export async function hccFetchAttendanceEvents(options) {
  return (await hccFetchAttendanceHistory(options)).punches
}

async function hccListAccessLevels() {
  try {
    const data = await hccPost('/api/hccgw/acspm/v1/accesslevel/list', {
      pageIndex: 1,
      pageSize: 50,
      accessLevelSearchRequest: {},
    })
    const list =
      data?.accessLevelResponse?.accessLevelList ||
      data?.accessLevelList ||
      []
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

/**
 * The access level that sends people to the door device. Set HIK_CLOUD_ACCESS_LEVEL
 * (id or name) to choose one; otherwise a level named "GenLab Office", or the only level.
 * Never "every level": that would quietly give people access to every door.
 */
function pickDefaultAccessLevel(levels) {
  loadLocalEnv()
  const wanted = String(process.env.HIK_CLOUD_ACCESS_LEVEL || '').trim().toLowerCase()
  const idOf = (lvl) => String(lvl.id || lvl.accessLevelId || '').trim()
  const nameOf = (lvl) => String(lvl.name || lvl.accessLevelName || '').trim().toLowerCase()
  if (wanted) return levels.find((l) => idOf(l) === wanted || nameOf(l) === wanted) || null
  return levels.find((l) => nameOf(l) === 'genlab office') || (levels.length === 1 ? levels[0] : null)
}

/**
 * Adds a person to the default access level so the cloud sends them (and every later
 * change) to the device. Adding someone who is already in it is accepted. Returns an
 * error message instead of hiding it.
 */
async function hccEnsureAccessLevel(hccPersonId, level) {
  if (!hccPersonId) return { ok: false, error: 'No cloud person id.' }
  if (!level) {
    return {
      ok: false,
      error: 'No default access level found. Create "GenLab Office" in Hik-Connect or set HIK_CLOUD_ACCESS_LEVEL.',
    }
  }
  try {
    await hccPost('/api/hccgw/acspm/v1/accesslevel/person/add', {
      personList: [{ personId: String(hccPersonId), accessLevelIdList: [String(level.id || level.accessLevelId)] }],
    })
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err.message }
  }
}

async function hccUploadPersonPhoto(hccPersonId, faceBase64) {
  if (!hccPersonId || !faceBase64) return { uploaded: false }
  const cleanPhoto = String(faceBase64)
    .replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '')
    .replace(/\s+/g, '')
  if (!cleanPhoto) return { uploaded: false }
  await hccPost('/api/hccgw/person/v1/persons/photo', {
    personId: String(hccPersonId),
    photoData: cleanPhoto,
  })
  return { uploaded: true }
}

/** The cloud person with exactly this Person ID (personCode), or null. Never matched by name. */
function findPersonById(persons, personCode) {
  const id = normalizeId(personCode)
  if (!id) return null
  const hits = persons.filter((p) => normalizeId(p.employeeNo) === id)
  return hits.length === 1 ? hits[0] : null
}

const IST_OFFSET_MINUTES = 330 // +05:30, the offset used for every date sent to the cloud
const MAX_YEAR = 2037 // the cloud rejects validity dates after 2037

/**
 * Converts a validity date into the only format the cloud accepts
 * ("YYYY-MM-DDTHH:mm:ss+05:30"). The cloud's own person list returns millisecond
 * timestamps, so those are converted; anything unreadable falls back to `fallback`.
 */
export function toHccDate(value, fallback) {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/.test(value)) {
    return Number(value.slice(0, 4)) > MAX_YEAR ? fallback : value
  }
  const ms = typeof value === 'number' || /^\d{10,13}$/.test(String(value ?? '')) ? Number(value) : NaN
  if (!Number.isFinite(ms) || ms <= 0) return fallback
  const millis = ms < 1e12 ? ms * 1000 : ms // seconds or milliseconds
  const local = new Date(millis + IST_OFFSET_MINUTES * 60 * 1000)
  if (local.getUTCFullYear() > MAX_YEAR) return fallback
  const pad = (n) => String(n).padStart(2, '0')
  return (
    `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}` +
    `T${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}:${pad(local.getUTCSeconds())}+05:30`
  )
}

function splitName(fullName) {
  const parts = fullName.split(/\s+/)
  return { firstName: parts[0] || fullName, lastName: parts.slice(1).join(' ') }
}

/**
 * Creates or updates people on the cloud, identified ONLY by exact Person ID.
 * An existing person is updated only when it is clearly the same person
 * (same name, or the name we last synced). Otherwise the result is a conflict and
 * nothing is changed — unless `force` is set because a user confirmed it.
 * Each employee: { employeeNo, name, expectedName?, force?, phone?, email?, faceBase64? }
 */
export async function hccPushUsers(employees = []) {
  const existingPersons = await hccListPersons()
  const defaultLevel = pickDefaultAccessLevel(await hccListAccessLevels())
  const results = []

  for (const emp of employees) {
    const personCode = String(emp.employeeNo || '').trim()
    const fullName = String(emp.name || '').trim().replace(/\s+/g, ' ')
    if (!personCode || !fullName) {
      results.push({
        employeeNo: personCode,
        name: fullName,
        ok: false,
        error: 'A Person ID and a name are both required.',
      })
      continue
    }

    const existing = findPersonById(existingPersons, personCode)
    if (existing && !emp.force) {
      const relation = compareWithDeviceUser({ name: fullName, deviceName: emp.expectedName }, existing)
      if (relation === 'conflict') {
        results.push({
          employeeNo: personCode,
          name: fullName,
          ok: false,
          conflict: true,
          nameOnDevice: existing.name,
          error: `Person ID ${personCode} already belongs to "${existing.name}" on the device. Nothing was changed.`,
        })
        continue
      }
    }

    const { firstName, lastName } = splitName(fullName)
    const cleanFace = emp.faceBase64
      ? String(emp.faceBase64).replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '')
      : ''
    const nowYear = new Date().getFullYear()
    const cleanPhone = String(emp.phone || existing?.phone || '').replace(/[^\d]/g, '')
    const validPhone = cleanPhone.length >= 7 && cleanPhone.length <= 15 ? cleanPhone : ''
    const rawEmail = String(emp.email || existing?.email || '').trim()
    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) ? rawEmail : ''

    const sendPerson = async (path, payload) => {
      try {
        return await hccPost(path, payload)
      } catch (err) {
        // CCF038020 = Invalid person's phone No. — retry without optional phone
        if (String(err?.message || '').includes('CCF038020') && payload.phone) {
          const retryPayload = { ...payload }
          delete retryPayload.phone
          return await hccPost(path, retryPayload)
        }
        throw err
      }
    }

    try {
      if (existing?.hccPersonId) {
        const unchanged =
          sameName(existing.name, fullName) &&
          (!validPhone || validPhone === existing.phone) &&
          (!validEmail || validEmail === existing.email)
        if (!unchanged) {
          await sendPerson('/api/hccgw/person/v1/persons/update', {
            personId: existing.hccPersonId,
            groupId: existing.groupId || '1',
            personCode: existing.employeeNo, // personCode cannot change on the cloud
            firstName,
            lastName,
            // Keep what the cloud already has instead of overwriting it.
            gender: existing.gender ?? 1,
            startDate: toHccDate(existing.startDate, `${nowYear}-01-01T00:00:00+05:30`),
            endDate: toHccDate(existing.endDate, `${Math.min(nowYear + 10, MAX_YEAR)}-12-31T23:59:59+05:30`),
            ...(validPhone ? { phone: validPhone } : {}),
            ...(validEmail ? { email: validEmail } : {}),
          })
        }
        if (cleanFace) await hccUploadPersonPhoto(existing.hccPersonId, cleanFace)
        // Keep them in the default level: without it, cloud changes never reach the device.
        const access = await hccEnsureAccessLevel(existing.hccPersonId, defaultLevel)
        results.push({
          accessLevelError: access.ok ? '' : access.error,
          employeeNo: existing.employeeNo,
          hccPersonId: existing.hccPersonId,
          name: fullName,
          action: unchanged ? 'unchanged' : 'updated',
          faceUploaded: Boolean(cleanFace),
          ok: true,
        })
      } else {
        const added = await sendPerson('/api/hccgw/person/v1/persons/add', {
          groupId: '1',
          personCode,
          firstName,
          lastName,
          gender: 1,
          startDate: `${nowYear}-01-01T00:00:00+05:30`,
          endDate: `${Math.min(nowYear + 10, MAX_YEAR)}-12-31T23:59:59+05:30`,
          ...(validPhone ? { phone: validPhone } : {}),
          ...(validEmail ? { email: validEmail } : {}),
        })
        const newPersonId = String(added.personId || '')
        if (cleanFace && newPersonId) await hccUploadPersonPhoto(newPersonId, cleanFace)
        const access = await hccEnsureAccessLevel(newPersonId, defaultLevel)
        const person = { hccPersonId: newPersonId, employeeNo: personCode, name: fullName }
        existingPersons.push(person)
        results.push({
          employeeNo: personCode,
          hccPersonId: newPersonId,
          name: fullName,
          action: 'created',
          faceUploaded: Boolean(cleanFace && newPersonId),
          accessLevelError: access.ok ? '' : access.error,
          ok: true,
        })
      }
    } catch (err) {
      results.push({ employeeNo: personCode, name: fullName, ok: false, error: err.message })
    }
  }

  return results
}

/** Uploads a face photo for an existing person. Never creates or renames anyone. */
export async function hccUploadFace(employeeNo, faceBase64) {
  const person = findPersonById(await hccListPersons(), employeeNo)
  if (!person?.hccPersonId) {
    throw new Error(`Person ID ${employeeNo} is not on the device yet. Register the employee first.`)
  }
  await hccUploadPersonPhoto(person.hccPersonId, faceBase64)
  return { ok: true, employeeNo: person.employeeNo, hccPersonId: person.hccPersonId }
}

/** Deletes the person with exactly this Person ID. Never matched by number or name. */
export async function hccDeletePerson(employeeNo) {
  const match = findPersonById(await hccListPersons(), employeeNo)
  if (!match?.hccPersonId) {
    return {
      ok: true,
      deleted: false,
      skipped: true,
      reason: `No person with ID "${employeeNo}" on the device.`,
    }
  }
  await hccPost('/api/hccgw/person/v1/persons/delete', { personId: match.hccPersonId })
  return { ok: true, deleted: true, hccPersonId: match.hccPersonId, employeeNo: match.employeeNo, name: match.name }
}

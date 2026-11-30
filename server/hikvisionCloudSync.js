import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { groupPunches, mergeDevicePunches } from '../src/utils/devicePunches.js'

/**
 * Direct Hikvision DS-K1T320EFWX Webhook -> Firebase Cloud Firestore Writer.
 *
 * Allows the Hikvision terminal at the office (via HTTP Listening / Alarm Host)
 * to push face/fingerprint punches directly to Cloud Firestore so attendance
 * can be viewed from anywhere outside the office (mobile data, home Wi-Fi, etc.).
 */

let cachedIdToken = null
let cachedTokenExpiry = 0

/** Load .env file if running locally in Node without dotenv package. */
export function loadLocalEnv() {
  try {
    const envPath = path.resolve(process.cwd(), '.env')
    if (!fs.existsSync(envPath)) return
    const content = fs.readFileSync(envPath, 'utf8')
    content.split(/\r?\n/).forEach((line) => {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) return
      const eqIdx = trimmed.indexOf('=')
      if (eqIdx === -1) return
      const key = trimmed.slice(0, eqIdx).trim()
      const val = trimmed.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '')
      if (key && process.env[key] === undefined) {
        process.env[key] = val
      }
    })
  } catch {
    /* ignore fs errors in read-only environments */
  }
}

export function setRuntimeAuthToken(idToken) {
  if (!idToken) return
  cachedIdToken = idToken
  cachedTokenExpiry = Date.now() + 45 * 60 * 1000
}

/* ---------- Service Account / Auth Token Helpers ---------- */

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input))
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
}

async function getServiceAccountAccessToken(serviceAccount) {
  const now = Math.floor(Date.now() / 1000)
  const header = { alg: 'RS256', typ: 'JWT' }
  const claim = {
    iss: serviceAccount.client_email,
    sub: serviceAccount.client_email,
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
    scope: 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/userinfo.email',
  }

  const unsigned = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(JSON.stringify(claim))}`
  const signer = crypto.createSign('RSA-SHA256')
  signer.update(unsigned)
  const signature = base64UrlEncode(signer.sign(serviceAccount.private_key))
  const jwt = `${unsigned}.${signature}`

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  })
  if (!res.ok) {
    throw new Error(`Service account OAuth failed (${res.status})`)
  }
  const data = await res.json()
  return data.access_token
}

async function getFirebaseAuthToken() {
  loadLocalEnv()

  // 1. Service Account JSON in env (recommended for Vercel / Cloud deployment)
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)
    return getServiceAccountAccessToken(sa)
  }

  // 2. Email + Password for a dedicated Firebase Auth account in env
  const apiKey = process.env.VITE_FIREBASE_API_KEY || process.env.FIREBASE_API_KEY
  const email = process.env.HIKVISION_FIREBASE_EMAIL
  const password = process.env.HIKVISION_FIREBASE_PASSWORD
  if (apiKey && email && password) {
    if (cachedIdToken && Date.now() < cachedTokenExpiry) return cachedIdToken
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, returnSecureToken: true }),
      },
    )
    if (res.ok) {
      const data = await res.json()
      cachedIdToken = data.idToken
      cachedTokenExpiry = Date.now() + 50 * 60 * 1000
      return cachedIdToken
    }
  }

  // 3. Cached token synced from an active GenLab admin session
  if (cachedIdToken && Date.now() < cachedTokenExpiry) {
    return cachedIdToken
  }

  return null
}

/* ---------- Firestore REST Conversion Helpers ---------- */

function fromFirestoreFields(fields = {}) {
  const obj = {}
  Object.entries(fields).forEach(([k, v]) => {
    if ('stringValue' in v) obj[k] = v.stringValue
    else if ('integerValue' in v) obj[k] = Number(v.integerValue)
    else if ('doubleValue' in v) obj[k] = Number(v.doubleValue)
    else if ('booleanValue' in v) obj[k] = Boolean(v.booleanValue)
    else if ('timestampValue' in v) obj[k] = v.timestampValue
  })
  return obj
}

function toFirestoreFields(obj = {}) {
  const fields = {}
  Object.entries(obj).forEach(([k, v]) => {
    if (v === undefined || v === null) return
    if (typeof v === 'boolean') fields[k] = { booleanValue: v }
    else if (typeof v === 'number' && Number.isInteger(v)) fields[k] = { integerValue: String(v) }
    else if (typeof v === 'number') fields[k] = { doubleValue: v }
    else if (v instanceof Date) fields[k] = { timestampValue: v.toISOString() }
    else fields[k] = { stringValue: String(v) }
  })
  return fields
}

function getPersonId(emp) {
  if (emp.devicePersonId && String(emp.devicePersonId).trim()) {
    return String(emp.devicePersonId).trim()
  }
  const digits = String(emp.code || '').replace(/\D/g, '')
  return digits ? String(Number(digits)) : String(emp.id || '')
}

function matchEmployee(punch, employees) {
  const rawNo = String(punch.employeeNo || '').trim()
  const rawNoLower = rawNo.toLowerCase()
  const rawDigits = rawNo.replace(/\D/g, '')
  const rawNumber = rawDigits ? Number(rawDigits) : null
  const rawNameLower = String(punch.name || '').trim().toLowerCase()

  if (rawNo) {
    const exact = employees.find(
      (emp) =>
        getPersonId(emp).toLowerCase() === rawNoLower ||
        String(emp.code || '').toLowerCase() === rawNoLower ||
        String(emp.code || '').toLowerCase().replace('-', '') === rawNoLower,
    )
    if (exact) return exact

    if (rawNumber != null && Number.isFinite(rawNumber)) {
      const byNum = employees.find((emp) => {
        const empDigits = getPersonId(emp).replace(/\D/g, '')
        const codeDigits = String(emp.code || '').replace(/\D/g, '')
        return (
          (empDigits && Number(empDigits) === rawNumber) ||
          (codeDigits && Number(codeDigits) === rawNumber)
        )
      })
      if (byNum) return byNum
    }
  }

  if (rawNameLower) {
    const byName = employees.find((emp) => emp.name?.trim().toLowerCase() === rawNameLower)
    if (byName) return byName
  }

  return null
}

const MAX_ATTEMPTS = 4

/** `retryable` tells the webhook to ask the device to send the scan again. */
const failure = (reason, retryable) => ({ syncedToFirestore: false, reason, retryable })

async function fetchAllEmployees(baseUrl, headers) {
  const employees = []
  let pageToken = ''
  do {
    const res = await fetch(
      `${baseUrl}/employees?pageSize=200${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`,
      { headers },
    )
    if (!res.ok) throw new Error(`Firestore employees read returned ${res.status}`)
    const data = await res.json()
    ;(data.documents || []).forEach((doc) => {
      employees.push({ id: doc.name.split('/').pop(), ...fromFirestoreFields(doc.fields) })
    })
    pageToken = data.nextPageToken || ''
  } while (pageToken)
  return employees
}

/**
 * Writes one device scan ({ employeeNo, name, date, time, verifyMode, attendanceStatus })
 * to Firestore, using the same merge rules as the web app. The write only succeeds if the
 * record has not changed since it was read; otherwise it is re-read and merged again.
 */
export async function writePunchToFirestore(punch) {
  loadLocalEnv()
  const projectId = process.env.VITE_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID
  if (!projectId) return failure('Missing VITE_FIREBASE_PROJECT_ID', true)

  try {
    const token = await getFirebaseAuthToken()
    if (!token) return failure('No backend Firestore credentials configured.', true)

    const baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

    const employees = await fetchAllEmployees(baseUrl, headers)
    const matched = matchEmployee(punch, employees)
    if (!matched) {
      return failure(`No employee matched Person ID "${punch.employeeNo}" / Name "${punch.name}"`, false)
    }

    const [group] = groupPunches([punch], () => matched).groups
    if (!group) return failure('Scan has no date or time.', false)

    const attUrl = `${baseUrl}/attendance/${encodeURIComponent(`${punch.date}_${matched.id}`)}`

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const existingRes = await fetch(attUrl, { headers })
      if (!existingRes.ok && existingRes.status !== 404) {
        return failure(`Firestore attendance read returned ${existingRes.status}`, true)
      }
      const doc = existingRes.ok ? await existingRes.json() : null
      const patch = mergeDevicePunches(doc ? fromFirestoreFields(doc.fields) : null, group)
      const summary = {
        syncedToFirestore: true,
        changed: Boolean(patch),
        employeeId: matched.id,
        employeeName: matched.name,
        employeeCode: matched.code,
        date: punch.date,
      }
      if (!patch) return summary

      const fields = { ...patch, date: punch.date, employeeId: matched.id, updatedAt: new Date() }
      const saveRes = await fetch(`${baseUrl}:commit`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          writes: [
            {
              update: {
                name: `projects/${projectId}/databases/(default)/documents/attendance/${punch.date}_${matched.id}`,
                fields: toFirestoreFields(fields),
              },
              updateMask: { fieldPaths: Object.keys(fields) },
              currentDocument: doc ? { updateTime: doc.updateTime } : { exists: false },
            },
          ],
        }),
      })
      if (saveRes.ok) return { ...summary, ...patch }

      // Someone changed the record in between: read it again and re-merge.
      const error = await saveRes.json().catch(() => ({}))
      const status = error?.error?.status
      if (!['FAILED_PRECONDITION', 'ALREADY_EXISTS', 'ABORTED', 'NOT_FOUND'].includes(status)) {
        return failure(`Firestore attendance write returned ${saveRes.status}`, true)
      }
    }
    return failure('The attendance record kept changing.', true)
  } catch (error) {
    return failure(error.message, true)
  }
}

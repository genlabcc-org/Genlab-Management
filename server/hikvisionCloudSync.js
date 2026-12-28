import fs from 'node:fs'
import path from 'node:path'
import { groupPunches, mergeDevicePunches } from '../src/utils/devicePunches.js'
import { matchPunchToEmployee } from '../src/utils/personIdentity.js'

/**
 * Direct Hikvision DS-K1T320EFWX Webhook -> Supabase Writer.
 *
 * Allows the Hikvision terminal (via HTTP Listening / Alarm Host) to push
 * face/fingerprint punches directly to Supabase so attendance is live everywhere.
 */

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

function getSupabaseConfig() {
  loadLocalEnv()
  const url = (
    process.env.VITE_SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    ''
  ).replace(/\/+$/, '')
  const key =
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || ''
  return { url, key }
}

const failure = (reason, retryable) => ({ syncedToSupabase: false, reason, retryable })
const SAVE_ATTEMPTS = 5

async function readJson(response, what) {
  if (!response.ok) throw new Error(`Supabase ${what} returned ${response.status}`)
  return response.json()
}

/**
 * Merges one person's scans for one day into their attendance record. The write only lands if
 * the record has not changed since it was read; otherwise it is read and merged again, so a
 * manual edit or another scan at the same moment is never lost.
 */
async function saveDay(url, headers, group, savedBy) {
  const id = `${group.date}_${group.employeeId}`
  const rowUrl = `${url}/rest/v1/attendance?id=eq.${encodeURIComponent(id)}`

  for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt += 1) {
    const [row] = await readJson(
      await fetch(`${rowUrl}&select=data,updated_at`, { headers }),
      'attendance read',
    )
    const patch = mergeDevicePunches(row?.data || null, group)
    if (!patch) return { changed: false, data: row?.data || {} }

    const data = {
      ...(row?.data || {}),
      ...patch,
      date: group.date,
      employeeId: group.employeeId,
      updatedAt: Date.now(),
      updatedBy: savedBy,
    }
    const updated_at = new Date().toISOString()
    if (row) {
      const changed = await readJson(
        await fetch(`${rowUrl}&updated_at=eq.${encodeURIComponent(row.updated_at)}`, {
          method: 'PATCH',
          headers: { ...headers, Prefer: 'return=representation' },
          body: JSON.stringify({ data, updated_at }),
        }),
        'attendance write',
      )
      if (changed.length) return { changed: true, data }
    } else {
      const created = await fetch(`${url}/rest/v1/attendance`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ id, date: group.date, employee_id: group.employeeId, data, updated_at }),
      })
      if (created.ok) return { changed: true, data }
      // 409: another scan created the record a moment ago, so merge into that one.
      if (created.status !== 409) throw new Error(`Supabase attendance write returned ${created.status}`)
    }
  }
  throw new Error('The attendance record kept changing while saving.')
}

/** Matches scans to employees and saves them. Throws when the database cannot be used. */
export async function savePunches(punches, savedBy) {
  const { url, key } = getSupabaseConfig()
  if (!url || !key) throw new Error('Supabase URL or private key not configured on server.')
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }

  const rows = await readJson(
    await fetch(`${url}/rest/v1/employees?select=id,code,device_person_id,name:data->>name,joinDate:data->>joinDate,shiftTiming:data->>shiftTiming`, { headers }),
    'employees read',
  )
  const employees = rows.map((row) => ({
    id: row.id,
    code: row.code || '',
    name: row.name || '',
    devicePersonId: row.device_person_id || '',
    joinDate: row.joinDate || '',
    shiftTiming: row.shiftTiming || '',
  }))
  const { groups } = groupPunches(punches, (punch) => matchPunchToEmployee(punch, employees))
  const days = []
  for (const group of groups) {
    days.push({ ...(await saveDay(url, headers, group, savedBy)), employee: employees.find((e) => e.id === group.employeeId) })
  }
  return days
}

/** When first connected, the terminal also sends every scan it has stored, some months old. */
const MAX_SCAN_AGE_DAYS = 7

function isOldScan(date) {
  const oldest = new Date(Date.now() - MAX_SCAN_AGE_DAYS * 86_400_000)
  return date < new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(oldest)
}

/** Saves one scan sent by the terminal's webhook. Old stored scans are accepted but not saved. */
export async function writePunchToSupabase(punch) {
  if (!punch || !punch.date || !punch.time) return failure('Invalid punch payload', false)
  if (isOldScan(punch.date)) return { syncedToSupabase: true, skipped: true }
  try {
    const [day] = await savePunches([punch], 'hikvision-webhook')
    if (!day) return failure('No matching employee, or the scan is from before they joined', false)
    return {
      syncedToSupabase: true,
      employeeId: day.employee.id,
      employeeName: day.employee.name,
      ...(day.changed
        ? { status: day.data.status, checkIn: day.data.checkIn || '', checkOut: day.data.checkOut || '' }
        : { skipped: true }),
    }
  } catch (err) {
    return failure(err?.message || 'Supabase write failed', true)
  }
}

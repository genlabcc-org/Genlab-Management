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
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    ''
  return { url, key }
}

const failure = (reason, retryable) => ({ syncedToSupabase: false, reason, retryable })

/**
 * Matches an incoming Hikvision webhook punch to an employee and writes the attendance
 * record directly to Supabase using the same merge rules as the web app.
 */
export async function writePunchToSupabase(punch) {
  if (!punch || !punch.date || !punch.time) return failure('Invalid punch payload', false)

  const { url, key } = getSupabaseConfig()
  if (!url || !key) return failure('Supabase URL or key not configured on server.', true)

  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  }

  try {
    const empRes = await fetch(
      `${url}/rest/v1/employees?select=id,code,email,device_person_id,name:data->>name`,
      { headers },
    )
    if (!empRes.ok) return failure(`Supabase employees read returned ${empRes.status}`, true)
    const empRows = await empRes.json()
    const employees = (Array.isArray(empRows) ? empRows : []).map((r) => ({
      id: r.id,
      code: r.code || '',
      email: r.email || '',
      name: r.name || '',
      devicePersonId: r.device_person_id || '',
    }))

    const { groups } = groupPunches([punch], (p) => matchPunchToEmployee(p, employees))
    const group = groups[0]
    if (!group) return failure('No matching employee found in Supabase', false)

    const docId = `${group.date}_${group.employeeId}`
    const existingRes = await fetch(
      `${url}/rest/v1/attendance?id=eq.${encodeURIComponent(docId)}&select=id,data`,
      { headers },
    )
    if (!existingRes.ok) {
      return failure(`Supabase attendance read returned ${existingRes.status}`, true)
    }
    const existingRows = await existingRes.json()
    const existingRow = Array.isArray(existingRows) ? existingRows[0] : null
    const existing = existingRow ? { id: existingRow.id, ...(existingRow.data || {}) } : null

    const patch = mergeDevicePunches(existing, group)
    if (!patch) {
      return {
        syncedToSupabase: true,
        employeeId: group.employeeId,
        employeeName: group.employeeName,
        skipped: true,
      }
    }

    const mergedData = {
      ...(existingRow?.data || {}),
      ...patch,
      date: group.date,
      employeeId: group.employeeId,
      updatedAt: Date.now(),
      updatedBy: 'hikvision-webhook',
    }

    const saveRes = await fetch(`${url}/rest/v1/attendance`, {
      method: 'POST',
      headers: {
        ...headers,
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        id: docId,
        date: group.date,
        employee_id: group.employeeId,
        data: mergedData,
        updated_at: new Date().toISOString(),
      }),
    })
    if (!saveRes.ok) {
      return failure(`Supabase attendance write returned ${saveRes.status}`, true)
    }

    return {
      syncedToSupabase: true,
      employeeId: group.employeeId,
      employeeName: group.employeeName,
      status: patch.status,
      checkIn: patch.checkIn ?? existing?.checkIn ?? '',
      checkOut: patch.checkOut ?? existing?.checkOut ?? '',
    }
  } catch (err) {
    return failure(err?.message || 'Supabase write failed', true)
  }
}

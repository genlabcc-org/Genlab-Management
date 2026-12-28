import {
  hccDeletePerson,
  hccFetchAttendanceEvents,
  hccFetchAttendanceHistory,
  hccListPersons,
  hccPingDevice,
  hccPushUsers,
  hccUploadFace,
  resolveHccCredentials,
} from './hikCentralConnect.js'
import {
  accessErrorStatus,
  authorizeDeviceRequest,
  LATEST_DAYS,
  visiblePunches,
} from './deviceAccess.js'
import { savePunches } from './hikvisionCloudSync.js'

function sendJson(res, status, payload) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(payload))
}

function parseTzOffsetMinutes(tzOffset = '+05:30') {
  const m = String(tzOffset).trim().match(/^([+-])(\d{2}):?(\d{2})$/)
  if (!m) return 330 // default IST (+05:30)
  const sign = m[1] === '-' ? -1 : 1
  return sign * (Number(m[2]) * 60 + Number(m[3]))
}

function isoDateInOffset(ms, offsetMinutes) {
  const shifted = new Date(ms + offsetMinutes * 60_000)
  const y = shifted.getUTCFullYear()
  const mo = String(shifted.getUTCMonth() + 1).padStart(2, '0')
  const d = String(shifted.getUTCDate()).padStart(2, '0')
  return `${y}-${mo}-${d}`
}

function extractAction(req) {
  const fromQuery = Array.isArray(req.query?.action) ? req.query.action[0] : req.query?.action
  if (fromQuery) return String(fromQuery).trim()
  const url = new URL(req.url || '/', 'http://localhost')
  const qAction = url.searchParams.get('action')
  if (qAction) return qAction.trim()
  const match = url.pathname.match(/\/api\/hikvision\/([^/]+)\/?$/)
  return match ? decodeURIComponent(match[1]).trim() : ''
}

async function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      try {
        return JSON.parse(req.body || '{}')
      } catch {
        return {}
      }
    }
    return req.body
  }
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const raw = Buffer.concat(chunks).toString('utf8').trim()
  if (!raw) return {}
  try {
    return JSON.parse(raw)
  } catch {
    return {}
  }
}

/**
 * Device API: everything goes through the Hik-Connect cloud, so it works from any network.
 * Every action needs a signed-in account; see server/deviceAccess.js for who may do what.
 * Reached via /api/hikvision/:action (rewritten in vercel.json to /api/hikvision/bridge?action=:action).
 */
export async function handleDevice(req, res, env = process.env) {
  const action = extractAction(req)

  if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'Use POST.' })

  let access
  try {
    access = await authorizeDeviceRequest(req, action, env)
  } catch (err) {
    const status = accessErrorStatus(err)
    return sendJson(res, status || 500, {
      ok: false,
      error: status ? err.message : 'Unable to process the request.',
    })
  }

  const body = await readBody(req)
  const tzOffset = body.tzOffset || '+05:30'

  const creds = resolveHccCredentials()
  if (!creds.enabled) {
    return sendJson(res, 500, {
      ok: false,
      error:
        'Hik-Connect credentials are missing on Vercel. Add HIK_CLOUD_APP_KEY, HIK_CLOUD_SECRET_KEY, and HIK_CLOUD_DOMAIN in Vercel Project Settings → Environment Variables and redeploy.',
    })
  }

  try {
    if (action === 'users') {
      const users = await hccListPersons()
      return sendJson(res, 200, { ok: true, mode: 'hik-cloud', users })
    }

    if (action === 'latest-punches') {
      const offsetMin = parseTzOffsetMinutes(tzOffset)
      const nowMs = Date.now()
      const startDate = isoDateInOffset(nowMs - LATEST_DAYS * 86_400_000, offsetMin)
      const endDate = isoDateInOffset(nowMs, offsetMin)
      const punches = await hccFetchAttendanceEvents({
        startDate,
        endDate,
        tzOffset,
      })
      // Saved here, not in the browser, so employees never need write access to attendance.
      const days = await savePunches(visiblePunches(access, punches), 'refresh-sync')
      return sendJson(res, 200, { ok: true, saved: days.filter((day) => day.changed).length })
    }

    if (action === 'events') {
      const users = await hccListPersons().catch(() => [])
      const nameByNo = new Map(users.map((u) => [String(u.employeeNo).trim().toLowerCase(), u.name]))
      let punches = await hccFetchAttendanceEvents({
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
      return sendJson(res, 200, { ok: true, mode: 'hik-cloud', punches })
    }

    if (action === 'full-dump') {
      const [deviceInfo, users, history] = await Promise.all([
        hccPingDevice().catch(() => null),
        hccListPersons({ includePhotos: true }),
        hccFetchAttendanceHistory({ startDate: body.startDate, tzOffset, allHistory: true }),
      ])
      const nameByNo = new Map(users.map((u) => [String(u.employeeNo).trim().toLowerCase(), u.name]))
      const enrichedPunches = history.punches.map((p) => ({
        ...p,
        name: p.name || nameByNo.get(String(p.employeeNo).trim().toLowerCase()) || '',
      }))
      return sendJson(res, 200, {
        ok: true,
        mode: 'hik-cloud',
        deviceInfo,
        users,
        punches: enrichedPunches,
        historyComplete: history.complete,
      })
    }

    if (action === 'push-users') {
      const results = await hccPushUsers(body.employees)
      return sendJson(res, 200, { ok: true, mode: 'hik-cloud', results })
    }

    if (action === 'upload-face') {
      const result = await hccUploadFace(body.employeeNo, body.faceBase64)
      return sendJson(res, 200, { ok: true, mode: 'hik-cloud', result })
    }

    if (action === 'delete-user') {
      const result = await hccDeletePerson(body.employeeNo)
      return sendJson(res, 200, { ok: true, mode: 'hik-cloud', result })
    }

    return sendJson(res, 404, { ok: false, error: `Unknown action: ${action}` })
  } catch (err) {
    return sendJson(res, 502, {
      ok: false,
      error: err?.message || 'Hik-Connect Cloud OpenAPI request failed.',
    })
  }
}

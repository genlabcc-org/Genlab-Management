import {
  hccDeletePerson,
  hccFetchAttendanceEvents,
  hccListPersons,
  hccPingDevice,
  hccPushUsers,
  hccUploadFace,
  resolveHccCredentials,
} from '../../server/hikCentralConnect.js'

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
 * Vercel Serverless Function for Hik-Connect / HikCentral Connect India OpenAPI.
 * Reached via /api/hikvision/:action (rewritten in vercel.json to /api/hikvision/bridge?action=:action).
 */
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

  if (req.method === 'OPTIONS') return sendJson(res, 200, { ok: true })

  const action = extractAction(req)
  const body = await readBody(req)
  const cfg = body.config || body
  const tzOffset = body.tzOffset || '+05:30'

  if (action === 'webhook-events' || action === 'auth-token') {
    return sendJson(res, 200, { ok: true, punches: [] })
  }

  const creds = resolveHccCredentials(cfg)
  if (!creds.enabled) {
    return sendJson(res, 500, {
      ok: false,
      error:
        'Hik-Connect credentials are missing on Vercel. Add HIK_CLOUD_APP_KEY, HIK_CLOUD_SECRET_KEY, and HIK_CLOUD_DOMAIN in Vercel Project Settings → Environment Variables and redeploy.',
    })
  }

  try {
    if (action === 'ping') {
      const deviceInfo = await hccPingDevice(cfg)
      return sendJson(res, 200, { ok: true, mode: 'hik-cloud', deviceInfo })
    }

    if (action === 'users') {
      const users = await hccListPersons(cfg)
      return sendJson(res, 200, { ok: true, mode: 'hik-cloud', users })
    }

    if (action === 'latest-punches') {
      const offsetMin = parseTzOffsetMinutes(tzOffset)
      const nowMs = Date.now()
      const startDate = isoDateInOffset(nowMs - 86_400_000, offsetMin)
      const endDate = isoDateInOffset(nowMs, offsetMin)
      const punches = await hccFetchAttendanceEvents(cfg, {
        startDate,
        endDate,
        tzOffset,
      })
      return sendJson(res, 200, { ok: true, mode: 'hik-cloud', punches })
    }

    if (action === 'events') {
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
      return sendJson(res, 200, { ok: true, mode: 'hik-cloud', punches })
    }

    if (action === 'full-dump') {
      const [deviceInfo, users, punches] = await Promise.all([
        hccPingDevice(cfg).catch(() => null),
        hccListPersons(cfg, { includePhotos: true }),
        hccFetchAttendanceEvents(cfg, { tzOffset, allHistory: true }),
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

    if (action === 'push-users') {
      const results = await hccPushUsers(cfg, body.employees)
      return sendJson(res, 200, { ok: true, mode: 'hik-cloud', results })
    }

    if (action === 'upload-face') {
      const result = await hccUploadFace(cfg, body.employeeNo, body.faceBase64)
      return sendJson(res, 200, { ok: true, mode: 'hik-cloud', result })
    }

    if (action === 'delete-user') {
      const result = await hccDeletePerson(cfg, body.employeeNo)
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

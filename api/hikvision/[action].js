import {
  hccDeletePerson,
  hccFetchAttendanceEvents,
  hccListPersons,
  hccPingDevice,
  hccPushUsers,
  hccUploadFace,
} from '../../server/hikCentralConnect.js'

/**
 * Vercel Serverless Function for Hik-Connect / HikCentral Connect India OpenAPI.
 * Handles /api/hikvision/:action from any network worldwide without needing same Wi-Fi.
 */
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

  if (req.method === 'OPTIONS') return res.status(200).json({ ok: true })

  const action = String(req.query?.action || '').trim()
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
  const cfg = body.config || body
  const tzOffset = body.tzOffset || '+05:30'

  try {
    if (action === 'ping') {
      const deviceInfo = await hccPingDevice(cfg)
      return res.status(200).json({ ok: true, mode: 'hik-cloud', deviceInfo })
    }

    if (action === 'users') {
      const users = await hccListPersons(cfg)
      return res.status(200).json({ ok: true, mode: 'hik-cloud', users })
    }

    if (action === 'latest-punches') {
      const today = new Date()
      const yesterday = new Date(Date.now() - 86400000)
      const iso = (d) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      const punches = await hccFetchAttendanceEvents(cfg, {
        startDate: iso(yesterday),
        endDate: iso(today),
        tzOffset,
      })
      return res.status(200).json({ ok: true, mode: 'hik-cloud', punches })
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
      return res.status(200).json({ ok: true, mode: 'hik-cloud', punches })
    }

    if (action === 'full-dump') {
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
      return res.status(200).json({
        ok: true,
        mode: 'hik-cloud',
        deviceInfo,
        users,
        punches: enrichedPunches,
      })
    }

    if (action === 'push-users') {
      const results = await hccPushUsers(cfg, body.employees)
      return res.status(200).json({ ok: true, mode: 'hik-cloud', results })
    }

    if (action === 'upload-face') {
      // Photo only: never creates or renames a person.
      const result = await hccUploadFace(cfg, body.employeeNo, body.faceBase64)
      return res.status(200).json({ ok: true, mode: 'hik-cloud', result })
    }

    if (action === 'delete-user') {
      const result = await hccDeletePerson(cfg, body.employeeNo)
      return res.status(200).json({ ok: true, mode: 'hik-cloud', result })
    }

    if (action === 'webhook-events' || action === 'auth-token') {
      return res.status(200).json({ ok: true, punches: [] })
    }

    return res.status(404).json({ ok: false, error: `Unknown action: ${action}` })
  } catch (err) {
    return res.status(502).json({
      ok: false,
      error: err?.message || 'Hik-Connect Cloud OpenAPI request failed.',
    })
  }
}

import { loadLocalEnv } from './hikvisionCloudSync.js'

function sendJson(res, status, body) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body)
    } catch {
      return {}
    }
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

function getTodayIso() {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}

function expandDates(startIso, endIso) {
  if (!startIso) return []
  const end = endIso && endIso >= startIso ? endIso : startIso
  const dates = []
  const cur = new Date(`${startIso}T00:00:00Z`)
  const last = new Date(`${end}T00:00:00Z`)
  while (cur <= last && dates.length < 60) {
    dates.push(cur.toISOString().slice(0, 10))
    cur.setUTCDate(cur.getUTCDate() + 1)
  }
  return dates
}

function getConfig() {
  loadLocalEnv()
  return {
    firebaseApiKey: process.env.FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY || '',
    supabaseUrl: (
      process.env.SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL ||
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      ''
    ).replace(/\/+$/, ''),
    serviceRoleKey:
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      '',
  }
}

export async function handleLeaveRequests(req, res) {
  if (req.method !== 'GET' && req.method !== 'PATCH') {
    res.setHeader('Allow', 'GET, PATCH')
    return sendJson(res, 405, { error: 'Method not allowed.' })
  }

  const { firebaseApiKey, supabaseUrl, serviceRoleKey } = getConfig()
  const missingConfig = [
    !firebaseApiKey && 'VITE_FIREBASE_API_KEY',
    !supabaseUrl && 'VITE_SUPABASE_URL',
    !serviceRoleKey && 'SUPABASE_SERVICE_ROLE_KEY',
  ].filter(Boolean)
  if (missingConfig.length) {
    return sendJson(res, 500, {
      error: `Leave request service is missing server configuration: ${missingConfig.join(', ')}.`,
    })
  }

  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  if (!token) return sendJson(res, 401, { error: 'Sign in to manage leave requests.' })

  try {
    const identityResponse = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: token }),
      },
    )
    if (!identityResponse.ok) {
      return sendJson(res, 401, { error: 'Your session has expired. Please sign in again.' })
    }

    const identity = await identityResponse.json()
    const account = identity.users?.[0]
    if (!account?.localId || !account.email) {
      return sendJson(res, 401, { error: 'Your session has expired. Please sign in again.' })
    }

    const headers = {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
    }
    const employeeParams = new URLSearchParams({
      select: 'id',
      email: `eq.${String(account.email).trim().toLowerCase()}`,
      limit: '1',
    })
    const employeeResponse = await fetch(
      `${supabaseUrl}/rest/v1/employees?${employeeParams.toString()}`,
      { headers },
    )
    if (!employeeResponse.ok) {
      return sendJson(res, 502, { error: 'Could not load your employee profile.' })
    }

    const [employee] = await employeeResponse.json()

    if (req.method === 'PATCH') {
      if (!employee?.id) {
        return sendJson(res, 403, { error: 'No employee profile is linked to your account.' })
      }
      const body = await readJsonBody(req)
      const url = new URL(req.url, 'http://localhost')
      const requestId = String(body?.id || url.searchParams.get('id') || '').trim()
      if (!requestId) {
        return sendJson(res, 400, { error: 'Leave request ID is required.' })
      }

      const checkParams = new URLSearchParams({
        select: 'id,status,leave_date,end_date',
        id: `eq.${requestId}`,
        employee_id: `eq.${employee.id}`,
        limit: '1',
      })
      const checkResponse = await fetch(
        `${supabaseUrl}/rest/v1/leave_requests?${checkParams.toString()}`,
        { headers },
      )
      if (!checkResponse.ok) {
        return sendJson(res, 502, { error: 'Could not verify the leave request.' })
      }
      const [existing] = await checkResponse.json()
      if (!existing) {
        return sendJson(res, 404, { error: 'Leave request not found.' })
      }
      const curStatus = String(existing.status || '').toLowerCase()
      const todayIso = getTodayIso()
      const isPending = curStatus === 'pending'
      const isApproved = curStatus === 'approved' || curStatus === 'accepted'
      const isUpcomingApproved = isApproved && Boolean(existing.leave_date && existing.leave_date > todayIso)

      if (!isPending && !isUpcomingApproved) {
        return sendJson(res, 400, {
          error: isApproved
            ? 'Approved leave cannot be withdrawn on or after its start date.'
            : 'Only pending or upcoming approved leave requests can be withdrawn.',
        })
      }

      const updateParams = new URLSearchParams({
        id: `eq.${requestId}`,
        employee_id: `eq.${employee.id}`,
        status: `eq.${curStatus}`,
      })
      const updateResponse = await fetch(
        `${supabaseUrl}/rest/v1/leave_requests?${updateParams.toString()}`,
        {
          method: 'PATCH',
          headers: {
            ...headers,
            'Content-Type': 'application/json',
            Prefer: 'return=representation',
          },
          body: JSON.stringify({ status: 'withdrawn' }),
        },
      )
      if (!updateResponse.ok) {
        return sendJson(res, 502, { error: 'Could not withdraw the leave request.' })
      }
      const updated = await updateResponse.json()

      if (isUpcomingApproved && existing.leave_date) {
        const dates = expandDates(existing.leave_date, existing.end_date)
        await Promise.allSettled(
          dates.map((iso) => {
            const delParams = new URLSearchParams({
              id: `eq.${iso}_${employee.id}`,
              'data->>source': 'eq.leave-request',
            })
            return fetch(`${supabaseUrl}/rest/v1/attendance?${delParams.toString()}`, {
              method: 'DELETE',
              headers,
            })
          }),
        )
      }

      return sendJson(res, 200, { request: updated?.[0] || { id: requestId, status: 'withdrawn' } })
    }

    if (!employee?.id) return sendJson(res, 200, { requests: [] })

    const leaveParams = new URLSearchParams({
      select: 'id,created_at,leave_type,leave_period,leave_date,end_date,reason,status',
      employee_id: `eq.${employee.id}`,
      order: 'created_at.desc',
    })
    const leaveResponse = await fetch(
      `${supabaseUrl}/rest/v1/leave_requests?${leaveParams.toString()}`,
      { headers },
    )
    if (!leaveResponse.ok) {
      return sendJson(res, 502, { error: 'Could not load your leave requests.' })
    }

    return sendJson(res, 200, { requests: await leaveResponse.json() })
  } catch {
    return sendJson(res, 502, { error: 'Could not connect to the leave request service.' })
  }
}

export function createLeaveRequestsMiddleware() {
  return (req, res, next) => {
    const pathname = new URL(req.url, 'http://localhost').pathname
    if (pathname !== '/api/leave-requests') return next()
    handleLeaveRequests(req, res)
  }
}

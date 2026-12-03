import { loadLocalEnv } from './hikvisionCloudSync.js'

function sendJson(res, status, body) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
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
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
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
  if (!token) return sendJson(res, 401, { error: 'Sign in to view leave requests.' })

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
    if (!employee?.id) return sendJson(res, 200, { requests: [] })

    const leaveParams = new URLSearchParams({
      select: 'id,created_at,leave_type,leave_period,leave_date,end_date,status',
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

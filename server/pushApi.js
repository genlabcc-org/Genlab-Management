import { handleAuthenticatedRequest } from './authenticatedRequest.js'
import { check, FinanceError } from './financeRules.js'
import { getGoogleAccessToken } from './googleAccessToken.js'
import { matchesAudience } from '../src/utils/announcementAudience.js'
import { formatTime12h } from '../src/utils/date.js'

const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging'
const PUSH_TABLE = 'push_tokens'
const MOVEMENT_ALERT_WINDOW_MS = 10 * 60_000

function stripWrappingQuotes(value) {
  const s = String(value || '').trim()
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1).trim()
  }
  return s
}

export function resolveFcmCredentials(env = process.env) {
  let parsed = null
  const rawJson = stripWrappingQuotes(env.FIREBASE_SERVICE_ACCOUNT_JSON || '')
  if (rawJson) {
    try {
      parsed = JSON.parse(rawJson)
    } catch {
      parsed = null
    }
  }
  const projectId = stripWrappingQuotes(
    parsed?.project_id || env.FIREBASE_PROJECT_ID || env.VITE_FIREBASE_PROJECT_ID || '',
  )
  const clientEmail = stripWrappingQuotes(parsed?.client_email || env.FIREBASE_CLIENT_EMAIL || '')
  const privateKey = stripWrappingQuotes(parsed?.private_key || env.FIREBASE_PRIVATE_KEY || '')
    .replace(/\\n/g, '\n')
    .trim()

  return {
    configured: Boolean(projectId && clientEmail && privateKey),
    projectId,
    clientEmail,
    privateKey,
  }
}

function isUnregisteredFcmError(status, payload) {
  if (status === 404 || status === 410) return true
  const details = payload?.error?.details
  if (Array.isArray(details)) {
    return details.some((d) => d?.errorCode === 'UNREGISTERED')
  }
  const msg = String(payload?.error?.message || '').toUpperCase()
  return msg.includes('UNREGISTERED') || msg.includes('REQUESTED ENTITY WAS NOT FOUND')
}

async function sendFcmToToken(creds, accessToken, token, { title, body, url, tag }) {
  const res = await fetch(
    `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(creds.projectId)}/messages:send`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: {
          token,
          notification: { title, body },
          data: {
            title: String(title || ''),
            body: String(body || ''),
            url: String(url || '/'),
            tag: String(tag || 'genlab-push'),
          },
          webpush: {
            headers: { Urgency: 'high', TTL: '86400' },
            notification: {
              title,
              body,
              icon: '/icon-192.png',
              badge: '/notification-badge.png',
              tag: String(tag || 'genlab-push'),
            },
          },
        },
      }),
    },
  )
  if (res.ok) return { ok: true }
  const payload = await res.json().catch(() => ({}))
  return {
    ok: false,
    unregistered: isUnregisteredFcmError(res.status, payload),
    status: res.status,
    error: payload?.error?.message || `FCM HTTP ${res.status}`,
  }
}

function formatLeaveDateLabel(startIso, endIso) {
  const formatOne = (iso) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''))
    if (!match) return ''
    const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  }
  const start = formatOne(startIso)
  const end = endIso && endIso !== startIso ? formatOne(endIso) : ''
  if (start && end) return `${start} – ${end}`
  return start || 'upcoming date'
}

function tableUnavailable(error) {
  return Boolean(error && ['PGRST205', '42P01', '42501'].includes(error.code))
}

async function resolveUserProfile(db, user) {
  const res = await db.from('users').select('id,data').eq('id', user.localId)
  const row = Array.isArray(res?.data) ? res.data[0] : res?.data
  const data = row?.data || {}
  return {
    role: data.role === 'admin' ? 'admin' : 'employee',
    employeeId: data.employeeId || null,
    name: String(data.name || user.displayName || '').trim(),
  }
}

/** An admin without a permission list has full access, as in the app. */
const adminCanOpen = (profile, pageId) =>
  profile?.role === 'admin' &&
  (!Array.isArray(profile.permissions) || profile.permissions.includes(pageId))

/** Devices of people who are admins right now and can open the page the alert is about. */
async function adminDevices(db, pageId) {
  // The role saved with a device can be out of date, so roles come from the users table.
  const { data: rows, error } = await db.from(PUSH_TABLE).select('token,user_id')
  if (error || !Array.isArray(rows) || rows.length === 0) return []

  const ids = [...new Set(rows.map((row) => row.user_id))]
  const { data: users, error: usersError } = await db.from('users').select('id,data').in('id', ids)
  if (usersError) throw new FinanceError('Could not check who should be notified.', 502)
  const allowed = new Set(
    (users || [])
      .filter(({ data }) => adminCanOpen(data, pageId))
      .map((row) => row.id),
  )
  return rows.filter((row) => row.token && allowed.has(row.user_id))
}

/** Devices of employee logins whose employee is active and in the announcement's audience. */
async function audienceDevices(db, announcement) {
  const { data: rows, error } = await db.from(PUSH_TABLE).select('token,user_id')
  if (error || !Array.isArray(rows) || rows.length === 0) return []

  const failure = 'Could not check who should be notified.'
  const ids = [...new Set(rows.map((row) => row.user_id))]
  const users = await db.from('users').select('id,data').in('id', ids)
  if (users.error) throw new FinanceError(failure, 502)
  const logins = (users.data || []).filter(
    ({ data }) => data?.role !== 'admin' && data?.employeeId,
  )
  if (logins.length === 0) return []

  const employees = await db
    .from('employees')
    .select('id,data')
    .in('id', [...new Set(logins.map(({ data }) => data.employeeId))])
  if (employees.error) throw new FinanceError(failure, 502)
  const reached = new Set(
    (employees.data || [])
      .filter(({ data }) => data?.status !== 'Inactive' && matchesAudience(announcement, data))
      .map((row) => row.id),
  )
  const allowed = new Set(
    logins.filter(({ data }) => reached.has(data.employeeId)).map((row) => row.id),
  )
  return rows.filter((row) => row.token && allowed.has(row.user_id))
}

/** Sends one alert to every device and forgets devices that no longer exist. */
async function sendToDevices(db, creds, rows, message) {
  const accessToken = await getGoogleAccessToken(creds, FCM_SCOPE)
  const results = await Promise.all(
    rows.map(async ({ token }) => ({
      token,
      ...(await sendFcmToToken(creds, accessToken, token, message)),
    })),
  )
  const failed = results.filter((result) => !result.ok)
  const staleTokens = failed.filter((result) => result.unregistered).map((result) => result.token)
  if (staleTokens.length > 0) await db.from(PUSH_TABLE).delete().in('token', staleTokens)
  if (failed.length > 0) console.warn('[push] failed:', failed.map((r) => r.error).join(' | '))
  return {
    ok: true,
    sent: results.length - failed.length,
    total: results.length,
    cleaned: staleTokens.length,
    errors: failed.map((result) => result.error),
  }
}

/** "Kaviya went out · Client Visit · Kochi · 2:30 PM" */
function movementMessage(entry) {
  const out = formatTime12h(entry.outTime)
  const back = entry.returnTime ? formatTime12h(entry.returnTime) : ''
  return [
    `${entry.employeeName || 'An employee'} ${back ? 'logged a movement' : 'went out'}`,
    entry.purpose,
    entry.destination || entry.reason,
    back ? `${out} – ${back}` : out,
  ]
    .filter(Boolean)
    .map((part) => String(part).slice(0, 80))
    .join(' · ')
}

export async function pushRequest(db, user, body, _verifiedGmail, env = process.env) {
  const { action } = body || {}
  const email = String(user.email || '').trim().toLowerCase()
  const creds = resolveFcmCredentials(env)

  if (action === 'status') {
    const { data, error } = await db
      .from(PUSH_TABLE)
      .select('token')
      .eq('user_id', user.localId)
    if (tableUnavailable(error)) {
      return { configured: creds.configured, tableReady: false, subscribed: false, tokenCount: 0 }
    }
    if (error) throw new FinanceError(error.message || 'Could not check push status.', 502)
    const tokens = Array.isArray(data) ? data : []
    return {
      configured: creds.configured,
      tableReady: true,
      subscribed: tokens.length > 0,
      tokenCount: tokens.length,
    }
  }

  if (action === 'register') {
    const token = String(body.token || '').trim()
    check(token.length >= 20 && token.length <= 4096, 'Invalid push token.')
    const profile = await resolveUserProfile(db, user)
    const nowIso = new Date().toISOString()
    const { error } = await db.from(PUSH_TABLE).upsert(
      {
        token,
        user_id: user.localId,
        email,
        role: profile.role,
        employee_id: profile.employeeId,
        user_agent: String(body.userAgent || '').slice(0, 240),
        updated_at: nowIso,
      },
      { onConflict: 'token' },
    )
    if (tableUnavailable(error)) {
      throw new FinanceError(
        'Push notifications table not set up yet. Run the push_tokens SQL in Supabase.',
        503,
      )
    }
    if (error) throw new FinanceError(error.message || 'Could not save push subscription.', 502)
    return { ok: true, role: profile.role, configured: creds.configured }
  }

  if (action === 'unregister') {
    const token = String(body.token || '').trim()
    check(token.length >= 20, 'Invalid push token.')
    await db.from(PUSH_TABLE).delete().eq('token', token).eq('user_id', user.localId)
    return { ok: true }
  }

  if (action === 'test') {
    if (!creds.configured) {
      throw new FinanceError(
        'Push server credentials are missing. Add FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY in Vercel/server environment variables.',
        503,
      )
    }
    const { data: rows, error } = await db
      .from(PUSH_TABLE)
      .select('token,user_id')
      .eq('user_id', user.localId)
    if (tableUnavailable(error)) {
      throw new FinanceError('push_tokens table not found in Supabase.', 503)
    }
    if (error) throw new FinanceError(error.message || 'Could not load push tokens.', 502)
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new FinanceError('No registered devices found for your account. Tap Enable first.', 400)
    }

    return sendToDevices(db, creds, rows, {
      title: 'GenLab Push Active',
      body: 'Push notifications are working on this device.',
      url: '/leaves',
      tag: `test-${Date.now()}`,
    })
  }

  if (action === 'notify-leave-submitted') {
    if (!creds.configured) return { ok: true, sent: 0, skipped: 'fcm-not-configured' }
    const rows = await adminDevices(db, 'people-leaves')
    if (rows.length === 0) return { ok: true, sent: 0 }

    const profile = await resolveUserProfile(db, user)
    const employeeName =
      String(body.employeeName || '').trim() ||
      profile.name ||
      email.split('@')[0] ||
      'An employee'
    const leaveType = String(body.leaveType || 'Leave').trim()
    const dateLabel = formatLeaveDateLabel(body.leaveDate, body.endDate)
    const periodNote = String(body.leavePeriod || '').startsWith('partial') ? ' (Half day)' : ''
    const requestId = /^[\w-]{1,64}$/.test(body.requestId || '') ? body.requestId : ''

    return sendToDevices(db, creds, rows, {
      title: 'New Leave Request',
      body: `${employeeName} applied for ${leaveType} · ${dateLabel}${periodNote}`,
      url: requestId ? `/leaves?request=${requestId}` : '/leaves',
      tag: `leave-${requestId || body.leaveDate || Date.now()}`,
    })
  }

  if (action === 'notify-leave-decided') {
    if (!creds.configured) return { ok: true, sent: 0, skipped: 'fcm-not-configured' }
    const id = String(body.requestId || '')
    check(/^[\w-]{1,64}$/.test(id), 'Invalid leave request.')
    const actor = await db.from('users').select('id,data').eq('id', user.localId)
    check(adminCanOpen(actor.data?.[0]?.data, 'people-leaves'), 'Access denied.', 403)

    // The text comes from the saved request, so it always matches the real decision.
    const { data, error } = await db.from('leave_requests').select('*').eq('id', id)
    if (error) throw new FinanceError('Could not load the leave request.', 502)
    const request = data?.[0]
    const decision = { approved: 'approved', accepted: 'approved', rejected: 'rejected' }[
      String(request?.status || '').toLowerCase()
    ]
    check(request?.employee_id && decision, 'This leave request has no decision yet.', 409)

    const accounts = await db.from('users').select('id').eq('data->>employeeId', request.employee_id)
    if (accounts.error) throw new FinanceError('Could not find the employee account.', 502)
    const userIds = (accounts.data || []).map((row) => row.id)
    if (userIds.length === 0) return { ok: true, sent: 0 }
    const devices = await db.from(PUSH_TABLE).select('token,user_id').in('user_id', userIds)
    if (devices.error || !devices.data?.length) return { ok: true, sent: 0 }

    const halfDay = String(request.leave_period || '').startsWith('partial') ? ' (Half day)' : ''
    return sendToDevices(db, creds, devices.data, {
      title: decision === 'approved' ? 'Leave approved' : 'Leave rejected',
      body: `Your ${request.leave_type || 'leave'} for ${formatLeaveDateLabel(
        request.leave_date,
        request.end_date,
      )}${halfDay} was ${decision}.`,
      url: `/employee-dashboard/leaves?request=${id}`,
      tag: `leave-decision-${id}`,
    })
  }

  if (action === 'notify-movement-logged') {
    if (!creds.configured) return { ok: true, sent: 0, skipped: 'fcm-not-configured' }
    const id = String(body.movementId || '')
    check(/^mov_[\w-]{1,64}$/.test(id), 'Invalid movement entry.')
    // The text comes from the saved entry, and only its author can announce it, once it is new.
    const { data, error } = await db.from('attendance').select('id,data').eq('id', id)
    if (error) throw new FinanceError('Could not load the movement entry.', 502)
    const entry = data?.[0]?.data
    check(entry && entry.createdBy === user.localId, 'Movement entry not found.', 404)
    if (Date.now() - Number(entry.createdAt || 0) > MOVEMENT_ALERT_WINDOW_MS) {
      return { ok: true, sent: 0, skipped: 'old-entry' }
    }

    const rows = await adminDevices(db, 'people-movement')
    if (rows.length === 0) return { ok: true, sent: 0 }
    return sendToDevices(db, creds, rows, {
      title: 'Movement Register',
      body: movementMessage(entry),
      url: `/movement?entry=${id}`,
      tag: id,
    })
  }

  if (action === 'notify-announcement') {
    if (!creds.configured) return { ok: true, sent: 0, skipped: 'fcm-not-configured' }
    const id = String(body.announcementId || '')
    check(/^ann_[\w-]{1,64}$/.test(id), 'Invalid announcement.')
    const actor = await db.from('users').select('id,data').eq('id', user.localId)
    check(adminCanOpen(actor.data?.[0]?.data, 'people-announcements'), 'Access denied.', 403)

    // The server has no access to the table announcements are saved in, so the text comes with
    // the request. Only admins who may publish announcements get this far.
    const announcement = {
      audience: String(body.audience || 'all').slice(0, 200),
      audienceLabel: String(body.audienceLabel || '').slice(0, 200),
    }
    const title = String(body.title || '').trim().slice(0, 100)
    check(title, 'The announcement needs a title.')
    const message = String(body.message || '').replace(/\s+/g, ' ').trim()
    const label = { urgent: 'Urgent: ', important: 'Important: ' }[body.priority] || ''
    const rows = await audienceDevices(db, announcement)
    if (rows.length === 0) return { ok: true, sent: 0 }
    return sendToDevices(db, creds, rows, {
      title: `${label}${title}`,
      body: message.length > 180 ? `${message.slice(0, 179).trimEnd()}…` : message,
      url: `/employee-dashboard?announcement=${id}`,
      tag: id,
    })
  }

  throw new FinanceError('Unknown push notification request.')
}

export function handlePush(req, res, env = process.env) {
  return handleAuthenticatedRequest(req, res, env, (db, user, body, verifiedGmail) =>
    pushRequest(db, user, body, verifiedGmail, env),
  )
}

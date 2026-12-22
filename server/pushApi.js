import crypto from 'node:crypto'
import { handleAuthenticatedRequest } from './authenticatedRequest.js'
import { check, FinanceError } from './financeRules.js'

const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging'
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
const PUSH_TABLE = 'push_tokens'

let oauthCache = { key: '', token: '', expiresAt: 0 }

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

function base64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
}

async function getFcmAccessToken(creds) {
  const cacheKey = `${creds.projectId}:${creds.clientEmail}`
  if (oauthCache.key === cacheKey && oauthCache.token && Date.now() < oauthCache.expiresAt - 60_000) {
    return oauthCache.token
  }

  const now = Math.floor(Date.now() / 1000)
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claim = base64Url(
    JSON.stringify({
      iss: creds.clientEmail,
      scope: FCM_SCOPE,
      aud: GOOGLE_TOKEN_URL,
      iat: now,
      exp: now + 3600,
    }),
  )
  const unsigned = `${header}.${claim}`
  const signer = crypto.createSign('RSA-SHA256')
  signer.update(unsigned)
  signer.end()
  const signature = signer
    .sign(creds.privateKey, 'base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')

  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${signature}`,
    }),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok || !data.access_token) {
    throw new FinanceError(
      data.error_description || data.error || 'Could not authenticate with Firebase Cloud Messaging.',
      502,
    )
  }

  oauthCache = {
    key: cacheKey,
    token: data.access_token,
    expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000,
  }
  return oauthCache.token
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
              icon: '/Genlab.webp',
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

    const accessToken = await getFcmAccessToken(creds)
    const staleTokens = []
    const errors = []
    let sent = 0

    await Promise.all(
      rows.map(async (row) => {
        if (!row?.token) return
        const result = await sendFcmToToken(creds, accessToken, row.token, {
          title: 'GenLab Push Active',
          body: 'Push notifications are working on this device.',
          url: '/leaves',
          tag: `test-${Date.now()}`,
        })
        if (result.ok) sent += 1
        else {
          errors.push(result.error)
          if (result.unregistered) staleTokens.push(row.token)
        }
      }),
    )

    if (staleTokens.length > 0) {
      await db.from(PUSH_TABLE).delete().in('token', staleTokens)
    }
    return { ok: true, sent, total: rows.length, cleaned: staleTokens.length, errors }
  }

  if (action === 'notify-leave-submitted') {
    if (!creds.configured) {
      return { ok: true, sent: 0, skipped: 'fcm-not-configured' }
    }
    const { data: rows, error } = await db
      .from(PUSH_TABLE)
      .select('token,user_id')
      .eq('role', 'admin')
    if (tableUnavailable(error) || error || !Array.isArray(rows) || rows.length === 0) {
      return { ok: true, sent: 0 }
    }

    const profile = await resolveUserProfile(db, user)
    const employeeName =
      String(body.employeeName || '').trim() ||
      profile.name ||
      email.split('@')[0] ||
      'An employee'
    const leaveType = String(body.leaveType || 'Leave').trim()
    const dateLabel = formatLeaveDateLabel(body.leaveDate, body.endDate)
    const periodNote = String(body.leavePeriod || '').startsWith('partial') ? ' (Half day)' : ''

    const title = 'New Leave Request'
    const messageBody = `${employeeName} applied for ${leaveType} · ${dateLabel}${periodNote}`
    const accessToken = await getFcmAccessToken(creds)

    const staleTokens = []
    const errors = []
    let sent = 0

    await Promise.all(
      rows.map(async (row) => {
        if (!row?.token) return
        const result = await sendFcmToToken(creds, accessToken, row.token, {
          title,
          body: messageBody,
          url: '/leaves',
          tag: `leave-${body.leaveDate || Date.now()}`,
        })
        if (result.ok) sent += 1
        else {
          errors.push(result.error)
          if (result.unregistered) staleTokens.push(row.token)
        }
      }),
    )

    if (staleTokens.length > 0) {
      await db.from(PUSH_TABLE).delete().in('token', staleTokens)
    }

    return { ok: true, sent, total: rows.length, cleaned: staleTokens.length, errors }
  }

  throw new FinanceError('Unknown push notification request.')
}

export function handlePush(req, res, env = process.env) {
  return handleAuthenticatedRequest(req, res, env, (db, user, body, verifiedGmail) =>
    pushRequest(db, user, body, verifiedGmail, env),
  )
}

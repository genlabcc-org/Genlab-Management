import { createClient } from '@supabase/supabase-js'
import { check, FinanceError } from './financeRules.js'

async function parseBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body
  if (req.body) {
    try {
      return JSON.parse(req.body.toString())
    } catch {
      throw new FinanceError('Invalid request.')
    }
  }
  const parts = []
  let length = 0
  for await (const chunk of req) {
    length += chunk.length
    check(length <= 4450000, 'Request too large.', 413)
    parts.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString())
  } catch {
    throw new FinanceError('Invalid request.')
  }
}

export function financeConfig(env) {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
  const key = (env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
  const apiKey = env.FIREBASE_API_KEY || env.VITE_FIREBASE_API_KEY
  check(url, 'Server is missing SUPABASE_URL.', 503)
  check(apiKey, 'Server is missing FIREBASE_API_KEY.', 503)
  check(
    key && !key.startsWith('sb_publishable_') && key !== env.VITE_SUPABASE_PUBLISHABLE_KEY,
    'The server needs a private key. Set SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY on the server and restart it.',
    503,
  )
  return { key, url, apiKey }
}

// Called only after accounts:lookup has validated this exact Firebase ID token.
// A linked Google provider alone does not prove the current login used Google.
export function isVerifiedGmailLogin(user, token) {
  const email = user.email?.trim().toLowerCase()
  if (user.emailVerified !== true || !/^[^@\s]+@gmail\.com$/.test(email)) return false
  try {
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString())
    return (
      claims.sub === user.localId &&
      claims.email_verified === true &&
      claims.email?.trim().toLowerCase() === email &&
      claims.firebase?.sign_in_provider === 'google.com' &&
      user.providerUserInfo?.some(
        (provider) =>
          provider.providerId === 'google.com' &&
          provider.email?.trim().toLowerCase() === email &&
          !!provider.rawId &&
          claims.firebase.identities?.['google.com']?.includes(provider.rawId),
      ) === true
    )
  } catch {
    return false
  }
}

export async function handleAuthenticatedRequest(req, res, env, handler) {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Content-Type', 'application/json')
  try {
    check(req.method === 'POST', 'Use POST.', 405)
    const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1]
    check(token, 'Sign in again.', 401)
    const { key, url, apiKey } = financeConfig(env)
    const response = await fetch(
      'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(apiKey),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: token }),
      },
    )
    const user = response.ok && (await response.json()).users?.[0]
    check(user?.localId && user.email && !user.disabled, 'Session expired. Sign in again.', 401)
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
    const body = await parseBody(req)
    const verifiedGmail = body?.action === 'login' && isVerifiedGmailLogin(user, token)
    res.end(JSON.stringify(await handler(db, user, body, verifiedGmail)))
  } catch (error) {
    res.statusCode = error instanceof FinanceError ? error.status : 500
    res.end(
      JSON.stringify({
        error: error instanceof FinanceError ? error.message : 'Unable to process the request.',
      }),
    )
  }
}

import { getGoogleAccessToken } from './googleAccessToken.js'
import { resolveFcmCredentials } from './pushApi.js'

const ACCOUNTS_SCOPE = 'https://www.googleapis.com/auth/identitytoolkit'
const DATABASE_ROLE = 'authenticated'

async function accounts(creds, action, body) {
  const token = await getGoogleAccessToken(creds, ACCOUNTS_SCOPE)
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(creds.projectId)}/accounts:${action}`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  )
  if (!response.ok) throw new Error(`Firebase accounts:${action} returned ${response.status}`)
  return response.json()
}

/**
 * Supabase expects a `role` in the sign-in token, which Firebase does not add by itself.
 * It only says "signed in"; what a person may do is decided by the database rules.
 * Returns true when the role was just added, so the browser must fetch a new token.
 */
export async function ensureDatabaseRole(user, env = process.env) {
  if (user.tokenRole === DATABASE_ROLE) return false
  const creds = resolveFcmCredentials(env)
  if (!creds.configured) return false

  const found = await accounts(creds, 'lookup', { localId: [user.localId] })
  const claims = JSON.parse(found.users?.[0]?.customAttributes || '{}')
  if (claims.role !== DATABASE_ROLE) {
    await accounts(creds, 'update', {
      localId: user.localId,
      customAttributes: JSON.stringify({ ...claims, role: DATABASE_ROLE }),
    })
  }
  return true
}

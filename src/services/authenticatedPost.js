import { auth } from './firebase.js'

export async function authenticatedPost(path, body, signal) {
  const token = await auth.currentUser?.getIdToken()
  if (!token) throw new Error('Sign in again.')
  const response = await fetch(path, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result)
    throw new Error(result?.error || 'Request failed. Check your connection or document size.')
  return result
}

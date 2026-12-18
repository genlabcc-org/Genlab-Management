import { auth } from './firebase.js'

export async function finance(body, signal) {
  const token = await auth.currentUser?.getIdToken()
  if (!token) throw new Error('Sign in again.')
  const response = await fetch('/api/finance', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result)
    throw new Error(
      result?.error || 'Finance request failed. Check your connection or document size.',
    )
  return result
}

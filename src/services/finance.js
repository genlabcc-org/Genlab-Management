import { authenticatedPost } from './authenticatedPost.js'

export function finance(body, signal) {
  return authenticatedPost('/api/finance', body, signal)
}

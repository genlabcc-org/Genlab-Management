import { useEffect, useState } from 'react'

const IDLE = { data: [], loading: false, error: null }

/**
 * Keeps a live Firestore listener open while the component is mounted.
 * `subscribe(onData, onError)` must return an unsubscribe function and should be
 * memoised with useCallback; pass `null` to stay idle (e.g. signed out).
 */
export function useSubscription(subscribe) {
  const [state, setState] = useState({ data: [], loading: true, error: null, source: null })

  useEffect(() => {
    if (!subscribe) return undefined
    return subscribe(
      (data) => setState({ data, loading: false, error: null, source: subscribe }),
      (error) => setState({ data: [], loading: false, error, source: subscribe }),
    )
  }, [subscribe])

  if (!subscribe) return IDLE
  // Still loading until the *current* subscription has delivered its first result.
  if (state.source !== subscribe) return { data: [], loading: true, error: null }
  return state
}

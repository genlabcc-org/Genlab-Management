import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { useAuth } from '../context/AuthContext.jsx'
import { subscribeMovementsOn } from '../services/db/movementService.js'
import { toISODate } from '../utils/date.js'
import { useSubscription } from './useSubscription.js'

const STORAGE_PREFIX = 'genlab:seen-movements:'
const LOCAL_EVENT = 'genlab:seen-movements-changed'

function subscribeStorage(onChange) {
  window.addEventListener(LOCAL_EVENT, onChange)
  window.addEventListener('storage', onChange)
  return () => {
    window.removeEventListener(LOCAL_EVENT, onChange)
    window.removeEventListener('storage', onChange)
  }
}

function readRaw(key) {
  try {
    return (key && localStorage.getItem(key)) || ''
  } catch {
    return ''
  }
}

/** Saved as { date, ids }, so yesterday's entries are dropped by themselves. */
function parseSeen(raw, today) {
  try {
    const saved = JSON.parse(raw || '{}')
    return saved.date === today && Array.isArray(saved.ids) ? saved.ids : []
  } catch {
    return []
  }
}

/** Today's movements logged by employees that this admin has not opened from the bell yet. */
export function useAdminMovementNotifications() {
  const { user, isEmployeeRole } = useAuth()
  const today = toISODate()
  const storageKey = !isEmployeeRole && user?.id ? `${STORAGE_PREFIX}${user.id}` : ''

  const subscribe = useCallback(
    (onData, onError) => subscribeMovementsOn(today, onData, onError),
    [today],
  )
  const { data: movements } = useSubscription(storageKey ? subscribe : null)
  const rawSeen = useSyncExternalStore(subscribeStorage, () => readRaw(storageKey))

  const unreadMovements = useMemo(() => {
    const seen = new Set(parseSeen(rawSeen, today))
    return movements.filter((m) => m.createdByRole === 'employee' && !seen.has(m.id))
  }, [movements, rawSeen, today])

  const markMovementsSeen = useCallback(
    (ids) => {
      if (!storageKey || ids.length === 0) return
      const seen = new Set([...parseSeen(readRaw(storageKey), today), ...ids])
      try {
        localStorage.setItem(storageKey, JSON.stringify({ date: today, ids: [...seen] }))
      } catch {
        // storage unavailable
      }
      window.dispatchEvent(new CustomEvent(LOCAL_EVENT))
    },
    [storageKey, today],
  )

  return { unreadMovements, markMovementsSeen }
}

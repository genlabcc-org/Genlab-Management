import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '../context/AuthContext.jsx'
import { useEmployees } from '../context/EmployeesContext.jsx'
import { useLeaveRequests } from './useCollections.js'

const STORAGE_PREFIX = 'genlab:seen-leaves:'
const LOCAL_EVENT = 'genlab:seen-leaves-changed'

function readLocalSeen(key) {
  if (!key) return {}
  try {
    const raw = localStorage.getItem(key)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeLocalSeen(key, map) {
  if (!key) return
  try {
    localStorage.setItem(key, JSON.stringify(map))
  } catch {
    // ignore storage quota issues
  }
  window.dispatchEvent(new CustomEvent(LOCAL_EVENT, { detail: { key } }))
}

/**
 * Tracks pending employee leave requests for admins (Sidebar pending count + Topbar Bell unread list).
 */
export function useAdminLeaveNotifications() {
  const { user, isEmployeeRole } = useAuth()
  const { employees } = useEmployees()
  const { leaves } = useLeaveRequests()

  const storageKey = !isEmployeeRole && user?.id ? `${STORAGE_PREFIX}${user.id}` : ''
  const [localSeen, setLocalSeen] = useState(() => readLocalSeen(storageKey))

  useEffect(() => {
    setLocalSeen(readLocalSeen(storageKey))
    if (!storageKey) return undefined
    const sync = () => setLocalSeen(readLocalSeen(storageKey))
    window.addEventListener(LOCAL_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(LOCAL_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [storageKey])

  const employeeById = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees],
  )

  const pendingLeaves = useMemo(() => {
    if (isEmployeeRole) return []
    return leaves
      .filter((r) => r.status === 'pending')
      .map((r) => {
        const emp = r.employeeId ? employeeById.get(r.employeeId) : null
        return {
          ...r,
          employeeName: emp?.name || 'Employee',
          employeeCode: emp?.code || '',
        }
      })
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
  }, [isEmployeeRole, leaves, employeeById])

  const unreadLeaves = useMemo(() => {
    if (isEmployeeRole) return []
    return pendingLeaves.filter((r) => {
      const seenTs = Number(localSeen[r.id] || 0)
      const createdTs = Number(r.createdAt || 0)
      if (seenTs > 0 && seenTs >= createdTs) return false
      return true
    })
  }, [isEmployeeRole, pendingLeaves, localSeen])

  const markLeaveSeen = useCallback(
    (leaveId) => {
      if (!leaveId || !storageKey) return
      const next = { ...readLocalSeen(storageKey), [leaveId]: Date.now() }
      writeLocalSeen(storageKey, next)
    },
    [storageKey],
  )

  const markAllLeavesSeen = useCallback(() => {
    if (!storageKey || unreadLeaves.length === 0) return
    const now = Date.now()
    const next = { ...readLocalSeen(storageKey) }
    unreadLeaves.forEach((r) => {
      next[r.id] = now
    })
    writeLocalSeen(storageKey, next)
  }, [storageKey, unreadLeaves])

  return {
    pendingLeaves,
    pendingCount: pendingLeaves.length,
    unreadLeaves,
    unreadLeaveCount: unreadLeaves.length,
    markLeaveSeen,
    markAllLeavesSeen,
  }
}

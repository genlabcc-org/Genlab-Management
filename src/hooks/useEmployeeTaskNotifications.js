import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '../context/AuthContext.jsx'
import { useEmployees } from '../context/EmployeesContext.jsx'
import { useAllTasks } from './useCollections.js'
import { updateTask } from '../services/db/tasksService.js'
import { isTaskAssignedToEmployee } from '../utils/taskAssignees.js'

const STORAGE_PREFIX = 'genlab:seen-tasks:'
const LOCAL_EVENT = 'genlab:seen-tasks-changed'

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
 * Tracks unread tasks assigned to the signed-in user (works on both Employee and Admin/Manager portals).
 * Combines per-assignee `seenByAssignees[empId]` in Supabase with instant localStorage sync across
 * Sidebar, Topbar Bell, MobileBottomNav, and Employee Dashboard.
 */
export function useEmployeeTaskNotifications() {
  const { user } = useAuth()
  const { employees } = useEmployees()
  const { tasks } = useAllTasks()

  const me = useMemo(() => {
    const email = String(user?.email || '').trim().toLowerCase()
    if (email) {
      const byEmail = employees.find((e) => String(e.email || '').trim().toLowerCase() === email)
      if (byEmail) return byEmail
    }
    const nameKey = String(user?.name || '').trim().toLowerCase()
    if (nameKey) {
      return employees.find((e) => String(e.name || '').trim().toLowerCase() === nameKey) || null
    }
    return null
  }, [employees, user?.email, user?.name])

  const storageKey = me?.id ? `${STORAGE_PREFIX}${me.id}` : ''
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

  const unreadTasks = useMemo(() => {
    if (!me) return []
    const myId = me.id
    const myUid = user?.id || ''

    return tasks
      .filter((t) => {
        const status = t.status || (t.done ? 'done' : 'todo')
        if (t.done || status === 'done' || status === 'dropped') return false

        if (!isTaskAssignedToEmployee(t, me, employees)) return false

        // Ignore tasks created or self-claimed by the employee themselves
        if (t.assignedByRole === 'employee') return false
        if (t.createdByRole === 'employee' && t.assignedByRole !== 'admin') return false
        if (myUid && t.ownerUid === myUid && t.assignedByRole !== 'admin') return false

        const assignedTs = Number(
          t.assignedAtByAssignee?.[myId] || t.assignedAt || t.createdAt || 0,
        )
        const hasSeenMap = Boolean(t.seenByAssignees && typeof t.seenByAssignees === 'object')
        const remoteSeenTs = hasSeenMap
          ? Number(t.seenByAssignees[myId] || 0)
          : Number(t.seenByAssigneeAt || 0)
        const localSeenTs = Number(localSeen[t.id] || 0)
        const seenTs = Math.max(remoteSeenTs, localSeenTs)

        if (seenTs > 0 && seenTs >= assignedTs) return false
        return true
      })
      .sort(
        (a, b) =>
          Number(b.assignedAtByAssignee?.[myId] || b.assignedAt || b.updatedAt || b.createdAt || 0) -
          Number(a.assignedAtByAssignee?.[myId] || a.assignedAt || a.updatedAt || a.createdAt || 0),
      )
  }, [me, employees, user?.id, tasks, localSeen])

  const markTaskSeen = useCallback(
    async (taskId) => {
      if (!taskId || !storageKey || !me?.id) return
      const now = Date.now()
      const next = { ...readLocalSeen(storageKey), [taskId]: now }
      writeLocalSeen(storageKey, next)
      const target = tasks.find((t) => t.id === taskId)
      const prevMap =
        target?.seenByAssignees && typeof target.seenByAssignees === 'object'
          ? target.seenByAssignees
          : {}
      try {
        await updateTask(taskId, {
          seenByAssignees: { ...prevMap, [me.id]: now },
        })
      } catch {
        // local seen state already keeps UI clean if offline
      }
    },
    [storageKey, me?.id, tasks],
  )

  const markAllSeen = useCallback(async () => {
    if (!storageKey || !me?.id || unreadTasks.length === 0) return
    const now = Date.now()
    const next = { ...readLocalSeen(storageKey) }
    const targets = unreadTasks.map((t) => ({
      id: t.id,
      prevMap:
        t.seenByAssignees && typeof t.seenByAssignees === 'object' ? t.seenByAssignees : {},
    }))
    targets.forEach(({ id }) => {
      next[id] = now
    })
    writeLocalSeen(storageKey, next)
    await Promise.allSettled(
      targets.map(({ id, prevMap }) =>
        updateTask(id, { seenByAssignees: { ...prevMap, [me.id]: now } }),
      ),
    )
  }, [storageKey, me?.id, unreadTasks])

  return {
    unreadTasks,
    unreadCount: unreadTasks.length,
    markTaskSeen,
    markAllSeen,
  }
}

import { useCallback, useMemo } from 'react'
import { useAuth } from '../context/AuthContext.jsx'
import { subscribeProjects } from '../services/db/projectsService.js'
import { subscribeClients } from '../services/db/clientsService.js'
import { subscribeCatalogItems } from '../services/db/catalogService.js'
import { subscribeLeads } from '../services/db/leadsService.js'
import { subscribeAnnouncements } from '../services/db/announcementsService.js'
import { subscribeReimbursements } from '../services/db/reimbursementsService.js'
import { subscribeAllTasks, subscribeMyTasks } from '../services/db/tasksService.js'
import { subscribeLeaveRequests } from '../services/db/leaveRequestsService.js'
import { subscribeAllMovements, subscribeEmployeeMovements } from '../services/db/movementService.js'
import { subscribeUsers } from '../services/db/usersService.js'
import { useSubscription } from './useSubscription.js'

const byNewest = (a, b) => (b.createdAt || 0) - (a.createdAt || 0)

const projectStatusRank = (status) => {
  const s = String(status || '').trim().toLowerCase()
  if (s === 'completed') return 1
  if (s === 'dropped') return 2
  return 0
}

const taskStatusRank = (task) => {
  const s = String(task?.status || '').trim().toLowerCase()
  if (s === 'dropped' || s === 'drop' || s === 'cancelled' || s === 'canceled') return 2
  if (Boolean(task?.done) || s === 'done' || s === 'completed' || s === 'complete') return 1
  return 0
}

export function useProjects() {
  const { data, loading, error } = useSubscription(subscribeProjects)
  const projects = useMemo(
    () =>
      [...data].sort((a, b) => {
        const rankDiff = projectStatusRank(a.status) - projectStatusRank(b.status)
        if (rankDiff !== 0) return rankDiff
        return byNewest(a, b)
      }),
    [data],
  )
  return { projects, loading, error }
}

export function useClients() {
  const { data, loading, error } = useSubscription(subscribeClients)
  const clients = useMemo(() => [...data].sort(byNewest), [data])
  return { clients, loading, error }
}

export function useCatalogItems() {
  const { data, loading, error } = useSubscription(subscribeCatalogItems)
  const items = useMemo(() => [...data].sort(byNewest), [data])
  return { items, loading, error }
}

export function useLeads() {
  const { data, loading, error } = useSubscription(subscribeLeads)
  const leads = useMemo(() => [...data].sort(byNewest), [data])
  return { leads, loading, error }
}

export function useReimbursements() {
  const { data, loading, error } = useSubscription(subscribeReimbursements)
  const reimbursements = useMemo(() => [...data].sort(byNewest), [data])
  return { reimbursements, loading, error }
}

export function useAnnouncements() {
  const { data, loading, error } = useSubscription(subscribeAnnouncements)
  const announcements = useMemo(() => [...data].sort(byNewest), [data])
  return { announcements, loading, error }
}

export function useLeaveRequests() {
  const { data, loading, error } = useSubscription(subscribeLeaveRequests)
  const leaves = useMemo(() => [...data].sort(byNewest), [data])
  return { leaves, loading, error }
}

const byLatestMovement = (a, b) => {
  if (a.status !== b.status) return a.status === 'out' ? -1 : 1
  if (a.date !== b.date) return (b.date || '').localeCompare(a.date || '')
  if (a.outTime !== b.outTime) return (b.outTime || '').localeCompare(a.outTime || '')
  return (b.createdAt || 0) - (a.createdAt || 0)
}

export function useAllMovements() {
  const { data, loading, error } = useSubscription(subscribeAllMovements)
  const movements = useMemo(() => [...data].sort(byLatestMovement), [data])
  return { movements, loading, error }
}

export function useEmployeeMovements(employeeId) {
  const subscribe = useCallback(
    (onData, onError) => subscribeEmployeeMovements(employeeId, onData, onError),
    [employeeId],
  )
  const { data, loading, error } = useSubscription(employeeId ? subscribe : null)
  const movements = useMemo(() => [...data].sort(byLatestMovement), [data])
  return { movements, loading, error }
}

export function useUsers() {
  const { data, loading, error } = useSubscription(subscribeUsers)
  const users = useMemo(
    () => [...data].sort((a, b) => (b.lastLoginAt || 0) - (a.lastLoginAt || 0)),
    [data],
  )
  return { users, loading, error }
}

/** The signed-in user's own tasks (excludes calendar-only events), soonest due date first. */
export function useMyTasks() {
  const { user } = useAuth()
  const uid = user?.id
  const subscribe = useCallback(
    (onData, onError) => subscribeMyTasks(uid, onData, onError),
    [uid],
  )
  const { data, loading, error } = useSubscription(uid ? subscribe : null)
  const tasks = useMemo(
    () =>
      data
        .filter((item) => item.kind !== 'event')
        .sort((a, b) => {
          const rankDiff = taskStatusRank(a) - taskStatusRank(b)
          if (rankDiff !== 0) return rankDiff
          return (a.dueDate || '9999') < (b.dueDate || '9999') ? -1 : 1
        }),
    [data],
  )
  return { tasks, loading, error }
}

/** All workspace tasks and planner events. */
export function useAllTasks() {
  const { data, loading, error } = useSubscription(subscribeAllTasks)
  const items = useMemo(
    () =>
      [...data].sort((a, b) => {
        const rankDiff = taskStatusRank(a) - taskStatusRank(b)
        if (rankDiff !== 0) return rankDiff
        return (a.dueDate || a.date || '9999').localeCompare(b.dueDate || b.date || '9999')
      }),
    [data],
  )
  const tasks = useMemo(() => items.filter((i) => i.kind !== 'event'), [items])
  const events = useMemo(() => items.filter((i) => i.kind === 'event'), [items])
  return { items, tasks, events, loading, error }
}

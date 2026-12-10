import { useCallback, useMemo } from 'react'
import { useAuth } from '../context/AuthContext.jsx'
import { subscribeProjects } from '../services/db/projectsService.js'
import { subscribeClients } from '../services/db/clientsService.js'
import { subscribeCatalogItems } from '../services/db/catalogService.js'
import { subscribeLeads } from '../services/db/leadsService.js'
<<<<<<< Updated upstream
=======
import { subscribeDeals } from '../services/db/dealsService.js'
import { subscribeReimbursements } from '../services/db/reimbursementsService.js'
>>>>>>> Stashed changes
import { subscribeAllTasks, subscribeMyTasks } from '../services/db/tasksService.js'
import { subscribeLeaveRequests } from '../services/db/leaveRequestsService.js'
import { subscribeAllMovements, subscribeEmployeeMovements } from '../services/db/movementService.js'
import { subscribeUsers } from '../services/db/usersService.js'
import { useSubscription } from './useSubscription.js'

const byNewest = (a, b) => (b.createdAt || 0) - (a.createdAt || 0)

export function useProjects() {
  const { data, loading, error } = useSubscription(subscribeProjects)
  const projects = useMemo(() => [...data].sort(byNewest), [data])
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

<<<<<<< Updated upstream
=======
export function useDeals() {
  const { data, loading, error } = useSubscription(subscribeDeals)
  const deals = useMemo(() => [...data].sort(byNewest), [data])
  return { deals, loading, error }
}

export function useReimbursements() {
  const { data, loading, error } = useSubscription(subscribeReimbursements)
  const reimbursements = useMemo(() => [...data].sort(byNewest), [data])
  return { reimbursements, loading, error }
}

>>>>>>> Stashed changes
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
          if (a.done !== b.done) return a.done ? 1 : -1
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
        if (Boolean(a.done) !== Boolean(b.done)) return a.done ? 1 : -1
        return (a.dueDate || a.date || '9999').localeCompare(b.dueDate || b.date || '9999')
      }),
    [data],
  )
  const tasks = useMemo(() => items.filter((i) => i.kind !== 'event'), [items])
  const events = useMemo(() => items.filter((i) => i.kind === 'event'), [items])
  return { items, tasks, events, loading, error }
}

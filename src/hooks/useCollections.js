import { useCallback, useMemo } from 'react'
import { useAuth } from '../context/AuthContext.jsx'
import { subscribeProjects } from '../services/db/projectsService.js'
import { subscribeClients } from '../services/db/clientsService.js'
import { subscribeMyTasks } from '../services/db/tasksService.js'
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

/** The signed-in user's own tasks, soonest due date first. */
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
      [...data].sort((a, b) => {
        if (a.done !== b.done) return a.done ? 1 : -1
        return (a.dueDate || '9999') < (b.dueDate || '9999') ? -1 : 1
      }),
    [data],
  )
  return { tasks, loading, error }
}

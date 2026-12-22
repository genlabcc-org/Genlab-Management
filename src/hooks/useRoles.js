import { useSubscription } from './useSubscription.js'
import { subscribeRoles } from '../services/db/rolesService.js'

export function useRoles() {
  const { data, loading, error } = useSubscription(subscribeRoles)
  return { roles: data, loading, error }
}

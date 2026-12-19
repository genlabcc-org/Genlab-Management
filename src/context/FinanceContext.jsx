/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useMemo } from 'react'
import { useAuth } from './AuthContext.jsx'
import { finance } from '../services/finance.js'
import { createFinanceCache } from '../services/financeCache.js'

const FinanceContext = createContext(null)
export const useFinance = () => useContext(FinanceContext)

export function FinanceProvider({ children }) {
  const { user, permissions, isEmployeeRole: self } = useAuth()
  const preference = 'finance.org.' + user.id + (self ? '.employee' : '.admin')
  const scope = JSON.stringify([preference, user.email, permissions ?? null])
  const value = useMemo(() => {
    const cache = createFinanceCache(finance, self)
    try {
      cache.prefer(sessionStorage.getItem(preference))
    } catch {
      // Organization selection also works with session storage disabled.
    }
    return {
      cache,
      self,
      scope,
      selectOrganization(org) {
        cache.prefer(org)
        try {
          sessionStorage.setItem(preference, org)
        } catch {
          // Only the selected organization ID is ever persisted.
        }
      },
    }
  }, [preference, scope, self])

  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>
}

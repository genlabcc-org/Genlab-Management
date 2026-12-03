/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  loginWithEmail,
  loginWithGoogle,
  logoutUser,
  resetPassword,
  subscribeToAuth,
} from '../services/authService.js'
import { saveUserProfile, subscribeUserRole } from '../services/db/usersService.js'

const AuthContext = createContext(null)

function readStoredRole() {
  try {
    const r = localStorage.getItem('genlab.auth.role')
    return r === 'employee' ? 'employee' : 'admin'
  } catch {
    return 'admin'
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [role, setRole] = useState(readStoredRole)
  // True until Firebase Auth + Supabase role resolution complete.
  const [initializing, setInitializing] = useState(true)

  useEffect(() => {
    let active = true
    const unsub = subscribeToAuth(async (nextUser) => {
      if (!active) return
      setUser(nextUser)
      if (nextUser) {
        try {
          const resolved = await saveUserProfile(nextUser)
          if (active && (resolved === 'admin' || resolved === 'employee')) {
            setRole(resolved)
          }
        } catch {
          if (active) setRole(readStoredRole())
        }
      }
      if (active) setInitializing(false)
    })
    return () => {
      active = false
      unsub()
    }
  }, [])

  // Keep role live if an Admin updates it in Settings -> Users & Access
  useEffect(() => {
    if (!user?.id) return undefined
    return subscribeUserRole(user.id, (nextRole) => {
      setRole(nextRole)
      try {
        localStorage.setItem('genlab.auth.role', nextRole)
      } catch {
        /* ignore storage errors */
      }
    })
  }, [user?.id])

  const login = useCallback(
    ({ email, password, remember }) => loginWithEmail(email, password, remember),
    [],
  )
  const loginGoogle = useCallback((remember) => loginWithGoogle(remember), [])
  const logout = useCallback(() => logoutUser(), [])

  const value = useMemo(
    () => ({
      user,
      role,
      isAdmin: role === 'admin',
      isEmployeeRole: role === 'employee',
      initializing,
      isAuthenticated: Boolean(user),
      login,
      loginGoogle,
      logout,
      resetPassword,
    }),
    [user, role, initializing, login, loginGoogle, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}

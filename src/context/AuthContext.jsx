/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  loginWithEmail,
  loginWithGoogle,
  logoutUser,
  resetPassword,
  subscribeToAuth,
} from '../services/authService.js'
import {
  saveUserProfile,
  subscribeUserRole,
  verifyPortalAccess,
} from '../services/db/usersService.js'

const AuthContext = createContext(null)

function readStoredPortal() {
  try {
    return localStorage.getItem('genlab.auth.role') === 'admin' ? 'admin' : 'employee'
  } catch {
    return 'employee'
  }
}

function writeStoredPortal(portal) {
  try {
    localStorage.setItem('genlab.auth.role', portal)
  } catch {
    /* ignore storage errors */
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [role, setRole] = useState(readStoredPortal)
  // True until Firebase Auth + Supabase portal access verification complete.
  const [initializing, setInitializing] = useState(true)
  // Prevents subscribeToAuth from racing while login() / loginGoogle() is verifying access.
  const authenticatingRef = useRef(false)

  useEffect(() => {
    let active = true
    const unsub = subscribeToAuth(async (nextUser) => {
      if (!active) return
      if (authenticatingRef.current) return

      if (!nextUser) {
        setUser(null)
        setInitializing(false)
        return
      }

      const storedPortal = readStoredPortal()
      try {
        const check = await verifyPortalAccess(nextUser, storedPortal)
        if (!active) return
        if (!check.allowed) {
          await logoutUser().catch(() => {})
          setUser(null)
          setInitializing(false)
          return
        }
        writeStoredPortal(check.portal)
        setRole(check.portal)
        setUser(nextUser)
        saveUserProfile(nextUser, check.accountRole).catch(() => {})
      } catch {
        if (!active) return
        setUser(nextUser)
      }
      if (active) setInitializing(false)
    })
    return () => {
      active = false
      unsub()
    }
  }, [])

  // If an admin revokes another admin's role while they are on the Admin portal,
  // immediately switch them out of Admin mode.
  useEffect(() => {
    if (!user?.id) return undefined
    return subscribeUserRole(user.id, (nextAccountRole) => {
      if (nextAccountRole === 'employee' && role === 'admin') {
        writeStoredPortal('employee')
        setRole('employee')
      }
    })
  }, [user?.id, role])

  const completeSignIn = useCallback(async (authFn, portal) => {
    const targetPortal = portal === 'admin' ? 'admin' : 'employee'
    authenticatingRef.current = true
    try {
      const signedInUser = await authFn()
      const check = await verifyPortalAccess(signedInUser, targetPortal)
      if (!check.allowed) {
        await logoutUser().catch(() => {})
        setUser(null)
        throw new Error(check.error)
      }
      writeStoredPortal(check.portal)
      setRole(check.portal)
      setUser(signedInUser)
      saveUserProfile(signedInUser, check.accountRole).catch(() => {})
      return signedInUser
    } finally {
      authenticatingRef.current = false
    }
  }, [])

  const login = useCallback(
    ({ email, password, remember, portal = 'employee' }) =>
      completeSignIn(() => loginWithEmail(email, password, remember), portal),
    [completeSignIn],
  )

  const loginGoogle = useCallback(
    (remember, portal = 'employee') =>
      completeSignIn(() => loginWithGoogle(remember), portal),
    [completeSignIn],
  )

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

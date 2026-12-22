/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  consumeGoogleRedirectResult,
  consumeRedirectPortal,
  loginWithEmail,
  loginWithGoogle,
  logoutUser,
  resetPassword,
  subscribeToAuth,
} from '../services/authService.js'
import {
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
  const [permissions, setPermissions] = useState(null)
  const [canAccessAdmin, setCanAccessAdmin] = useState(false)
  const [canAccessEmployee, setCanAccessEmployee] = useState(false)
  const [redirectError, setRedirectError] = useState('')
  // True until Firebase Auth + Supabase portal access verification complete.
  const [initializing, setInitializing] = useState(true)
  // Prevents subscribeToAuth from racing while login() / loginGoogle() is verifying access.
  const authenticatingRef = useRef(false)

  useEffect(() => {
    let active = true
    let unsub = () => {}

    const init = async () => {
      try {
        const redirectUser = await consumeGoogleRedirectResult()
        if (!active) return
        if (redirectUser) {
          const pendingPortal = consumeRedirectPortal() || readStoredPortal()
          const check = await verifyPortalAccess(redirectUser, pendingPortal)
          if (!active) return
          if (!check.allowed) {
            await logoutUser().catch(() => {})
            setUser(null)
            setCanAccessAdmin(false)
            setCanAccessEmployee(false)
            setRedirectError(check.error || 'Access denied.')
            setInitializing(false)
          } else {
            writeStoredPortal(check.portal)
            setRole(check.portal)
            setCanAccessAdmin(Boolean(check.canAccessAdmin))
            setCanAccessEmployee(Boolean(check.canAccessEmployee))
            setPermissions(check.permissions)
            setUser(redirectUser)
            setInitializing(false)
          }
        }
      } catch (err) {
        if (!active) return
        consumeRedirectPortal()
        if (!err?.silent) {
          setRedirectError(err?.message || 'Google sign-in failed. Please try again.')
        }
      }

      if (!active) return
      unsub = subscribeToAuth(async (nextUser) => {
        if (!active) return
        if (authenticatingRef.current) return

        if (!nextUser) {
          setUser(null)
          setCanAccessAdmin(false)
          setCanAccessEmployee(false)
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
            setCanAccessAdmin(false)
            setCanAccessEmployee(false)
            setInitializing(false)
            return
          }
          writeStoredPortal(check.portal)
          setRole(check.portal)
          setCanAccessAdmin(Boolean(check.canAccessAdmin))
          setCanAccessEmployee(Boolean(check.canAccessEmployee))
          setPermissions(check.permissions)
          setUser(nextUser)
        } catch {
          if (!active) return
          setUser(null)
        }
        if (active) setInitializing(false)
      })
    }

    init()
    return () => {
      active = false
      unsub()
    }
  }, [])

  // If an admin revokes another admin's role while they are on the Admin portal,
  // immediately switch them out of Admin mode.
  useEffect(() => {
    if (!user?.id) return undefined
    return subscribeUserRole(user.id, (nextAccountRole, pages) => {
      setPermissions(pages ?? null)
      setCanAccessAdmin(nextAccountRole === 'admin')
      if (nextAccountRole === 'employee' && role === 'admin') {
        writeStoredPortal('employee')
        setRole('employee')
      }
    })
  }, [user?.id, role])

  const completeSignIn = useCallback(async (authFn, portal) => {
    const targetPortal = portal === 'admin' ? 'admin' : 'employee'
    setRedirectError('')
    authenticatingRef.current = true
    try {
      const outcome = await authFn()
      if (outcome && typeof outcome === 'object' && outcome.redirected) {
        return null
      }
      const signedInUser =
        outcome && typeof outcome === 'object' && 'user' in outcome ? outcome.user : outcome
      const check = await verifyPortalAccess(signedInUser, targetPortal)
      if (!check.allowed) {
        await logoutUser().catch(() => {})
        setUser(null)
        setCanAccessAdmin(false)
        setCanAccessEmployee(false)
        throw new Error(check.error)
      }
      writeStoredPortal(check.portal)
      setRole(check.portal)
      setCanAccessAdmin(Boolean(check.canAccessAdmin))
      setCanAccessEmployee(Boolean(check.canAccessEmployee))
      setPermissions(check.permissions)
      setUser(signedInUser)
      return signedInUser
    } finally {
      authenticatingRef.current = false
    }
  }, [])

  const switchPortal = useCallback(
    async (targetPortal) => {
      if (!user) return { allowed: false, error: 'Not signed in.' }
      const nextPortal = targetPortal === 'admin' ? 'admin' : 'employee'
      const check = await verifyPortalAccess(user, nextPortal)
      if (!check.allowed) {
        return { allowed: false, error: check.error || 'Access denied.' }
      }
      writeStoredPortal(check.portal)
      setRole(check.portal)
      setCanAccessAdmin(Boolean(check.canAccessAdmin))
      setCanAccessEmployee(Boolean(check.canAccessEmployee))
      return { allowed: true, portal: check.portal }
    },
    [user],
  )

  const login = useCallback(
    ({ email, password, remember, portal = 'employee' }) =>
      completeSignIn(() => loginWithEmail(email, password, remember), portal),
    [completeSignIn],
  )

  const loginGoogle = useCallback(
    (remember, portal = 'employee') =>
      completeSignIn(() => loginWithGoogle(remember, portal), portal),
    [completeSignIn],
  )

  const clearRedirectError = useCallback(() => setRedirectError(''), [])

  const logout = useCallback(() => logoutUser(), [])

  const value = useMemo(
    () => ({
      user,
      permissions,
      role,
      isAdmin: role === 'admin',
      isEmployeeRole: role === 'employee',
      canAccessAdmin,
      canAccessEmployee,
      initializing,
      isAuthenticated: Boolean(user),
      redirectError,
      clearRedirectError,
      login,
      loginGoogle,
      logout,
      resetPassword,
      switchPortal,
    }),
    [
      user,
      permissions,
      role,
      canAccessAdmin,
      canAccessEmployee,
      initializing,
      redirectError,
      clearRedirectError,
      login,
      loginGoogle,
      logout,
      switchPortal,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}

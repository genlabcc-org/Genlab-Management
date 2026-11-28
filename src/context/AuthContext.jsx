/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  loginWithEmail,
  loginWithGoogle,
  logoutUser,
  resetPassword,
  subscribeToAuth,
} from '../services/authService.js'
import { saveUserProfile } from '../services/db/usersService.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  // True until Firebase tells us whether someone is already signed in.
  const [initializing, setInitializing] = useState(true)

  useEffect(
    () =>
      subscribeToAuth((nextUser) => {
        setUser(nextUser)
        setInitializing(false)
        // Keep users/{uid} up to date in Firestore; a failure here must not block sign-in.
        if (nextUser) saveUserProfile(nextUser).catch(() => {})
      }),
    [],
  )

  const login = useCallback(
    ({ email, password, remember }) => loginWithEmail(email, password, remember),
    [],
  )
  const loginGoogle = useCallback((remember) => loginWithGoogle(remember), [])
  const logout = useCallback(() => logoutUser(), [])

  const value = useMemo(
    () => ({
      user,
      initializing,
      isAuthenticated: Boolean(user),
      login,
      loginGoogle,
      logout,
      resetPassword,
    }),
    [user, initializing, login, loginGoogle, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}

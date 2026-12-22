/**
 * Authentication service — Firebase Auth (email/password + Google).
 * UI code talks to this file only, never to Firebase directly.
 */
import {
  browserLocalPersistence,
  browserSessionPersistence,
  getRedirectResult,
  onAuthStateChanged,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth'
import { auth, googleProvider } from './firebase.js'

const ERROR_MESSAGES = {
  'auth/invalid-email': 'Please enter a valid email address.',
  'auth/invalid-credential': 'Incorrect email or password.',
  'auth/wrong-password': 'Incorrect email or password.',
  'auth/user-not-found': 'No account found with this email.',
  'auth/user-disabled': 'This account has been disabled. Contact your admin.',
  'auth/too-many-requests': 'Too many attempts. Please wait a moment and try again.',
  'auth/network-request-failed': 'Network error. Check your connection and try again.',
  'auth/popup-blocked': 'The Google sign-in popup was blocked. Allow popups and try again.',
  'auth/operation-not-allowed': 'This sign-in method is not enabled in Firebase yet.',
  'auth/unauthorized-domain': 'This domain is not authorised for sign-in in Firebase.',
  'auth/account-exists-with-different-credential':
    'An account already exists with this email using a different sign-in method.',
}

/** Errors that mean the user simply closed/cancelled — no message needed. */
const SILENT_ERRORS = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request']

export class AuthError extends Error {
  constructor(code) {
    super(ERROR_MESSAGES[code] || 'Something went wrong. Please try again.')
    this.code = code
    this.silent = SILENT_ERRORS.includes(code)
  }
}

function nameFromEmail(email = '') {
  return email
    .split('@')[0]
    .replace(/[._-]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(' ')
}

/** Firebase user → the plain user object the app uses. */
export function toAppUser(firebaseUser) {
  if (!firebaseUser) return null
  return {
    id: firebaseUser.uid,
    email: firebaseUser.email,
    name: firebaseUser.displayName || nameFromEmail(firebaseUser.email) || 'Team Member',
    photoURL: firebaseUser.photoURL,
    provider: firebaseUser.providerData[0]?.providerId || 'password',
    emailVerified: firebaseUser.emailVerified,
  }
}

async function run(action) {
  try {
    return await action()
  } catch (error) {
    throw new AuthError(error.code)
  }
}

const persistenceFor = (remember) => (remember ? browserLocalPersistence : browserSessionPersistence)

export function loginWithEmail(email, password, remember = true) {
  return run(async () => {
    await setPersistence(auth, persistenceFor(remember))
    const { user } = await signInWithEmailAndPassword(auth, email.trim(), password)
    return toAppUser(user)
  })
}

const REDIRECT_PORTAL_KEY = 'genlab.auth.redirectPortal'

export function consumeRedirectPortal() {
  try {
    const val = localStorage.getItem(REDIRECT_PORTAL_KEY)
    localStorage.removeItem(REDIRECT_PORTAL_KEY)
    return val === 'admin' || val === 'employee' ? val : null
  } catch {
    return null
  }
}

export function loginWithGoogle(remember = true, portal = 'employee') {
  return run(async () => {
    const targetPortal = portal === 'admin' ? 'admin' : 'employee'
    // Keep signInWithPopup synchronous with the user tap when remember=true
    // (browserLocalPersistence is Firebase Web Auth's default). Awaiting
    // setPersistence before signInWithPopup breaks transient user activation
    // on mobile Safari & Home Screen PWAs and causes popups to be blocked.
    if (!remember) {
      await setPersistence(auth, browserSessionPersistence)
    }
    try {
      const { user } = await signInWithPopup(auth, googleProvider)
      return { user: toAppUser(user), redirected: false }
    } catch (error) {
      if (
        error?.code === 'auth/popup-blocked' ||
        error?.code === 'auth/operation-not-supported-in-this-environment'
      ) {
        try {
          localStorage.setItem('genlab.auth.role', targetPortal)
          localStorage.setItem(REDIRECT_PORTAL_KEY, targetPortal)
        } catch {
          /* ignore storage errors */
        }
        await signInWithRedirect(auth, googleProvider)
        return { user: null, redirected: true }
      }
      throw error
    }
  })
}

export function consumeGoogleRedirectResult() {
  return run(async () => {
    const result = await getRedirectResult(auth)
    return result?.user ? toAppUser(result.user) : null
  })
}

export function resetPassword(email) {
  return run(() => sendPasswordResetEmail(auth, email.trim()))
}

export function logoutUser() {
  return signOut(auth)
}

export function subscribeToAuth(callback) {
  return onAuthStateChanged(auth, (firebaseUser) => callback(toAppUser(firebaseUser)))
}

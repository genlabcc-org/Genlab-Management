import { deleteToken, getMessaging, getToken, isSupported, onMessage } from 'firebase/messaging'
import { app } from './firebase.js'
import { authenticatedPost } from './authenticatedPost.js'

const TOKEN_STORAGE_KEY = 'genlab.fcm.token'
const VAPID_KEY = String(import.meta.env.VITE_FIREBASE_VAPID_KEY || '').trim()

let messagingPromise = null

function getMessagingInstance() {
  if (!messagingPromise) {
    messagingPromise = isSupported()
      .then((ok) => (ok ? getMessaging(app) : null))
      .catch(() => null)
  }
  return messagingPromise
}

export function isIosDevice() {
  if (typeof navigator === 'undefined') return false
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  )
}

export function isStandalonePwa() {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator?.standalone === true
  )
}

export function getStoredPushToken() {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY) || ''
  } catch {
    return ''
  }
}

function setStoredPushToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token)
    else localStorage.removeItem(TOKEN_STORAGE_KEY)
  } catch {
    /* localStorage unavailable */
  }
}

export function getPushEnvironment() {
  const hasApis =
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  const iosNeedsInstall = isIosDevice() && !isStandalonePwa()
  const permission =
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'

  return {
    supported: hasApis,
    vapidConfigured: Boolean(VAPID_KEY),
    needsIosInstall: iosNeedsInstall,
    permission,
    storedToken: getStoredPushToken(),
  }
}

async function getSwRegistration() {
  const existing = await navigator.serviceWorker.getRegistration('/firebase-messaging-sw.js')
  if (existing) return existing
  return navigator.serviceWorker.register('/firebase-messaging-sw.js', { scope: '/' })
}

export async function enablePushNotifications() {
  const env = getPushEnvironment()
  if (!env.supported) {
    throw new Error('This browser does not support push notifications.')
  }
  if (env.needsIosInstall) {
    throw new Error('On iPhone/iPad, tap Share → Add to Home Screen first, then enable notifications.')
  }
  if (!env.vapidConfigured) {
    throw new Error('Missing VITE_FIREBASE_VAPID_KEY in environment settings.')
  }

  const permission =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission()
  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? 'Notifications are blocked in your browser settings.'
        : 'Notification permission was not granted.',
    )
  }

  const messaging = await getMessagingInstance()
  if (!messaging) {
    throw new Error('Firebase Messaging is not supported in this browser window.')
  }

  const serviceWorkerRegistration = await getSwRegistration()
  await navigator.serviceWorker.ready

  const token = await getToken(messaging, {
    vapidKey: VAPID_KEY,
    serviceWorkerRegistration,
  })
  if (!token) {
    throw new Error('Could not obtain a Firebase push token for this device.')
  }

  await authenticatedPost('/api/push', {
    action: 'register',
    token,
    userAgent: navigator.userAgent || '',
  })
  setStoredPushToken(token)
  return token
}

export async function disablePushNotifications() {
  const stored = getStoredPushToken()
  try {
    const messaging = await getMessagingInstance()
    if (messaging) await deleteToken(messaging).catch(() => {})
  } catch {
    /* ignore */
  }
  if (stored) {
    await authenticatedPost('/api/push', {
      action: 'unregister',
      token: stored,
    }).catch(() => {})
  }
  setStoredPushToken('')
}

/** Silently refreshes & syncs an already-enabled device token on login/reload. */
export async function syncPushTokenIfGranted() {
  const env = getPushEnvironment()
  if (!env.supported || env.needsIosInstall || !env.vapidConfigured) return null
  if (env.permission !== 'granted' || !env.storedToken) return null

  try {
    const messaging = await getMessagingInstance()
    if (!messaging) return null
    const serviceWorkerRegistration = await getSwRegistration()
    await navigator.serviceWorker.ready
    const token = await getToken(messaging, {
      vapidKey: VAPID_KEY,
      serviceWorkerRegistration,
    })
    if (!token) return null
    await authenticatedPost('/api/push', {
      action: 'register',
      token,
      userAgent: navigator.userAgent || '',
    })
    setStoredPushToken(token)
    return token
  } catch {
    return null
  }
}

export async function subscribeForegroundPush(onPayload) {
  const env = getPushEnvironment()
  if (!env.supported || !env.vapidConfigured) return () => {}
  const messaging = await getMessagingInstance()
  if (!messaging) return () => {}
  return onMessage(messaging, (payload) => {
    onPayload?.(payload)
  })
}

export function sendTestPushNotification() {
  return authenticatedPost('/api/push', { action: 'test' })
}

/** Fire-and-forget push notification to admins when an employee submits a leave request. */
export function notifyAdminsLeaveSubmitted({
  employeeName = '',
  leaveType = '',
  leavePeriod = '',
  leaveDate = '',
  endDate = '',
  reason = '',
  requestId = '',
}) {
  return authenticatedPost('/api/push', {
    action: 'notify-leave-submitted',
    requestId,
    employeeName,
    leaveType,
    leavePeriod,
    leaveDate,
    endDate,
    reason,
  }).catch((err) => {
    console.warn('[push] Could not send leave notification:', err?.message || err)
    return null
  })
}

/** Fire-and-forget push notification to admins when an employee logs a movement. */
export function notifyAdminsMovementLogged(movementId) {
  return authenticatedPost('/api/push', { action: 'notify-movement-logged', movementId }).catch(
    (err) => {
      console.warn('[push] Could not send movement notification:', err?.message || err)
      return null
    },
  )
}

/** Fire-and-forget push notification to the employee when their leave is approved or rejected. */
export function notifyEmployeeLeaveDecided(requestId) {
  return authenticatedPost('/api/push', { action: 'notify-leave-decided', requestId }).catch(
    (err) => {
      console.warn('[push] Could not send leave decision:', err?.message || err)
      return null
    },
  )
}

/** Fire-and-forget push notification to the employees a new announcement is for. */
export function notifyEmployeesAnnouncement({
  id,
  title,
  message,
  priority,
  audience,
  audienceLabel,
}) {
  return authenticatedPost('/api/push', {
    action: 'notify-announcement',
    announcementId: id,
    title,
    message,
    priority,
    audience,
    audienceLabel,
  }).catch((err) => {
    console.warn('[push] Could not send announcement:', err?.message || err)
    return null
  })
}

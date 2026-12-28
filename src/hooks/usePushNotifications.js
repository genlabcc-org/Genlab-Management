import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext.jsx'
import {
  disablePushNotifications,
  enablePushNotifications,
  getPushEnvironment,
  sendTestPushNotification,
  subscribeForegroundPush,
  syncPushTokenIfGranted,
} from '../services/pushNotifications.js'

export function usePushNotifications({ onNavigate } = {}) {
  const { user } = useAuth()
  const [env, setEnv] = useState(getPushEnvironment)
  const [busy, setBusy] = useState(false)
  const [testing, setTesting] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')
  const [error, setError] = useState('')

  const refreshEnv = useCallback(() => {
    setEnv(getPushEnvironment())
  }, [])

  // Keep already-granted device subscriptions synced when signing in or switching portals.
  useEffect(() => {
    if (!user?.id) return undefined
    let active = true
    syncPushTokenIfGranted().then(() => {
      if (active) refreshEnv()
    })
    return () => {
      active = false
    }
  }, [user?.id, refreshEnv])

  // Show a native browser notification if a push arrives while the tab is open in foreground.
  useEffect(() => {
    if (!user?.id) return undefined
    let unsubscribe = () => {}
    let cancelled = false

    subscribeForegroundPush(async (payload) => {
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
      const title = payload?.notification?.title || payload?.data?.title || 'GenLab Management'
      const body = payload?.notification?.body || payload?.data?.body || ''
      const url = payload?.data?.url || payload?.fcmOptions?.link || '/leaves'
      const tag = payload?.data?.tag || 'genlab-push'

      try {
        // Prefer serviceWorkerRegistration.showNotification so foreground notifications
        // also display on iOS Safari PWA and Android Chrome (where `new Notification` throws).
        const reg =
          (await navigator.serviceWorker?.getRegistration('/firebase-messaging-sw.js')) ||
          (await navigator.serviceWorker?.ready)
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(title, {
            body,
            icon: '/icon-192.png',
            badge: '/notification-badge.png',
            tag,
            renotify: true,
            data: { url },
          })
          return
        }
      } catch {
        /* Fall through to window Notification */
      }

      try {
        const notif = new Notification(title, {
          body,
          icon: '/icon-192.png',
          tag,
        })
        notif.onclick = () => {
          window.focus()
          if (url && onNavigate) onNavigate(url)
          notif.close()
        }
      } catch {
        /* Browser does not support direct Notification constructor */
      }
    }).then((unsub) => {
      if (cancelled) unsub?.()
      else if (typeof unsub === 'function') unsubscribe = unsub
    })

    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [user?.id, onNavigate])

  const enable = useCallback(async () => {
    setBusy(true)
    setError('')
    try {
      await enablePushNotifications()
      refreshEnv()
      return true
    } catch (err) {
      setError(err?.message || 'Could not enable push notifications.')
      refreshEnv()
      return false
    } finally {
      setBusy(false)
    }
  }, [refreshEnv])

  const disable = useCallback(async () => {
    setBusy(true)
    setError('')
    try {
      await disablePushNotifications()
      refreshEnv()
    } catch (err) {
      setError(err?.message || 'Could not disable push notifications.')
    } finally {
      setBusy(false)
    }
  }, [refreshEnv])

  const sendTest = useCallback(async () => {
    setTesting(true)
    setError('')
    setStatusMessage('')
    try {
      const res = await sendTestPushNotification()
      if (res?.sent > 0) {
        setStatusMessage(`Sent test alert to ${res.sent} device${res.sent === 1 ? '' : 's'}.`)
      } else {
        setError(res?.errors?.[0] || 'Push delivery failed.')
      }
    } catch (err) {
      setError(err?.message || 'Could not send test notification.')
    } finally {
      setTesting(false)
    }
  }, [])

  const enabled = env.permission === 'granted' && Boolean(env.storedToken)

  return {
    supported: env.supported,
    vapidConfigured: env.vapidConfigured,
    needsIosInstall: env.needsIosInstall,
    permission: env.permission,
    enabled,
    busy,
    testing,
    statusMessage,
    error,
    enable,
    disable,
    sendTest,
  }
}

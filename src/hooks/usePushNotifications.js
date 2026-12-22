import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext.jsx'
import {
  disablePushNotifications,
  enablePushNotifications,
  getPushEnvironment,
  subscribeForegroundPush,
  syncPushTokenIfGranted,
} from '../services/pushNotifications.js'

export function usePushNotifications({ onNavigate } = {}) {
  const { user } = useAuth()
  const [env, setEnv] = useState(getPushEnvironment)
  const [busy, setBusy] = useState(false)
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

    subscribeForegroundPush((payload) => {
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
      const title = payload?.notification?.title || payload?.data?.title || 'GenLab Management'
      const body = payload?.notification?.body || payload?.data?.body || ''
      const url = payload?.data?.url || payload?.fcmOptions?.link || '/leaves'
      try {
        const notif = new Notification(title, {
          body,
          icon: '/Genlab.webp',
          tag: payload?.data?.tag || 'genlab-push',
        })
        notif.onclick = () => {
          window.focus()
          if (url && onNavigate) onNavigate(url)
          notif.close()
        }
      } catch {
        /* Fallback to service worker notification if window Notification constructor is restricted */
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

  const enabled = env.permission === 'granted' && Boolean(env.storedToken)

  return {
    supported: env.supported,
    vapidConfigured: env.vapidConfigured,
    needsIosInstall: env.needsIosInstall,
    permission: env.permission,
    enabled,
    busy,
    error,
    enable,
    disable,
  }
}

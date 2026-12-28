/* GenLab Management — Firebase Cloud Messaging Web Push Service Worker */

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('push', (event) => {
  let payload = {}
  try {
    payload = event.data ? event.data.json() : {}
  } catch {
    payload = { notification: { title: 'GenLab Management', body: event.data?.text() || '' } }
  }

  const notif = payload.notification || {}
  const data = payload.data || {}
  const title = notif.title || data.title || 'GenLab Management'
  const body = notif.body || data.body || ''
  const targetUrl = data.url || payload.fcmOptions?.link || '/'
  const tag = data.tag || 'genlab-push'

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: notif.icon || '/icon-192.png',
      badge: '/notification-badge.png',
      tag,
      renotify: true,
      data: { url: targetUrl },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const rawUrl = event.notification.data?.url || '/'
  const targetUrl = new URL(rawUrl, self.location.origin).href

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          client.focus()
          if ('navigate' in client) return client.navigate(targetUrl)
          return client
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl)
      return undefined
    }),
  )
})

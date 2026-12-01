self.addEventListener('push', (event) => {
  if (!event.data) return

  const notification = event.data.json()
  event.waitUntil(
    self.registration.showNotification(notification.title, {
      body: notification.body,
      icon: '/logo.svg',
      data: { url: notification.url || '/admin' },
    })
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const targetUrl = new URL(event.notification.data?.url || '/admin', self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const adminWindow = clients.find((client) => new URL(client.url).origin === self.location.origin)
      return adminWindow ? adminWindow.navigate(targetUrl).then(() => adminWindow.focus()) : self.clients.openWindow(targetUrl)
    })
  )
})

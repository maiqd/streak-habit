// Imported by the generated service worker (vite.config.ts). It runs without the app, so it can't read localStorage.
// Messages come from ReminderMessages.cs in the API.
;(() => {
  const API = self.location.hostname === 'habit.datmai.net' ? 'https://api.habit.datmai.net' : 'http://localhost:5042'

  function read(event) {
    // iOS hands over a notification it has already parsed; other browsers give the raw message.
    if (event.notification) return event.notification
    try { return event.data.json().notification ?? {} } catch { return {} }
  }

  async function show(event) {
    const { title, body, tag, data } = read(event)
    const left = data?.left
    // Safari withdraws permission from a site that gets a push and shows nothing, so this can't depend on the number.
    const badge = Number.isInteger(left) && self.navigator.setAppBadge ? self.navigator.setAppBadge(left).catch(() => {}) : undefined
    await self.registration.showNotification(title || 'Streak', { body: body || 'Open Streak to see today.', tag, icon: '/pwa-192x192.png' })
    await badge
  }

  async function open() {
    const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    await (open ? open.focus() : self.clients.openWindow('/'))
  }

  // The browser replaced this device's subscription. If this fails, the next app open repairs it.
  async function renew(event) {
    const key = event.oldSubscription?.options?.applicationServerKey
    const subscription = event.newSubscription ??
      (key ? await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }) : null)
    if (!subscription) return
    const { endpoint, keys } = subscription.toJSON()
    await self.fetch(`${API}/reminders/device`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-Streak-Request': '1' },
      body: JSON.stringify({ endpoint, p256dh: keys.p256dh, auth: keys.auth, timeZoneId: Intl.DateTimeFormat().resolvedOptions().timeZone, confirm: false }),
    })
  }

  self.addEventListener('push', (event) => event.waitUntil(show(event)))
  self.addEventListener('notificationclick', (event) => {
    event.notification.close()
    event.waitUntil(open())
  })
  self.addEventListener('pushsubscriptionchange', (event) => event.waitUntil(renew(event)))
})()

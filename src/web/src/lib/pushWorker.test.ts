import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'

const source = readFileSync('public/push-worker.js', 'utf8')

// The script runs as a classic service worker, so it only sees what a worker has.
function worker(host = 'habit.datmai.net') {
  const handlers: Record<string, (e: unknown) => void> = {}
  const windows: { focus: ReturnType<typeof vi.fn> }[] = []
  const self = {
    location: { hostname: host },
    addEventListener: (type: string, h: (e: unknown) => void) => { handlers[type] = h },
    registration: { showNotification: vi.fn(async () => {}), pushManager: { subscribe: vi.fn() } },
    navigator: { setAppBadge: vi.fn(async (_n: number) => {}) } as { setAppBadge?: (n: number) => Promise<void> },
    clients: { matchAll: vi.fn(async () => windows), openWindow: vi.fn(async () => {}) },
    fetch: vi.fn(async () => new Response('{}')),
  }
  new Function('self', source)(self)
  const fire = async (type: string, event: Record<string, unknown>) => {
    const waits: Promise<unknown>[] = []
    handlers[type]({ ...event, waitUntil: (p: Promise<unknown>) => waits.push(p) })
    expect(waits).toHaveLength(1)
    await Promise.all(waits)
  }
  return { self, windows, fire }
}
const MESSAGE = { web_push: 8030, mutable: true, notification: { title: '2 habits left today', body: 'Read and Walk', tag: 'daily-reminder', navigate: 'https://habit.datmai.net/', data: { left: 2 } } }
const data = (value: unknown) => ({ json: () => value })

describe('push', () => {
  it('shows the message and the number', async () => {
    const { self, fire } = worker()
    await fire('push', { data: data(MESSAGE) })
    expect(self.registration.showNotification).toHaveBeenCalledWith('2 habits left today', expect.objectContaining({ body: 'Read and Walk', tag: 'daily-reminder' }))
    expect(self.navigator.setAppBadge).toHaveBeenCalledWith(2)
  })
  it('leaves the number alone when the message has none', async () => {
    const { self, fire } = worker()
    await fire('push', { data: data({ notification: { title: 'Reminders are on', body: 'x' } }) })
    expect(self.navigator.setAppBadge).not.toHaveBeenCalled()
  })
  it('reads the notification that iOS has already parsed', async () => {
    const { self, fire } = worker()
    await fire('push', { data: null, notification: { title: '1 habit left today', body: 'Read', tag: 'daily-reminder', data: { left: 1 } } })
    expect(self.registration.showNotification).toHaveBeenCalledWith('1 habit left today', expect.objectContaining({ body: 'Read' }))
    expect(self.navigator.setAppBadge).toHaveBeenCalledWith(1)
  })
  it('always shows something, or Safari takes the permission away', async () => {
    const { self, fire } = worker()
    await fire('push', { data: { json: () => { throw new SyntaxError('bad') } } })
    await fire('push', { data: null })
    expect(self.registration.showNotification).toHaveBeenCalledTimes(2)
    expect(self.registration.showNotification).toHaveBeenLastCalledWith('Streak', expect.anything())
  })
  it('shows the message when the number fails or is not supported', async () => {
    const failing = worker()
    failing.self.navigator.setAppBadge = async () => { throw new Error('no') }
    await failing.fire('push', { data: data(MESSAGE) })
    expect(failing.self.registration.showNotification).toHaveBeenCalledOnce()
    const without = worker()
    delete without.self.navigator.setAppBadge
    await without.fire('push', { data: data(MESSAGE) })
    expect(without.self.registration.showNotification).toHaveBeenCalledOnce()
  })
})

describe('notificationclick', () => {
  it('brings an open Streak to the front', async () => {
    const { self, windows, fire } = worker(), close = vi.fn()
    windows.push({ focus: vi.fn(async () => {}) })
    await fire('notificationclick', { notification: { close } })
    expect(close).toHaveBeenCalled()
    expect(windows[0].focus).toHaveBeenCalled()
    expect(self.clients.openWindow).not.toHaveBeenCalled()
  })
  it('opens Streak when it is closed', async () => {
    const { self, fire } = worker()
    await fire('notificationclick', { notification: { close() {} } })
    expect(self.clients.openWindow).toHaveBeenCalledWith('/')
  })
})

describe('pushsubscriptionchange', () => {
  const sub = { toJSON: () => ({ endpoint: 'https://push/new', keys: { p256dh: 'k', auth: 'a' } }) }
  it('registers the replacement without a confirmation', async () => {
    const { self, fire } = worker()
    await fire('pushsubscriptionchange', { newSubscription: sub })
    const [url, init] = self.fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.habit.datmai.net/reminders/device')
    expect(init).toMatchObject({ method: 'POST', credentials: 'include', headers: { 'X-Streak-Request': '1', 'Content-Type': 'application/json' } })
    expect(JSON.parse(init.body as string)).toEqual({ endpoint: 'https://push/new', p256dh: 'k', auth: 'a', confirm: false, timeZoneId: Intl.DateTimeFormat().resolvedOptions().timeZone })
  })
  it('subscribes again with the old key when there is no replacement', async () => {
    const { self, fire } = worker('localhost')
    self.registration.pushManager.subscribe.mockResolvedValue(sub)
    const options = { applicationServerKey: new ArrayBuffer(65), userVisibleOnly: true }
    await fire('pushsubscriptionchange', { newSubscription: null, oldSubscription: { options } })
    expect(self.registration.pushManager.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: options.applicationServerKey })
    expect((self.fetch.mock.calls[0] as unknown as [string])[0]).toBe('http://localhost:5042/reminders/device')
  })
  it('leaves the repair to the next app open when it knows too little', async () => {
    const { self, fire } = worker()
    await fire('pushsubscriptionchange', { newSubscription: null, oldSubscription: null })
    expect(self.fetch).not.toHaveBeenCalled()
  })
})

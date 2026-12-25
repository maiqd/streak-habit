import { authRequest, readError, REMINDER_PATHS } from './api'
import type { auth as authModule } from './auth.svelte'
import { toLocalDate } from './domain/dates'
import type { PushEnv } from './pushEnv'
import type { createStore } from './store.svelte'

// Whose reminders this browser shows. The browser's own subscription can't say that.
export const REMINDERS_KEY = 'streak.reminders'
interface Saved { accountId: string; time: string }
interface ServerStatus { available: boolean; publicKey: string | null; time: string | null }
export type ReminderState = 'guest' | 'install' | 'unsupported' | 'blocked' | 'unavailable' | 'off' | 'on' | 'stopped'

const DEFAULT_TIME = '20:00'
const NETWORK_ERROR = 'Could not reach the server.'
const DISMISSED = 'Allow notifications to turn reminders on.'
const BROWSER_REFUSED = 'This browser would not turn on notifications. Try again.'
const CONFIRMED = 'You should see a notification now.'
const NOT_CONFIRMED = 'Reminders are on, but the test notification could not be sent.'

export function createReminders({ store, auth, storage, env }: { store: ReturnType<typeof createStore>; auth: typeof authModule; storage: Storage; env: PushEnv }) {
  let saved = $state<Saved | null>(load())
  let subscribed = $state(false)
  let permission = $state<NotificationPermission>('default')
  let server = $state<ServerStatus | null>(null)
  let busy = $state<'on' | 'off' | null>(null)
  let message = $state('')
  let error = $state('')
  let queue: Promise<unknown> = Promise.resolve()
  let timer: ReturnType<typeof setTimeout> | undefined
  const cleanup: (() => void)[] = []

  const account = $derived(store.doc.sync?.accountId ?? null)
  const mine = $derived(saved != null && saved.accountId === account)
  const status = $derived.by((): ReminderState => {
    if (!env.supported()) return env.needsInstall() ? 'install' : 'unsupported'
    if (mine) return permission === 'denied' ? 'blocked' : permission === 'granted' && subscribed ? 'on' : 'stopped'
    if (auth.status === 'signed-out' || (!account && auth.status === 'unknown')) return 'guest'
    if (!account) return 'unavailable' // signed in, but the habits are still loading or waiting for an answer
    if (permission === 'denied') return 'blocked'
    return server?.available ? 'off' : 'unavailable'
  })

  function load(): Saved | null {
    try {
      const v = JSON.parse(storage.getItem(REMINDERS_KEY) ?? 'null') as Saved | null
      return typeof v?.accountId === 'string' && typeof v.time === 'string' ? v : null
    } catch { return null }
  }
  function save(next: Saved | null) {
    saved = next
    try {
      if (next) storage.setItem(REMINDERS_KEY, JSON.stringify(next))
      else storage.removeItem(REMINDERS_KEY)
    } catch { /* storage unavailable: works until the app closes */ }
  }

  // One change at a time, so a tap can't race the check that runs when the app opens.
  function enqueue(job: () => Promise<void>): Promise<void> {
    const run = queue.then(job)
    queue = run.catch(() => {})
    return run
  }

  async function post<T>(path: string, body: unknown): Promise<{ ok: true; value: T | null } | { ok: false; error: string }> {
    try {
      const res = await authRequest(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      if (!res.ok) return { ok: false, error: await readError(res) }
      return { ok: true, value: res.status === 204 ? null : ((await res.json()) as T) }
    } catch {
      return { ok: false, error: NETWORK_ERROR }
    }
  }

  function register(sub: PushSubscription, confirm: boolean) {
    const { endpoint, keys } = sub.toJSON()
    return post<{ time: string; sent: boolean }>(REMINDER_PATHS.device, { endpoint, p256dh: keys?.p256dh, auth: keys?.auth, timeZoneId: env.timeZone(), confirm })
  }

  // The current subscription if it was made for this server's key, otherwise a new one.
  async function subscription(publicKey: string): Promise<PushSubscription | null> {
    try {
      const sub = await env.subscription()
      if (sub && usesKey(sub, publicKey)) return sub
      await sub?.unsubscribe()
      return await env.subscribe(publicKey)
    } catch { return null }
  }

  // Unsubscribing in the browser is what stops reminders; the server drops the device at its next send.
  async function forget(): Promise<string | null> {
    let endpoint: string | null = null
    try {
      const sub = await env.subscription()
      endpoint = sub?.endpoint ?? null
      await sub?.unsubscribe()
    } catch { /* already gone */ }
    subscribed = false
    save(null)
    env.setBadge(0)
    return endpoint
  }

  async function check() {
    if (!env.supported()) return
    permission = env.permission()
    // While the habits can't be read, "no account" is not known to be true.
    if (store.loadError) return
    if (saved && saved.accountId !== account) await forget()
    if (saved) subscribed = (await env.subscription().catch(() => null)) != null

    const askedFor = account
    if (!askedFor || auth.status !== 'signed-in') return
    try {
      const res = await authRequest(REMINDER_PATHS.status)
      if (!res.ok) return
      const answer = (await res.json()) as ServerStatus
      if (account !== askedFor) return
      server = answer
    } catch { return }
    if (!saved || !server.publicKey || permission !== 'granted') return

    const sub = await subscription(server.publicKey)
    subscribed = sub != null
    if (!sub || account !== askedFor) return
    const r = await register(sub, false)
    if (r.ok && r.value && account === askedFor) save({ accountId: askedFor, time: r.value.time })
  }
  const recheck = () => void enqueue(check)

  function clear() { message = ''; error = '' }

  // "HH:mm" sorts like a time.
  const localTime = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

  // Only from the reminder time on: ticks in the iPhone widget can't update the number, so an earlier one would often be wrong.
  function paintBadge() {
    clearTimeout(timer)
    if (status !== 'on' || !saved) return
    const now = store.now, time = saved.time
    if (localTime(now) >= time) {
      const today = toLocalDate(now)
      env.setBadge(store.vm.habits.filter((h) => !h.state.todayDone && h.state.status(today) !== 'fire').length)
      return
    }
    env.setBadge(0)
    const [h, m] = time.split(':').map(Number)
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m)
    timer = setTimeout(() => store.tick(), at.getTime() - now.getTime() + 50)
  }

  return {
    get state() { return status },
    get time() { return (mine && saved?.time) || server?.time || DEFAULT_TIME },
    get busy() { return busy },
    get message() { return message },
    get error() { return error },

    // Call before the first auth.refresh(), whose answer starts the first check.
    start() {
      cleanup.push(
        auth.onChange(recheck),
        $effect.root(() => {
          // Signing out, removing the habits and switching accounts all change this.
          $effect(() => { void account; recheck() })
          $effect(paintBadge)
        }),
      )
      const onVisible = () => { if (document.visibilityState === 'visible') recheck() }
      document.addEventListener('visibilitychange', onVisible)
      cleanup.push(() => document.removeEventListener('visibilitychange', onVisible))
    },

    // Call straight from the tap: iPhones only show the question then.
    turnOn(): Promise<void> {
      clear()
      busy = 'on'
      const asked = env.ask()
      return enqueue(async () => {
        permission = await asked
        const accountId = account, publicKey = server?.publicKey
        if (permission !== 'granted') { if (permission === 'default') error = DISMISSED; return }
        if (!accountId || !publicKey) { error = NETWORK_ERROR; return }
        const sub = await subscription(publicKey)
        if (!sub) { error = BROWSER_REFUSED; return }
        const r = await register(sub, true)
        if (!r.ok || !r.value || account !== accountId) {
          await forget()
          error = r.ok ? '' : r.error
          return
        }
        subscribed = true
        save({ accountId, time: r.value.time })
        message = r.value.sent ? CONFIRMED : NOT_CONFIRMED
      }).finally(() => { busy = null })
    },

    turnOff(): Promise<void> {
      clear()
      busy = 'off'
      return enqueue(async () => {
        const endpoint = await forget()
        if (endpoint) await post(REMINDER_PATHS.remove, { endpoint })
      }).finally(() => { busy = null })
    },

    async setTime(time: string): Promise<void> {
      if (!time) return
      clear()
      await enqueue(async () => {
        const r = await post<{ time: string }>(REMINDER_PATHS.status, { time })
        if (!r.ok) { error = r.error; return }
        if (saved && r.value) save({ ...saved, time: r.value.time })
      })
    },

    dispose() {
      clearTimeout(timer)
      for (const off of cleanup.splice(0)) off()
    },
  }
}

function usesKey(sub: PushSubscription, publicKey: string): boolean {
  const used = sub.options?.applicationServerKey
  if (!used) return true // some browsers don't say
  return btoa(String.fromCharCode(...new Uint8Array(used))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '') === publicKey
}

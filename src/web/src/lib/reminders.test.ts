import { flushSync } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { auth } from './auth.svelte'
import { addSubject, newDoc, toggleToday } from './domain/actions'
import { STORAGE_KEY } from './domain/persistence'
import { emptyBound, mergeGuest } from './domain/sync'
import type { PushEnv } from './pushEnv'
import { createReminders, REMINDERS_KEY } from './reminders.svelte'
import { createStore } from './store.svelte'

const KEY = 'BAEC' // base64url for bytes 4, 1, 2
const bytes = (...b: number[]) => new Uint8Array(b).buffer

class FakePush implements PushEnv {
  isSupported = true
  install = false
  granted: NotificationPermission = 'default'
  answer: NotificationPermission = 'granted'
  sub: PushSubscription | null = null
  refuse = false
  badge: number | null = null
  log: string[] = []
  n = 0
  supported = () => this.isSupported
  needsInstall = () => this.install
  permission = () => this.granted
  ask = async () => { this.log.push('ask'); return (this.granted = this.answer) }
  subscription = async () => this.sub
  setBadge = (n: number) => { this.badge = n }
  timeZone = () => 'Asia/Ho_Chi_Minh'
  subscribe = async (key: string) => {
    this.log.push('subscribe ' + key)
    if (this.refuse) throw new Error('NotAllowedError')
    return (this.sub = this.make(`https://push/${++this.n}`))
  }
  make(endpoint: string, key = bytes(4, 1, 2)): PushSubscription {
    return {
      endpoint, options: { applicationServerKey: key, userVisibleOnly: true },
      toJSON: () => ({ endpoint, keys: { p256dh: 'k', auth: 'a' } }),
      unsubscribe: async () => { this.log.push('unsubscribe ' + endpoint); this.sub = null; return true },
    } as unknown as PushSubscription
  }
}

type Reply = [number, unknown] | 'offline'
let calls: { method: string; path: string; body: Record<string, unknown> | null }[]
let replies: Record<string, Reply>
let push: FakePush
let disposers: (() => void)[]
let now: Date

beforeEach(() => {
  vi.useFakeTimers()
  now = new Date(2026, 11, 22, 19, 0)
  vi.setSystemTime(now)
  calls = []; disposers = []; push = new FakePush()
  replies = {
    'GET /auth/me': [200, { email: 'a@x.com' }],
    'GET /reminders': [200, { available: true, publicKey: KEY, time: '20:00' }],
    'POST /reminders': [200, { time: '21:30' }],
    'POST /reminders/device': [200, { time: '20:00', sent: true }],
    'POST /reminders/device/remove': [204, null],
  }
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const path = url.replace(/^https?:\/\/[^/]+/, ''), method = init.method ?? 'GET'
    if (path !== '/auth/me') calls.push({ method, path, body: init.body ? JSON.parse(init.body as string) : null })
    const r = replies[`${method} ${path}`]
    if (r === 'offline') throw new TypeError('Failed to fetch')
    return new Response(r[1] == null ? null : JSON.stringify(r[1]), { status: r[0] })
  })
})
afterEach(() => { for (const d of disposers) d(); auth.expire(); vi.useRealTimers(); vi.unstubAllGlobals(); localStorage.clear() })

const settle = async () => { for (let i = 0; i < 5; i++) { flushSync(); await vi.advanceTimersByTimeAsync(0) } }
const guestDoc = () => ['Read', 'Walk'].reduce((d, name) => addSubject(d, { name, type: 'check' }, now), newDoc(now))
const boundDoc = (id = 'A') => mergeGuest(emptyBound(newDoc(now), id, `${id}@x.com`, now), guestDoc(), now)

async function open(o: { account?: string | null; saved?: string | null } = {}) {
  const { account = 'A', saved = null } = o
  localStorage.setItem(STORAGE_KEY, JSON.stringify(account ? boundDoc(account) : guestDoc()))
  if (saved) localStorage.setItem(REMINDERS_KEY, JSON.stringify({ accountId: saved, time: '20:00' }))
  if (!account) replies['GET /auth/me'] = [401, { error: 'Unauthorized.' }]
  const store = createStore(localStorage, () => new Date())
  const reminders = createReminders({ store, auth, storage: localStorage, env: push })
  disposers.push(() => { reminders.dispose(); store.dispose() })
  reminders.start()
  await auth.refresh()
  await settle()
  return { store, reminders }
}
const already = (key?: ArrayBuffer) => { push.granted = 'granted'; push.sub = push.make('https://push/old', key) }
const posts = (path: string) => calls.filter((c) => c.method === 'POST' && c.path === path)

describe('what Settings shows', () => {
  it.each([
    ['guest', () => {}, null],
    ['install', () => { push.isSupported = false; push.install = true }, null],
    ['install', () => { push.isSupported = false; push.install = true }, 'A'],
    ['unsupported', () => { push.isSupported = false }, 'A'],
    ['blocked', () => { push.granted = 'denied' }, 'A'],
    ['unavailable', () => { replies['GET /reminders'] = [200, { available: false, publicKey: null, time: null }] }, 'A'],
    ['unavailable', () => { replies['GET /reminders'] = 'offline' }, 'A'],
    ['off', () => {}, 'A'],
  ] as const)('%s', async (state, arrange, account) => {
    arrange()
    const { reminders } = await open({ account })
    expect(reminders.state).toBe(state)
    expect(push.log).toEqual([]) // opening the app never asks or subscribes
  })
  it('waits while a signed-in account has not loaded its habits yet', async () => {
    const answer = replies['GET /auth/me']
    const { reminders } = await open({ account: null })
    replies['GET /auth/me'] = answer
    await auth.refresh()
    await settle()
    expect(reminders.state).toBe('unavailable')
  })
  it('stays on while offline', async () => {
    already()
    replies['GET /reminders'] = 'offline'
    const { reminders } = await open({ saved: 'A' })
    expect(reminders).toMatchObject({ state: 'on', time: '20:00' })
  })
  it('stays on when only the session expired, because the habits are still here', async () => {
    already()
    replies['GET /auth/me'] = [401, {}]
    const { reminders } = await open({ saved: 'A' })
    expect(reminders.state).toBe('on')
  })
  it('says blocked when permission was taken away later', async () => {
    already()
    push.granted = 'denied'
    const { reminders } = await open({ saved: 'A' })
    expect(reminders.state).toBe('blocked')
  })
})

describe('turning on', () => {
  it('asks first, then registers this device and asks for the confirmation', async () => {
    const { reminders } = await open()
    const done = reminders.turnOn()
    expect(push.log).toEqual(['ask']) // in the same tick as the tap, or iPhones refuse
    expect(reminders.busy).toBe('on')
    await done
    expect(push.log).toEqual(['ask', 'subscribe ' + KEY])
    expect(posts('/reminders/device').map((c) => c.body)).toEqual([
      { endpoint: 'https://push/1', p256dh: 'k', auth: 'a', timeZoneId: 'Asia/Ho_Chi_Minh', confirm: true }])
    expect(reminders).toMatchObject({ state: 'on', time: '20:00', busy: null, message: 'You should see a notification now.' })
  })
  it('says so when the confirmation could not be sent', async () => {
    replies['POST /reminders/device'] = [200, { time: '20:00', sent: false }]
    const { reminders } = await open()
    await reminders.turnOn()
    expect(reminders).toMatchObject({ state: 'on', message: 'Reminders are on, but the test notification could not be sent.' })
  })
  it('stays off when the question is dismissed or refused', async () => {
    const { reminders } = await open()
    push.answer = 'default'
    await reminders.turnOn()
    expect(reminders).toMatchObject({ state: 'off', error: 'Allow notifications to turn reminders on.' })
    push.answer = 'denied'
    await reminders.turnOn()
    expect(reminders).toMatchObject({ state: 'blocked', error: '' })
    expect(push.sub).toBeNull()
  })
  it('leaves nothing behind when the server or the browser refuses', async () => {
    const { reminders } = await open()
    replies['POST /reminders/device'] = [400, { error: "Your time zone isn't supported." }]
    await reminders.turnOn()
    expect(reminders).toMatchObject({ state: 'off', error: "Your time zone isn't supported." })
    expect(push.sub).toBeNull()
    replies['POST /reminders/device'] = 'offline'
    await reminders.turnOn()
    expect(reminders).toMatchObject({ state: 'off', error: 'Could not reach the server.' })
    push.refuse = true
    await reminders.turnOn()
    expect(reminders).toMatchObject({ state: 'off', error: 'This browser would not turn on notifications. Try again.' })
    expect(localStorage.getItem(REMINDERS_KEY)).toBeNull()
  })
})

describe('opening the app', () => {
  it('registers again quietly, with the current time zone', async () => {
    already()
    const { reminders } = await open({ saved: 'A' })
    expect(posts('/reminders/device').map((c) => c.body)).toEqual([
      { endpoint: 'https://push/old', p256dh: 'k', auth: 'a', timeZoneId: 'Asia/Ho_Chi_Minh', confirm: false }])
    expect(reminders).toMatchObject({ state: 'on', message: '' })
  })
  it('subscribes again without asking when the browser dropped it', async () => {
    push.granted = 'granted'
    const { reminders } = await open({ saved: 'A' })
    expect(push.log).toEqual(['subscribe ' + KEY])
    expect(reminders.state).toBe('on')
  })
  it('subscribes again when the server has a new key', async () => {
    already(bytes(4, 9, 9))
    await open({ saved: 'A' })
    expect(push.log).toEqual(['unsubscribe https://push/old', 'subscribe ' + KEY])
  })
  it('says reminders stopped when the browser refuses, and turning on again works', async () => {
    push.granted = 'granted'
    push.refuse = true
    const { reminders } = await open({ saved: 'A' })
    expect(reminders.state).toBe('stopped')
    push.refuse = false
    await reminders.turnOn()
    expect(reminders.state).toBe('on')
  })
  it('turns off when another account is signed in', async () => {
    already()
    const { reminders } = await open({ account: 'B', saved: 'A' })
    expect(push.log).toEqual(['unsubscribe https://push/old'])
    expect(posts('/reminders/device')).toEqual([])
    expect(localStorage.getItem(REMINDERS_KEY)).toBeNull()
    expect(reminders.state).toBe('off')
  })
  it('keeps a subscription while the saved habits cannot be read', async () => {
    already()
    localStorage.setItem(REMINDERS_KEY, JSON.stringify({ accountId: 'A', time: '20:00' }))
    localStorage.setItem(STORAGE_KEY, 'broken')
    const store = createStore(localStorage, () => new Date())
    const reminders = createReminders({ store, auth, storage: localStorage, env: push })
    disposers.push(() => { reminders.dispose(); store.dispose() })
    reminders.start()
    await auth.refresh()
    await settle()
    expect(push.log).toEqual([])
  })
})

describe('turning off', () => {
  it('unsubscribes and tells the server', async () => {
    already()
    const { reminders } = await open({ saved: 'A' })
    await reminders.turnOff()
    expect(push.log).toEqual(['unsubscribe https://push/old'])
    expect(posts('/reminders/device/remove').map((c) => c.body)).toEqual([{ endpoint: 'https://push/old' }])
    expect(reminders.state).toBe('off')
    expect(push.badge).toBe(0)
  })
  it('works offline', async () => {
    already()
    const { reminders } = await open({ saved: 'A' })
    replies['POST /reminders/device/remove'] = 'offline'
    await reminders.turnOff()
    expect(reminders).toMatchObject({ state: 'off', error: '' })
    expect(push.sub).toBeNull()
  })
  it('follows signing out and removing the habits from this device', async () => {
    already()
    const { store, reminders } = await open({ saved: 'A' })
    store.replace((d) => ({ ...newDoc(now), onboardingSeen: d.onboardingSeen }))
    await settle()
    expect(push.log).toEqual(['unsubscribe https://push/old'])
    expect(localStorage.getItem(REMINDERS_KEY)).toBeNull()
    expect(reminders.state).not.toBe('on')
  })
})

describe('the time', () => {
  it('is saved on the server and kept for offline', async () => {
    already()
    const { reminders } = await open({ saved: 'A' })
    await reminders.setTime('21:30')
    expect(posts('/reminders').map((c) => c.body)).toEqual([{ time: '21:30' }])
    expect(reminders.time).toBe('21:30')
    expect(JSON.parse(localStorage.getItem(REMINDERS_KEY)!)).toEqual({ accountId: 'A', time: '21:30' })
  })
  it('stays as it was when the server cannot be reached, or the field is cleared', async () => {
    already()
    const { reminders } = await open({ saved: 'A' })
    await reminders.setTime('')
    expect(posts('/reminders')).toEqual([])
    replies['POST /reminders'] = 'offline'
    await reminders.setTime('21:30')
    expect(reminders).toMatchObject({ time: '20:00', error: 'Could not reach the server.' })
  })
  it('follows a change made on another device', async () => {
    already()
    replies['POST /reminders/device'] = [200, { time: '07:00', sent: false }]
    const { reminders } = await open({ saved: 'A' })
    expect(reminders.time).toBe('07:00')
  })
})

describe('the number on the icon', () => {
  it('appears at the reminder time, follows ticks, and goes at zero', async () => {
    already()
    const { store } = await open({ saved: 'A' })
    expect(push.badge).toBe(0) // 19:00
    await vi.advanceTimersByTimeAsync(60 * 60_000 + 100)
    await settle()
    expect(push.badge).toBe(2)
    for (const [i, s] of store.doc.subjects.entries()) {
      store.dispatch((d, n) => toggleToday(d, s.id, n))
      flushSync()
      expect(push.badge).toBe(1 - i)
    }
  })
  it('goes when a new day starts', async () => {
    already()
    vi.setSystemTime(new Date(2026, 11, 22, 23, 0))
    await open({ saved: 'A' })
    expect(push.badge).toBe(2)
    await vi.advanceTimersByTimeAsync(61 * 60_000)
    await settle()
    expect(push.badge).toBe(0)
  })
  it('is never touched when reminders are off', async () => {
    vi.setSystemTime(new Date(2026, 11, 22, 21, 0))
    await open()
    expect(push.badge).toBeNull()
  })
})

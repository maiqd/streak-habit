import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { auth } from './auth.svelte'
import { addSubject, deleteSubject, newDoc, setAmount, toggleToday } from './domain/actions'
import { STORAGE_KEY } from './domain/persistence'
import { emptyBound, type PushBody } from './domain/sync'
import type { Entry, StreakDoc, Subject } from './domain/types'
import { createStore } from './store.svelte'
import { createSync } from './sync.svelte'

const mem = (): Storage & { fail: (k: string) => boolean } => {
  const m = new Map<string, string>()
  const s = {
    fail: (_: string) => false,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { if (s.fail(k)) throw new Error('quota'); m.set(k, v) },
    removeItem: (k: string) => void m.delete(k), clear: () => m.clear(), key: () => null, get length() { return m.size },
  }
  return s
}

// Same rules as the API: atomic version check, newer rows win, deletes are final.
class FakeServer {
  accounts = new Map<string, { email: string; version: number; subjects: Map<string, Subject>; entries: Map<string, Entry> }>()
  current: string | null = null // whose cookie the browser holds
  calls: { method: string; url: string; body?: PushBody; keepalive?: boolean }[] = []
  override: ((method: string, path: string) => Response | 'offline' | 'lose-reply' | undefined) | null = null
  gate: Promise<void> | null = null

  add(id: string, email = `${id}@x.com`, subjects: Subject[] = []) {
    this.accounts.set(id, { email, version: subjects.length ? 1 : 0, subjects: new Map(subjects.map((s) => [s.id, s])), entries: new Map() })
  }
  get pushes() { return this.calls.filter((c) => c.method === 'POST' && c.url.startsWith('/sync')) }
  get pulls() { return this.calls.filter((c) => c.method === 'GET' && c.url.startsWith('/sync')) }

  fetch = async (input: string, init: RequestInit = {}): Promise<Response> => {
    const url = input.replace(/^https?:\/\/[^/]+/, ''), method = init.method ?? 'GET'
    const json = (status: number, b: unknown) => new Response(JSON.stringify(b), { status })
    const o = this.override?.(method, url)
    this.calls.push({ method, url, body: init.body && url === '/sync' ? JSON.parse(init.body as string) : undefined, keepalive: init.keepalive })
    if (this.gate) await this.gate
    if (o === 'offline') throw new TypeError('Failed to fetch')
    if (o instanceof Response) return o
    if (url === '/auth/logout') { this.current = null; return new Response(null, { status: 204 }) }
    const id = this.current, a = id ? this.accounts.get(id) : undefined
    if (!id || !a) return json(401, { error: 'Unauthorized.' })
    if (url === '/auth/me') return json(200, { email: a.email })
    if (method === 'GET') {
      const q = new URLSearchParams(url.split('?')[1])
      if (q.get('accountId') === id && q.get('since') === String(a.version)) return new Response(null, { status: 204 })
      return json(200, { accountId: id, syncVersion: a.version, subjects: [...a.subjects.values()], entries: [...a.entries.values()] })
    }
    const body = JSON.parse(init.body as string) as PushBody
    if (body.accountId !== id) return json(403, { error: 'This device is linked to a different account.' })
    if (body.baseVersion !== a.version) return json(409, { error: 'Your data changed on another device.' })
    a.version++
    for (const s of body.subjects) { const c = a.subjects.get(s.id); if (!c || (!c.deletedAt && s.updatedAt > c.updatedAt)) a.subjects.set(s.id, s) }
    for (const e of body.entries) { const c = a.entries.get(e.id); if (!c || e.updatedAt > c.updatedAt) a.entries.set(e.id, e) }
    if (o === 'lose-reply') throw new TypeError('Failed to fetch')
    return json(200, { syncVersion: a.version, subjects: [], entries: [] })
  }
}

const NOW = new Date('2026-12-22T10:00:00Z')
const sub = (id: string, o: Partial<Subject> = {}): Subject => ({ id, name: id, type: 'check', unit: null, goalHistory: [], sortOrder: 0, createdAt: NOW.toISOString(), updatedAt: NOW.toISOString(), deletedAt: null, ...o })
const names = (d: StreakDoc) => d.subjects.filter((s) => !s.deletedAt).map((s) => s.name).sort()
let server: FakeServer
let cleanup: (() => void)[] = []

const device = (storage = mem()) => {
  const store = createStore(storage, () => new Date())
  const sync = createSync({ store, auth, storage })
  sync.start()
  cleanup.push(() => { sync.dispose(); store.dispose() })
  return { storage, store, sync, add: (name: string) => store.dispatch((d, n) => addSubject(d, { name, type: 'check' }, n)) }
}
type Device = ReturnType<typeof device>
const flushAsync = () => vi.advanceTimersByTimeAsync(0)
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const signIn = async (id: string | null) => { server.current = id; await auth.refresh(); await flushAsync() }
const dirty = (d: Device) => d.sync.pendingCount
const visibility = (v: 'hidden' | 'visible') => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(v)
  document.dispatchEvent(new Event('visibilitychange'))
}
const signedIn = async () => { server.add('A'); const d = device(); await signIn('A'); server.calls = []; return d }

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  auth.expire()
  server = new FakeServer()
  vi.stubGlobal('fetch', server.fetch)
})
afterEach(() => { cleanup.forEach((f) => f()); cleanup = []; vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers() })

describe('timing', () => {
  it('three quick changes make one push with only the changed rows', async () => {
    const d = await signedIn()
    d.add('a'); await wait(1000); d.add('b'); await wait(1000); d.add('c')
    await wait(2499)
    expect(server.pushes).toHaveLength(0)
    await wait(1)
    expect(server.pushes).toHaveLength(1)
    expect(server.pushes[0].body!.subjects).toHaveLength(3)
    d.store.dispatch((x, n) => toggleToday(x, x.subjects[0].id, n))
    await wait(2500)
    expect(server.pushes[1].body).toMatchObject({ baseVersion: 1, subjects: [], entries: [{ value: 1 }] })
    expect([d.sync.status, dirty(d)]).toEqual(['idle', 0])
  })
  it('a guest who never signed in sends nothing', async () => {
    const d = device()
    await signIn(null)
    server.calls = []
    d.add('a'); await wait(60_000); visibility('hidden'); visibility('visible'); await flushAsync()
    expect(server.calls).toEqual([])
    expect(d.sync.status).toBe('off')
  })
  it('hiding or closing the app pushes at once, and only when needed', async () => {
    const d = await signedIn()
    d.add('a'); visibility('hidden'); await flushAsync()
    expect(server.pushes).toMatchObject([{ keepalive: true }])
    d.add('b'); window.dispatchEvent(new Event('pagehide')); await flushAsync()
    expect(server.pushes).toHaveLength(2)
    window.dispatchEvent(new Event('pagehide')); await wait(5000)
    expect(server.pushes).toHaveLength(2)
  })
  it('a large push does not use keepalive', async () => {
    const d = await signedIn()
    for (let i = 0; i < 300; i++) d.add('x'.repeat(50) + i)
    await wait(2500)
    expect(server.pushes).toMatchObject([{ keepalive: false }])
  })
  it('coming back or going online pulls', async () => {
    const d = await signedIn()
    server.accounts.get('A')!.subjects.set('z', sub('z')); server.accounts.get('A')!.version = 5
    visibility('visible'); await flushAsync()
    expect(names(d.store.doc)).toEqual(['z'])
    window.dispatchEvent(new Event('online')); await flushAsync()
    expect(server.pulls).toHaveLength(2)
  })
  it('bringing a window that never left the screen to the front pulls', async () => {
    const d = await signedIn()
    await wait(5000)
    server.calls = []
    server.accounts.get('A')!.subjects.set('z', sub('z')); server.accounts.get('A')!.version = 5
    window.dispatchEvent(new Event('focus')); await flushAsync()
    expect(names(d.store.doc)).toEqual(['z'])
  })
  it('becoming visible and focused together pulls once', async () => {
    await signedIn()
    await wait(5000)
    server.calls = []
    visibility('visible'); window.dispatchEvent(new Event('focus')); await flushAsync()
    expect(server.pulls).toHaveLength(1)
  })
  it('an open window picks up changes from elsewhere within a minute', async () => {
    const d = await signedIn()
    server.accounts.get('A')!.subjects.set('z', sub('z')); server.accounts.get('A')!.version = 5
    await wait(60_000)
    expect(names(d.store.doc)).toEqual(['z'])
  })
  it('checking while up to date does not show as syncing', async () => {
    const d = await signedIn()
    let open!: () => void
    server.gate = new Promise((r) => { open = r })
    await wait(60_000)
    expect(server.pulls).toHaveLength(1)
    expect(d.sync.status).toBe('idle')
    server.gate = null; open(); await flushAsync()
  })
  it('a hidden window does not check every minute', async () => {
    await signedIn()
    visibility('hidden'); await wait(300_000)
    expect(server.pulls).toHaveLength(0)
  })
  it('an edit during a push goes out afterwards, never at the same time', async () => {
    const d = await signedIn()
    let open!: () => void
    server.gate = new Promise((r) => { open = r })
    d.add('a'); await wait(2500)
    d.add('b'); await wait(2500)
    expect(server.pushes).toHaveLength(1)
    expect(dirty(d)).toBe(2)
    server.gate = null; open(); await flushAsync()
    expect(server.pushes.map((p) => p.body!.subjects.map((s) => s.name))).toEqual([['a'], ['b']])
    expect(dirty(d)).toBe(0)
  })
})

describe('conflicts and failures', () => {
  it('409 pulls, merges and pushes again', async () => {
    const d = await signedIn()
    server.accounts.get('A')!.subjects.set('z', sub('z')); server.accounts.get('A')!.version = 5
    d.add('a'); await wait(2500)
    expect(server.pushes.map((p) => p.body!.baseVersion)).toEqual([0, 5])
    expect(names(d.store.doc)).toEqual(['a', 'z'])
    expect(server.accounts.get('A')!.subjects.size).toBe(2)
  })
  it('endless 409s stop after 3 pushes and retry in 5 s', async () => {
    const d = await signedIn()
    server.override = (m) => (m === 'POST' ? new Response('{}', { status: 409 }) : undefined)
    d.add('a'); await wait(2500)
    expect(server.pushes).toHaveLength(3)
    await wait(4999); expect(server.pushes).toHaveLength(3)
    server.override = null
    await wait(1); expect(dirty(d)).toBe(0)
  })
  it('lost reply: the change is neither lost nor sent twice', async () => {
    const d = await signedIn()
    server.override = (m) => (m === 'POST' ? 'lose-reply' : undefined)
    d.add('a'); await wait(2500)
    server.override = null
    await wait(5000)
    expect([dirty(d), server.accounts.get('A')!.version, server.pushes.length]).toEqual([0, 1, 1])
    expect(names(d.store.doc)).toEqual(['a'])
  })
  it.each([['offline', () => 'offline' as const], ['404', () => new Response('', { status: 404 })], ['500', () => new Response('', { status: 500 })]])(
    '%s retries after 5 s, 30 s, 2 min, then every 5 min', async (_n, reply) => {
      const d = await signedIn()
      server.override = reply
      d.add('a'); await wait(2500)
      expect(d.sync.status).toBe('offline')
      let n = server.calls.length
      for (const s of [5, 30, 120, 300, 300]) {
        await wait(s * 1000 - 1); expect(server.calls).toHaveLength(n)
        await wait(1); expect(server.calls.length).toBeGreaterThan(n)
        n = server.calls.length
      }
      expect(names(d.store.doc)).toEqual(['a'])
    })
  it('400 shows the message and waits for the next change', async () => {
    const d = await signedIn()
    server.override = (m) => (m === 'POST' ? new Response(JSON.stringify({ error: 'Update the app to keep syncing.' }), { status: 400 }) : undefined)
    d.add('a'); await wait(2500)
    expect([d.sync.status, d.sync.error]).toEqual(['error', 'Update the app to keep syncing.'])
    await wait(600_000)
    expect(server.pushes).toHaveLength(1)
    server.override = null
    d.add('b'); await wait(2500)
    expect(dirty(d)).toBe(0)
  })
  it('an expired session keeps every habit and catches up after signing in', async () => {
    const d = await signedIn()
    server.current = null
    d.add('a'); await wait(2500)
    expect([d.sync.status, names(d.store.doc)]).toEqual(['sign-in', ['a']])
    await signIn('A')
    expect([d.sync.status, dirty(d)]).toEqual(['idle', 0])
  })
  it('offline start keeps the account and syncs when back online', async () => {
    const first = await signedIn()
    first.add('a'); await wait(2500)
    cleanup.forEach((f) => f()); cleanup = []
    server.override = () => 'offline'
    const d = device(first.storage)
    await signIn('A')
    expect([d.sync.status, d.store.doc.sync?.accountId, names(d.store.doc)]).toEqual(['offline', 'A', ['a']])
    d.add('b')
    server.override = null
    window.dispatchEvent(new Event('online')); await flushAsync()
    expect([d.sync.status, dirty(d)]).toEqual(['idle', 0])
  })
  it('never syncs while the saved data has a problem', async () => {
    server.add('A')
    const storage = mem()
    storage.setItem(STORAGE_KEY, '{oops')
    device(storage)
    await signIn('A')
    expect([server.pulls, server.pushes]).toEqual([[], []])
    expect(storage.getItem(STORAGE_KEY)).toBe('{oops')
  })
  it('a delete here wins over a rename elsewhere', async () => {
    const d = await signedIn()
    d.add('a'); await wait(2500)
    const id = d.store.doc.subjects[0].id, a = server.accounts.get('A')!
    d.store.dispatch((x, n) => deleteSubject(x, id, n))
    a.subjects.set(id, { ...a.subjects.get(id)!, name: 'renamed', updatedAt: new Date(Date.now() + 1000).toISOString() }); a.version++
    await wait(2500)
    expect(a.subjects.get(id)!.deletedAt).not.toBeNull()
  })
})

describe('accounts and local habits', () => {
  it('an empty device shows the account, without Welcome', async () => {
    server.add('A', undefined, [sub('x')])
    const d = device()
    await signIn('A')
    expect(names(d.store.doc)).toEqual(['x'])
    expect([d.store.doc.sync?.email, d.store.doc.onboardingSeen, d.sync.question]).toEqual(['A@x.com', true, null])
  })
  it('guest habits go to an empty account without a question', async () => {
    server.add('A')
    const d = device()
    d.add('mine')
    await signIn('A')
    expect([d.sync.question, dirty(d), server.accounts.get('A')!.subjects.size]).toEqual([null, 0, 1])
  })
  const asked = async () => {
    server.add('A', undefined, [sub('x'), sub('y')])
    const d = device()
    d.add('mine')
    await signIn('A')
    return d
  }
  it('habits on both sides ask, and nothing moves before the answer', async () => {
    const d = await asked()
    expect(d.sync.question).toEqual({ deviceHabits: 1, accountHabits: 2 })
    d.add('later'); await wait(10_000)
    expect(d.sync.question).toEqual({ deviceHabits: 2, accountHabits: 2 })
    expect([d.store.doc.sync, server.pushes.length]).toEqual([undefined, 0])
    await d.sync.answer('merge'); await flushAsync()
    expect(names(d.store.doc)).toEqual(['later', 'mine', 'x', 'y'])
    expect([d.sync.question, server.accounts.get('A')!.subjects.size]).toEqual([null, 4])
  })
  it('using the account only removes the guest habits', async () => {
    const d = await asked()
    await d.sync.answer('account')
    expect([names(d.store.doc), dirty(d), server.pushes.length]).toEqual([['x', 'y'], 0, 0])
  })
  it('cancelling signs out and keeps the guest habits', async () => {
    const d = await asked()
    await d.sync.answer('cancel')
    expect([names(d.store.doc), d.store.doc.sync, d.sync.question, server.current]).toEqual([['mine'], undefined, null, null])
  })
  it('cancelling while offline says so and keeps asking', async () => {
    const d = await asked()
    server.override = () => 'offline'
    await d.sync.answer('cancel')
    expect(d.sync.question).not.toBeNull()
    expect(d.sync.error).toMatch(/Could not sign out/)
  })
  it('the same habits on both sides merge without a question', async () => {
    const d = device()
    d.add('mine')
    server.add('A', undefined, [...d.store.doc.subjects, sub('x')])
    await signIn('A')
    expect([d.sync.question, names(d.store.doc)]).toEqual([null, ['mine', 'x']])
  })
  it('a different account replaces a fully uploaded one', async () => {
    const d = await signedIn()
    d.add('a'); await wait(2500)
    server.add('B', undefined, [sub('b')])
    await signIn('B')
    expect(names(d.store.doc)).toEqual(['b'])
    expect(d.storage.getItem('streak.doc.parked.A')).toBeNull()
  })
  it('unsent changes are set aside, never reach the other account, and return with their owner', async () => {
    const d = await signedIn()
    server.current = null
    d.add('secret'); await wait(2500)
    server.add('B')
    await signIn('B')
    expect([names(d.store.doc), server.accounts.get('B')!.subjects.size]).toEqual([[], 0])
    d.add('b'); await wait(2500)
    await signIn('A')
    expect([names(d.store.doc), names({ ...newDoc(NOW), subjects: [...server.accounts.get('A')!.subjects.values()] })]).toEqual([['secret'], ['secret']])
    expect(d.storage.getItem('streak.doc.parked.A')).toBeNull()
    expect(server.accounts.get('B')!.subjects.size).toBe(1)
  })
  it('if changes cannot be set aside, the switch is cancelled', async () => {
    const d = await signedIn()
    server.current = null
    d.add('secret'); await wait(2500)
    d.storage.fail = (k) => k.includes('parked')
    server.add('B')
    await signIn('B')
    expect([names(d.store.doc), d.store.doc.sync?.accountId, server.current]).toEqual([['secret'], 'A', null])
    expect(d.sync.error).toMatch(/could not keep/)
  })
  it('a recreated account gets the habits back', async () => {
    const d = await signedIn()
    d.add('a'); await wait(2500)
    server.accounts.clear(); server.add('A2', 'a@X.com')
    await signIn('A2')
    expect([names(d.store.doc), d.store.doc.sync?.accountId, server.accounts.get('A2')!.subjects.size]).toEqual([['a'], 'A2', 1])
  })
  it('403 on a push follows the account the browser is really signed in to', async () => {
    const d = await signedIn()
    server.add('B', undefined, [sub('b')]); server.current = 'B' // another tab switched
    d.add('secret'); await wait(2500)
    expect([names(d.store.doc), d.store.doc.sync?.accountId]).toEqual([['b'], 'B'])
    expect(server.accounts.get('B')!.subjects.size).toBe(1)
    expect(d.storage.getItem('streak.doc.parked.A')).toContain('secret')
  })
  it('a push that finds a recreated account uploads the habits right away', async () => {
    const d = await signedIn()
    d.add('a'); await wait(2500)
    server.accounts.clear(); server.add('A2', 'A@x.com'); server.current = 'A2'
    d.add('b'); await wait(2500)
    expect([dirty(d), server.accounts.get('A2')!.subjects.size]).toEqual([0, 2])
  })
  it('a question answered in another tab does not come back after signing out there', async () => {
    const d = await asked()
    const fromOtherTab = (doc: StreakDoc) => {
      d.storage.setItem(STORAGE_KEY, JSON.stringify(doc))
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, newValue: JSON.stringify(doc) }))
    }
    fromOtherTab(emptyBound(d.store.doc, 'A', 'A@x.com', NOW))
    fromOtherTab(newDoc(NOW))
    expect(d.sync.question).toBeNull()
  })
  it('two devices converge', async () => {
    const one = await signedIn()
    one.store.dispatch((d, n) => addSubject(d, { name: 'km', type: 'quantity' }, n)); await wait(2500)
    const two = device(); await signIn('A')
    const id = one.store.doc.subjects[0].id
    one.store.dispatch((d, n) => setAmount(d, id, 1, n)); await wait(10)
    two.store.dispatch((d, n) => setAmount(d, id, 2, n)); await wait(2500)
    visibility('visible'); await flushAsync(); visibility('visible'); await flushAsync()
    expect(one.store.vm.habits[0].value).toBe(2)
    expect(two.store.vm.habits[0].value).toBe(2)
  })
})

describe('sign-out', () => {
  it('uploads first, then leaves an empty guest device', async () => {
    const d = await signedIn()
    d.add('a')
    expect(await d.sync.signOut()).toEqual({ ok: true })
    expect(server.calls.slice(-2).map((c) => c.url)).toEqual(['/sync', '/auth/logout'])
    expect([names(d.store.doc), d.store.doc.sync, d.sync.status]).toEqual([[], undefined, 'off'])
    expect(server.accounts.get('A')!.subjects.size).toBe(1)
    await wait(10_000)
    expect([names(d.store.doc), d.sync.status]).toEqual([[], 'off'])
  })
  it('changes nothing when the upload or the sign-out fails', async () => {
    const d = await signedIn()
    d.add('a')
    server.override = () => 'offline'
    expect(await d.sync.signOut()).toEqual({ ok: false, error: 'Could not upload your latest changes. Connect to the internet and try again.' })
    server.override = (_m, u) => (u === '/auth/logout' ? 'offline' : undefined)
    expect(await d.sync.signOut()).toEqual({ ok: false, error: 'Could not sign out. Connect to the internet and try again.' })
    expect([names(d.store.doc), auth.status]).toEqual([['a'], 'signed-in'])
  })
  it('never removes guest habits that did not reach the account', async () => {
    server.add('A')
    server.override = (_m, u) => (u.startsWith('/sync') ? new Response('', { status: 500 }) : undefined)
    const d = device()
    d.add('mine')
    await signIn('A')
    expect(await d.sync.signOut()).toEqual({ ok: true })
    expect([names(d.store.doc), auth.status]).toEqual([['mine'], 'signed-out'])
  })
  it('removing an expired account sets unsent changes aside first', async () => {
    const d = await signedIn()
    server.current = null
    d.add('a'); await wait(2500)
    d.storage.fail = (k) => k.includes('parked')
    expect(d.sync.removeFromDevice()).toBe(false)
    expect(names(d.store.doc)).toEqual(['a'])
    d.storage.fail = () => false
    expect(d.sync.removeFromDevice()).toBe(true)
    expect([names(d.store.doc), d.sync.status]).toEqual([[], 'off'])
    expect(d.storage.getItem('streak.doc.parked.A')).toContain('"name":"a"')
  })
})

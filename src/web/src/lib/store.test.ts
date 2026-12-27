import { afterEach, describe, expect, it, vi } from 'vitest'
import { addSubject, markSeen, newDoc, toggleToday } from './domain/actions'
import { BACKUP_KEY, STORAGE_KEY } from './domain/persistence'
import { createStore } from './store.svelte'
import { effectiveAppearance, setMix } from './theme/appearance'
import { toLocalDate } from './domain/dates'

const mem = (init: Record<string, string> = {}): Storage => {
  const m = new Map(Object.entries(init))
  return {
    getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k),
    clear: () => m.clear(), key: () => null, get length() { return m.size },
  }
}
let stores: ReturnType<typeof createStore>[] = []
const make = (s: Storage, clock: () => Date) => { const st = createStore(s, clock); stores.push(st); return st }
afterEach(() => { stores.forEach((s) => s.dispose()); stores = [] })

describe('store evening tick', () => {
  it('re-evaluates at 18:00 so the at-risk state appears without a reload', () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date(2026, 11, 9, 17, 30))
      const s = make(mem(), () => new Date())
      expect(s.vm.evening).toBe(false)
      vi.advanceTimersByTime(31 * 60 * 1000)
      expect(s.vm.evening).toBe(true)
    } finally { vi.useRealTimers() }
  })
})

describe('store appearance', () => {
  it('paints the daily mix at start and repaints when the day changes', () => {
    const storage = mem(); setMix(storage, { on: true, rotate: { theme: true, fx: true, layout: false } })
    const day = (n: number) => new Date(2026, 5, 1 + n, 10)
    const fxOf = (n: number) => JSON.stringify(effectiveAppearance(storage, toLocalDate(day(n))).fx)
    const n2 = Array.from({ length: 30 }, (_, i) => i).find((n) => fxOf(n) !== fxOf(0))!
    let now = day(0)
    const s = make(storage, () => now)
    expect(document.documentElement.dataset.flame).toBe(effectiveAppearance(storage, toLocalDate(day(0))).fx.flame)
    now = day(n2); s.tick()
    expect(document.documentElement.dataset.flame).toBe(effectiveAppearance(storage, toLocalDate(day(n2))).fx.flame)
    expect(document.documentElement.dataset.tap).toBe(effectiveAppearance(storage, toLocalDate(day(n2))).fx.tap)
  })
})

describe('store', () => {
  it('undo reverts the last undoable dispatch once', () => {
    const s = make(mem(), () => new Date(2026, 11, 9, 10))
    s.dispatch((d, n) => addSubject(d, { name: 'a', type: 'check' }, n))
    s.dispatch((d, n) => toggleToday(d, d.subjects[0].id, n))
    expect(s.vm.habits[0].state.todayDone).toBe(true)
    s.undo()
    expect(s.vm.habits[0].state.todayDone).toBe(false)
    const before = s.doc
    s.undo() // token already consumed
    expect(s.doc).toBe(before)
  })
  it('a non-entry update keeps the undo token', () => {
    const s = make(mem(), () => new Date(2026, 11, 9, 10))
    s.dispatch((d, n) => addSubject(d, { name: 'a', type: 'check' }, n))
    s.dispatch((d, n) => toggleToday(d, d.subjects[0].id, n))
    s.dispatch((d, n) => markSeen(d, 'fireExplainer', n))
    s.undo()
    expect(s.vm.habits[0].state.todayDone).toBe(false)
  })
  it('an entry change without a token clears the undo token', () => {
    const s = make(mem(), () => new Date(2026, 11, 9, 10))
    s.dispatch((d, n) => addSubject(d, { name: 'a', type: 'check' }, n))
    s.dispatch((d, n) => toggleToday(d, d.subjects[0].id, n))
    s.dispatch((d) => ({ ...d, entries: [...d.entries] }))
    const before = s.doc
    s.undo()
    expect(s.doc).toBe(before)
  })
  it('dispatch updates state and saves', () => {
    const storage = mem()
    let t = new Date(2026, 11, 9, 10)
    const s = make(storage, () => t)
    s.dispatch((d, n) => addSubject(d, { name: 'a', type: 'check' }, n))
    const token = s.dispatch((d, n) => toggleToday(d, d.subjects[0].id, n))
    expect(token).toBeDefined()
    expect(s.vm.habits[0].state.todayDone).toBe(true)
    expect(JSON.parse(storage.getItem(STORAGE_KEY)!).entries).toHaveLength(1)
  })
  it('null update is a no-op and saves nothing', () => {
    const storage = mem()
    const s = make(storage, () => new Date(2026, 11, 9, 10))
    expect(s.dispatch(() => null)).toBeUndefined()
    expect(storage.getItem(STORAGE_KEY)).toBeNull()
  })
  it('tick rolls over local midnight', () => {
    let t = new Date(2026, 11, 9, 23, 59)
    const s = make(mem(), () => t)
    s.dispatch((d, n) => addSubject(d, { name: 'a', type: 'check' }, n))
    s.dispatch((d, n) => toggleToday(d, d.subjects[0].id, n))
    expect(s.vm.headline).toBe('The sun is up.')
    t = new Date(2026, 11, 10, 0, 1)
    s.tick()
    expect(s.vm.today).toBe('2026-12-10')
    expect(s.vm.habits[0].state.todayDone).toBe(false)
    expect(s.vm.headline).toBe("Let's begin.")
  })
  it('corrupt storage: error, text kept, saves blocked until start fresh', () => {
    const storage = mem({ [STORAGE_KEY]: '{oops' })
    const s = make(storage, () => new Date(2026, 11, 9, 10))
    expect(s.loadError).toBe('corrupt')
    s.dispatch((d, n) => addSubject(d, { name: 'a', type: 'check' }, n))
    expect(storage.getItem(STORAGE_KEY)).toBe('{oops')
    expect(storage.getItem(BACKUP_KEY)).toBe('{oops')
    s.startFresh()
    expect(s.loadError).toBeUndefined()
    expect(JSON.parse(storage.getItem(STORAGE_KEY)!).subjects).toEqual([])
    expect(storage.getItem(BACKUP_KEY)).toBe('{oops')
  })
  it('newer-version cannot start fresh', () => {
    const raw = JSON.stringify({ ...newDoc(new Date()), schemaVersion: 2 })
    const storage = mem({ [STORAGE_KEY]: raw })
    const s = make(storage, () => new Date())
    expect(s.loadError).toBe('newer-version')
    s.startFresh()
    expect(s.loadError).toBe('newer-version')
    expect(storage.getItem(STORAGE_KEY)).toBe(raw)
  })
  it('firstLaunch: no subjects and onboarding unseen', () => {
    const s = make(mem(), () => new Date())
    expect(s.firstLaunch).toBe(true)
    s.dispatch((d, n) => markSeen(d, 'onboarding', n))
    expect(s.firstLaunch).toBe(false)
  })
  it('startFresh keeps corrupt state when the save fails', () => {
    const storage = mem({ [STORAGE_KEY]: '{oops' })
    const s = make(storage, () => new Date(2026, 11, 9, 10))
    storage.setItem = () => { throw new Error('quota') }
    s.startFresh()
    expect(s.loadError).toBe('corrupt')
    expect(storage.getItem(BACKUP_KEY)).toBe('{oops')
    expect(storage.getItem(STORAGE_KEY)).toBe('{oops')
  })
  it('startFresh does nothing when the corrupt data could not be backed up', () => {
    const storage = mem({ [STORAGE_KEY]: '{oops' })
    const setItem = storage.setItem
    storage.setItem = (k, v) => { if (k.startsWith(BACKUP_KEY)) throw new Error('quota'); setItem(k, v) }
    const s = make(storage, () => new Date(2026, 11, 9, 10))
    expect(s.loadError).toBe('corrupt')
    expect(s.backupFailed).toBe(true)
    s.startFresh()
    expect(s.loadError).toBe('corrupt')
    expect(storage.getItem(STORAGE_KEY)).toBe('{oops')
  })
  it('failed save sets unavailable and blocks further saves', () => {
    const storage = mem()
    const set = vi.fn(() => { throw new Error('quota') })
    storage.setItem = set
    const s = make(storage, () => new Date(2026, 11, 9, 10))
    set.mockClear() // theme apply may have written at creation
    s.dispatch((d, n) => addSubject(d, { name: 'a', type: 'check' }, n))
    expect(s.loadError).toBe('unavailable')
    expect(s.vm.habits).toHaveLength(1)
    const calls = set.mock.calls.length
    s.dispatch((d, n) => addSubject(d, { name: 'b', type: 'check' }, n))
    expect(set.mock.calls.length).toBe(calls)
  })
})

describe('store and accounts', () => {
  const now = new Date(2026, 11, 9, 10)
  const boundStore = (storage: Storage) => {
    const d = addSubject(newDoc(now), { name: 'a', type: 'check' }, now)
    storage.setItem(STORAGE_KEY, JSON.stringify({ ...d, sync: { accountId: 'A', email: 'a@x', baseVersion: 1, dirtySubjects: [], dirtyEntries: [] } }))
    return make(storage, () => now)
  }
  const other = (key: string, value: string) => window.dispatchEvent(new StorageEvent('storage', { key, newValue: value }))

  it('dispatch saves the row and its unsent mark in one write', () => {
    const storage = mem(), s = boundStore(storage)
    const set = vi.spyOn(storage, 'setItem')
    s.dispatch((d, n) => toggleToday(d, d.subjects[0].id, n))
    expect(set).toHaveBeenCalledTimes(1)
    const saved = JSON.parse(storage.getItem(STORAGE_KEY)!)
    expect(saved.sync.dirtyEntries).toEqual([saved.entries[0].id])
  })
  it('replace saves without marking, notifying or dropping undo', () => {
    const s = boundStore(mem()), cb = vi.fn()
    s.dispatch((d, n) => toggleToday(d, d.subjects[0].id, n))
    s.onLocalChange(cb)
    expect(s.replace((d) => ({ ...d, entries: [...d.entries], sync: { ...d.sync!, dirtyEntries: [] } }))).toBe(true)
    expect(s.doc.sync!.dirtyEntries).toEqual([])
    expect(cb).not.toHaveBeenCalled()
    s.undo()
    expect(s.vm.habits[0].state.todayDone).toBe(false)
    expect(cb).toHaveBeenCalledTimes(1)
  })
  it('replace can forget undo', () => {
    const s = boundStore(mem())
    s.dispatch((d, n) => toggleToday(d, d.subjects[0].id, n))
    s.replace((d) => d, { forgetUndo: true })
    s.undo()
    expect(s.vm.habits[0].state.todayDone).toBe(true)
  })
  it('replace changes nothing when the save fails or the data has a problem', () => {
    const storage = mem(), s = boundStore(storage), before = s.doc
    storage.setItem = () => { throw new Error('quota') }
    expect(s.replace((d) => ({ ...d, subjects: [] }))).toBe(false)
    expect(s.doc).toBe(before)
    const corrupt = mem({ [STORAGE_KEY]: '{oops' })
    expect(make(corrupt, () => now).replace((d) => d)).toBe(false)
    expect(corrupt.getItem(STORAGE_KEY)).toBe('{oops')
  })
  it('takes over what another tab saved, until disposed', () => {
    const storage = mem(), s = boundStore(storage)
    const theirs = JSON.stringify(addSubject(s.doc, { name: 'b', type: 'check' }, now))
    storage.setItem(STORAGE_KEY, theirs)
    other('something.else', theirs)
    expect(s.doc.subjects).toHaveLength(1)
    other(STORAGE_KEY, theirs)
    expect(s.doc.subjects).toHaveLength(2)
    s.dispose()
    storage.setItem(STORAGE_KEY, JSON.stringify(newDoc(now)))
    other(STORAGE_KEY, 'x')
    expect(s.doc.subjects).toHaveLength(2)
  })
})

describe('midnight rollover (fake timers)', () => {
  const setup = () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 9, 23, 50))
    return make(mem(), () => new Date())
  }
  afterEach(() => vi.useRealTimers())
  it('timer fires at midnight and re-arms', () => {
    const s = setup()
    vi.advanceTimersByTime(5 * 60_000)
    expect(s.vm.today).toBe('2026-12-09')
    vi.advanceTimersByTime(6 * 60_000)
    expect(s.vm.today).toBe('2026-12-10')
    vi.advanceTimersByTime(24 * 3600_000)
    expect(s.vm.today).toBe('2026-12-11')
  })
  it('visibilitychange ticks without the timer', () => {
    const s = setup()
    vi.setSystemTime(new Date(2026, 11, 10, 8))
    document.dispatchEvent(new Event('visibilitychange'))
    expect(s.vm.today).toBe('2026-12-10')
  })
  it('bringing the window to the front ticks without the timer', () => {
    const s = setup()
    vi.setSystemTime(new Date(2026, 11, 10, 8))
    window.dispatchEvent(new Event('focus'))
    expect(s.vm.today).toBe('2026-12-10')
  })
  it('dispose stops the timer', () => {
    const s = setup()
    s.dispose()
    vi.advanceTimersByTime(2 * 3600_000)
    expect(s.vm.today).toBe('2026-12-09')
  })
})

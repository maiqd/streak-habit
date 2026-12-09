import { afterEach, describe, expect, it } from 'vitest'
import { addSubject, markSeen, newDoc, toggleToday } from './domain/actions'
import { BACKUP_KEY, STORAGE_KEY } from './domain/persistence'
import { createStore } from './store.svelte'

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

describe('store', () => {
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
})

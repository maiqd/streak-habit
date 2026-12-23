import { describe, expect, it } from 'vitest'
import { addSubject, newDoc } from './actions'
import { BACKUP_KEY, STORAGE_KEY, dropParked, loadDoc, loadParked, parkDoc, saveDoc } from './persistence'

const now = new Date(2026, 11, 9, 10)

function mem(init: Record<string, string> = {}, opts: { getThrows?: boolean; setThrows?: (k: string) => boolean } = {}) {
  const m = new Map(Object.entries(init))
  const s = {
    getItem: (k: string) => {
      if (opts.getThrows) throw new Error('denied')
      return m.get(k) ?? null
    },
    setItem: (k: string, v: string) => {
      if (opts.setThrows?.(k)) throw new Error('quota')
      m.set(k, v)
    },
    removeItem: (k: string) => void m.delete(k),
  } as unknown as Storage
  return { s, m }
}

describe('persistence', () => {
  it('empty storage returns newDoc', () => {
    expect(loadDoc(mem().s, now)).toEqual({ doc: newDoc(now) })
  })
  it('round-trips a saved doc', () => {
    const { s } = mem()
    const doc = addSubject(newDoc(now), { name: 'a', type: 'check' }, now)
    expect(saveDoc(s, doc)).toBe(true)
    expect(loadDoc(s, now)).toEqual({ doc })
  })
  it('invalid JSON: corrupt, fresh doc, raw copied to BACKUP_KEY, original kept', () => {
    const { s, m } = mem({ [STORAGE_KEY]: '{oops' })
    expect(loadDoc(s, now)).toEqual({ doc: newDoc(now), error: 'corrupt' })
    expect(m.get(BACKUP_KEY)).toBe('{oops')
    expect(m.get(STORAGE_KEY)).toBe('{oops')
  })
  it('wrong shape is corrupt', () => {
    const { s, m } = mem({ [STORAGE_KEY]: '{"schemaVersion":1,"subjects":{}}' })
    expect(loadDoc(s, now).error).toBe('corrupt')
    expect(m.get(BACKUP_KEY)).toBe('{"schemaVersion":1,"subjects":{}}')
  })
  it('schemaVersion 0 or non-integer is corrupt', () => {
    for (const v of [0, 1.5]) {
      const { s } = mem({ [STORAGE_KEY]: JSON.stringify({ schemaVersion: v, subjects: [], entries: [] }) })
      expect(loadDoc(s, now).error).toBe('corrupt')
    }
  })
  it('second corrupt load keeps BACKUP_KEY and writes a timestamped key', () => {
    const { s, m } = mem({ [STORAGE_KEY]: 'bad1' })
    loadDoc(s, now)
    m.set(STORAGE_KEY, 'bad2')
    loadDoc(s, now)
    expect(m.get(BACKUP_KEY)).toBe('bad1')
    expect(m.get('streak.doc.corrupt.' + now.toISOString())).toBe('bad2')
  })
  it('backup write that throws still returns corrupt and reports the backup failed', () => {
    const { s, m } = mem({ [STORAGE_KEY]: 'bad' }, { setThrows: () => true })
    expect(loadDoc(s, now)).toEqual({ doc: newDoc(now), error: 'corrupt', backupFailed: true })
    expect(m.get(STORAGE_KEY)).toBe('bad')
  })
  it.each(['{"schemaVersion":1,"subjects":[null],"entries":[]}', '{"schemaVersion":1,"subjects":[],"entries":[1]}'])(
    'non-object row is corrupt, backed up, original intact: %s',
    (raw) => {
      const { s, m } = mem({ [STORAGE_KEY]: raw })
      expect(loadDoc(s, now)).toEqual({ doc: newDoc(now), error: 'corrupt' })
      expect(m.get(BACKUP_KEY)).toBe(raw)
      expect(m.get(STORAGE_KEY)).toBe(raw)
    },
  )
  it.each(['null', '[]'])('stored %s is corrupt', (raw) => {
    const { s, m } = mem({ [STORAGE_KEY]: raw })
    expect(loadDoc(s, now).error).toBe('corrupt')
    expect(m.get(BACKUP_KEY)).toBe(raw)
  })
  it('schemaVersion 2: newer-version, stored text untouched', () => {
    const raw = JSON.stringify({ schemaVersion: 2, subjects: [], entries: [] })
    const { s, m } = mem({ [STORAGE_KEY]: raw })
    expect(loadDoc(s, now)).toEqual({ doc: newDoc(now), error: 'newer-version' })
    expect(m.get(STORAGE_KEY)).toBe(raw)
    expect(m.has(BACKUP_KEY)).toBe(false)
  })
  it('getItem throws: unavailable, nothing written', () => {
    const { s, m } = mem({}, { getThrows: true })
    expect(loadDoc(s, now)).toEqual({ doc: newDoc(now), error: 'unavailable' })
    expect(m.size).toBe(0)
  })
  it('saveDoc returns false when setItem throws', () => {
    expect(saveDoc(mem({}, { setThrows: () => true }).s, newDoc(now))).toBe(false)
  })
  it('load purges tombstones older than 90 days', () => {
    const base = addSubject(newDoc(now), { name: 'a', type: 'check' }, now)
    const old = new Date(2026, 5, 1).toISOString()
    const doc = { ...base, subjects: [{ ...base.subjects[0], deletedAt: old }] }
    const { s } = mem()
    saveDoc(s, doc)
    expect(loadDoc(s, now).doc.subjects).toEqual([])
  })
})

describe('parked docs', () => {
  const doc = { ...addSubject(newDoc(now), { name: 'a', type: 'check' }, now), sync: { accountId: 'A', email: 'a@x', baseVersion: 1, dirtySubjects: [], dirtyEntries: [] } }
  it('round-trips per account and can be dropped', () => {
    const { s } = mem()
    expect(parkDoc(s, doc)).toBe(true)
    expect(loadParked(s, 'A')).toEqual(doc)
    expect(loadParked(s, 'B')).toBeNull()
    dropParked(s, 'A')
    expect(loadParked(s, 'A')).toBeNull()
  })
  it('reports a failed save and refuses a guest doc', () => {
    expect(parkDoc(mem({}, { setThrows: () => true }).s, doc)).toBe(false)
    expect(parkDoc(mem().s, newDoc(now))).toBe(false)
  })
  it('leaves unreadable text in place', () => {
    const { s, m } = mem({ 'streak.doc.parked.A': '{oops' })
    expect(loadParked(s, 'A')).toBeNull()
    expect(m.get('streak.doc.parked.A')).toBe('{oops')
  })
})

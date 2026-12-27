import { describe, expect, it } from 'vitest'
import { addSubject, deleteSubject, markSeen, newDoc, toggleToday } from './actions'
import { acknowledge, emptyBound, emptyGuest, guestChoice, mergeGuest, pendingRows, reconcile, toGuest, toPushBody, trackChanges, type ServerState } from './sync'
import { mergeDocs } from './transfer'
import type { Entry, StreakDoc, Subject, SyncMeta } from './types'

const at = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 22, h, m)).toISOString()
const now = new Date(at(12))
const sub = (id: string, o: Partial<Subject> = {}): Subject => ({ id, name: id, type: 'check', unit: null, goalHistory: [], sortOrder: 0, createdAt: at(1), updatedAt: at(8), deletedAt: null, ...o })
const ent = (id: string, o: Partial<Entry> = {}): Entry => ({ id, subjectId: 's', date: '2026-12-22', value: 1, isFireFilled: false, createdAt: at(1), updatedAt: at(8), deletedAt: null, ...o })
const meta = (o: Partial<SyncMeta> = {}): SyncMeta => ({ accountId: 'A', email: 'a@x', baseVersion: 1, dirtySubjects: [], dirtyEntries: [], ...o })
const bound = (subjects: Subject[], entries: Entry[] = [], o: Partial<SyncMeta> = {}): StreakDoc => ({ ...newDoc(now), subjects, entries, sync: meta(o) })
const guest = (subjects: Subject[], entries: Entry[] = []): StreakDoc => ({ ...newDoc(now), subjects, entries })
const state = (subjects: Subject[], entries: Entry[] = [], syncVersion = 2): ServerState => ({ accountId: 'A', syncVersion, subjects, entries })
const liveIds = (d: StreakDoc) => d.entries.filter((e) => e.deletedAt == null).map((e) => e.id)

describe('trackChanges', () => {
  it('returns a guest doc unchanged', () => {
    const a = guest([]), b = addSubject(a, { name: 'x', type: 'check' }, now)
    expect(trackChanges(a, b)).toBe(b)
  })
  it('marks exactly the changed rows for a toggle, a delete and an import', () => {
    const d = bound([sub('s'), sub('q')], [ent('e', { date: '2026-12-20' }), ent('f', { subjectId: 'q', date: '2026-12-20' })])
    const toggled = trackChanges(d, toggleToday(d, 's', now).doc)
    expect(toggled.sync).toMatchObject({ dirtySubjects: [], dirtyEntries: [toggled.entries[2].id] })
    expect(trackChanges(d, deleteSubject(d, 's', now)).sync).toMatchObject({ dirtySubjects: ['s'], dirtyEntries: ['e'] })
    const imported = trackChanges(d, mergeDocs(d, guest([sub('s'), sub('new')], []), now))
    expect(imported.sync).toMatchObject({ dirtySubjects: ['new'], dirtyEntries: [] })
  })
  it('marks nothing for a flag change', () => {
    const d = bound([sub('s')])
    expect(trackChanges(d, markSeen(d, 'onboarding', now)).sync).toEqual(d.sync)
  })
  it('slow clock: an edit always moves the row forward', () => {
    const d = bound([sub('s')], [ent('e', { updatedAt: at(10) })])
    const slow = new Date(at(9, 55))
    const after = trackChanges(d, { ...d, entries: [{ ...d.entries[0], value: 2, updatedAt: slow.toISOString() }] })
    expect(after.entries[0]).toMatchObject({ value: 2, updatedAt: '2026-12-22T10:00:00.001Z' })
  })
})

describe('reconcile', () => {
  it('a clean row takes the server copy even when ours is newer', () => {
    expect(reconcile(bound([sub('s', { name: 'mine', updatedAt: at(9) })]), state([sub('s', { name: 'server' })]), now).subjects[0].name).toBe('server')
  })
  it('a clean row missing on the server is dropped; a dirty one stays', () => {
    const r = reconcile(bound([sub('gone'), sub('new')], [], { dirtySubjects: ['new'] }), state([]), now)
    expect(r.subjects.map((s) => s.id)).toEqual(['new'])
    expect(r.sync).toMatchObject({ baseVersion: 2, dirtySubjects: ['new'] })
  })
  it('a dirty newer row stays dirty; an older or equal one becomes the server copy', () => {
    const d = bound([sub('s')], [ent('e', { value: 5, updatedAt: at(9) })], { dirtyEntries: ['e'] })
    const keep = reconcile(d, state([sub('s')], [ent('e')]), now)
    expect(keep.entries[0].value).toBe(5)
    expect(keep.sync!.dirtyEntries).toEqual(['e'])
    for (const h of [9, 10]) {
      const lose = reconcile(d, state([sub('s')], [ent('e', { value: 7, updatedAt: at(h) })]), now)
      expect(lose.entries[0].value).toBe(7)
      expect(lose.sync!.dirtyEntries).toEqual([])
    }
  })
  it('a habit deleted elsewhere beats a newer edit here, and its entries go', () => {
    const d = bound([sub('s', { updatedAt: at(11) })], [ent('e', { updatedAt: at(11) })], { dirtySubjects: ['s'], dirtyEntries: ['e'] })
    const r = reconcile(d, state([sub('s', { deletedAt: at(9), updatedAt: at(9) })]), now)
    expect(r.subjects[0].deletedAt).toBe(at(9))
    expect(r.entries).toEqual([])
    expect(r.sync).toMatchObject({ dirtySubjects: [], dirtyEntries: [] })
  })
  it('a habit deleted here beats a newer edit elsewhere', () => {
    const d = bound([sub('s', { deletedAt: at(9), updatedAt: at(9) })], [], { dirtySubjects: ['s'] })
    const r = reconcile(d, state([sub('s', { name: 'renamed', updatedAt: at(10) })]), now)
    expect(r.subjects[0]).toMatchObject({ deletedAt: at(9), updatedAt: '2026-12-22T10:00:00.001Z' })
    expect(r.sync!.dirtySubjects).toEqual(['s'])
  })
  it.each([[9, 8, 'mine'], [8, 9, 'server'], [8, 8, 'server']])('one live entry per day: mine at %i, server at %i keeps %s', (m, s, winner) => {
    const d = bound([sub('s')], [ent('mine', { updatedAt: at(m) })], { dirtyEntries: ['mine'] })
    const r = reconcile(d, state([sub('s')], [ent('server', { updatedAt: at(s) })]), now)
    expect(liveIds(r)).toEqual([winner])
    expect(r.sync!.dirtyEntries).toContain(winner === 'mine' ? 'server' : 'mine')
  })
  it('restored server: a lower version keeps every local row and offers it again', () => {
    const r = reconcile(bound([sub('s')], [ent('e')], { baseVersion: 9 }), state([], [], 3), now)
    expect(r.sync).toMatchObject({ baseVersion: 3, dirtySubjects: ['s'], dirtyEntries: ['e'] })
  })
  it('normalises server timestamps and skips Welcome once there are habits', () => {
    const r = reconcile(emptyBound(newDoc(now), 'A', 'a@x', now), state([sub('s', { updatedAt: '2026-12-22T08:00:00+00:00' })]), now)
    expect(r.subjects[0].updatedAt).toBe(at(8))
    expect(r.onboardingSeen).toBe(true)
  })
  it('is stable when nothing changed', () => {
    const d = reconcile(bound([]), state([sub('s')], [ent('e')]), now)
    expect(reconcile(d, state([sub('s')], [ent('e')]), now)).toEqual(d)
  })
})

describe('acknowledge', () => {
  it('clears sent rows, keeps rows changed meanwhile, and applies returned rows only to clean ones', () => {
    const d = bound([sub('s')], [ent('a'), ent('b', { date: '2026-12-21' })], { dirtyEntries: ['a', 'b'] })
    const sent = pendingRows(d)
    const edited = { ...d, entries: [d.entries[0], { ...d.entries[1], value: 3, updatedAt: at(9) }] }
    const r = acknowledge(edited, sent, { syncVersion: 5, subjects: [], entries: [ent('a', { value: 8 }), ent('b', { value: 9, date: '2026-12-21' })] })
    expect(r.entries.map((e) => e.value)).toEqual([8, 3])
    expect(r.sync).toMatchObject({ baseVersion: 5, dirtyEntries: ['b'] })
  })
  it('ignores dirty ids whose row is gone', () => expect(pendingRows(bound([], [], { dirtyEntries: ['x'] }))).toEqual({ subjects: [], entries: [] }))
})

describe('guest and account', () => {
  const account = (subjects: Subject[]) => bound(subjects)
  it('guestChoice', () => {
    expect(guestChoice(account([sub('a')]), guest([]))).toBe('none')
    expect(guestChoice(account([sub('a')]), guest([sub('b', { deletedAt: at(9) })]))).toBe('none')
    expect(guestChoice(account([]), guest([sub('b')]))).toBe('merge')
    expect(guestChoice(account([sub('a'), sub('b')]), guest([sub('b')]))).toBe('merge')
    expect(guestChoice(account([sub('a')]), guest([sub('b')]))).toBe('ask')
  })
  it('mergeGuest marks added rows dirty, skips tombstones and respects deletes', () => {
    const r = mergeGuest(account([sub('gone', { deletedAt: at(9), updatedAt: at(9) })]),
      guest([sub('s'), sub('t', { deletedAt: at(9) }), sub('gone', { updatedAt: at(11) })], [ent('e'), ent('g', { subjectId: 'gone' })]), now)
    expect(r.subjects.map((s) => [s.id, s.deletedAt])).toEqual([['gone', at(9)], ['s', null]])
    expect(r.sync).toMatchObject({ dirtySubjects: ['s'], dirtyEntries: ['e'] })
  })
  it('toGuest and emptyGuest carry no account', () => {
    expect('sync' in toGuest(bound([sub('s')]))).toBe(false)
    expect(emptyGuest({ ...bound([sub('s')]), onboardingSeen: true }, now)).toMatchObject({ subjects: [], onboardingSeen: true })
  })
})

describe('toPushBody', () => {
  it('makes rows from old imports fit the server limits', () => {
    const s = sub('s', { name: 'n'.repeat(70), unit: 'u'.repeat(20), sortOrder: 1.5,
      goalHistory: [{ from: '2026-12-02', goal: 3 }, { from: '2026-12-01', goal: 2.555 }, { from: '2026-12-02', goal: 9 }, { from: '2026-12-03', goal: 0 }] })
    const d = bound([s], [ent('e', { value: 2.555 })], { dirtySubjects: ['s'], dirtyEntries: ['e'] })
    const b = toPushBody(d, pendingRows(d), 'Asia/Ho_Chi_Minh')
    expect(b).toMatchObject({ schemaVersion: 1, accountId: 'A', baseVersion: 1, timeZoneId: 'Asia/Ho_Chi_Minh' })
    expect(b.subjects[0]).toMatchObject({ name: 'n'.repeat(60), unit: 'u'.repeat(12), sortOrder: 2,
      goalHistory: [{ from: '2026-12-01', goal: 2.56 }, { from: '2026-12-02', goal: 3 }, { from: '2026-12-03', goal: null }] })
    expect(b.entries[0].value).toBe(2.56)
  })
  it('sorts pauses and drops ones the server would refuse', () => {
    const pauses = [{ from: '2026-12-08', to: null }, { from: '2026-12-01', to: '2026-12-03' }, { from: '2026-12-01', to: null }, { from: '2026-12-05', to: '2026-12-05' }]
    const d = bound([sub('s', { pauses }), sub('q', { pauses: [] })], [], { dirtySubjects: ['s', 'q'] })
    const [s, q] = toPushBody(d, pendingRows(d), null).subjects
    expect(s.pauses).toEqual([{ from: '2026-12-01', to: '2026-12-03' }, { from: '2026-12-08', to: null }])
    expect(q.pauses).toEqual([])
  })
  it('leaves pauses out when the row has none, so the server keeps its own', () => {
    const d = bound([sub('s')], [], { dirtySubjects: ['s'] })
    expect('pauses' in toPushBody(d, pendingRows(d), null).subjects[0]).toBe(false)
  })
  it('never cuts an emoji in half', () => {
    const d = bound([sub('s', { name: 'n'.repeat(59) + '🔥' })], [], { dirtySubjects: ['s'] })
    expect(toPushBody(d, pendingRows(d), null).subjects[0].name).toBe('n'.repeat(59))
  })
})

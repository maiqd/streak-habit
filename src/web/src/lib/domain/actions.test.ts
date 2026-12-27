import { describe, expect, it } from 'vitest'
import {
  addSubject, applyUndo, deleteSubject, dismissNudge, editSubject, markSeen, moveSubject, newDoc,
  parseAmount, pauseSubject, purgeTombstones, recordExport, resumeSubject, setAmount, spendFire, toggleToday,
} from './actions'
import { goalOn, deriveHabit } from './streak'
import type { StreakDoc } from './types'

const now = new Date(2026, 11, 9, 10) // 2026-12-09 local
const later = new Date(2026, 11, 9, 11)
const TODAY = '2026-12-09'
const live = (doc: StreakDoc, sid: string, date = TODAY) =>
  doc.entries.filter((e) => e.subjectId === sid && e.date === date && e.deletedAt == null)
const mk = (input: Parameters<typeof addSubject>[1]) => {
  const doc = addSubject(newDoc(now), input, now)
  return { doc, id: doc.subjects[0].id }
}

describe('newDoc / addSubject', () => {
  it('newDoc has defaults', () => {
    const d = newDoc(now)
    expect(d).toMatchObject({ schemaVersion: 1, mode: 'guest', subjects: [], entries: [], onboardingSeen: false, fireExplainerSeen: false, lastExportedAt: null, nudgeDismissedAt: null })
    expect(d.firstUsedAt).toBe(now.toISOString())
  })
  it('addSubject goalHistory and sortOrder', () => {
    const a = mk({ name: 'a', type: 'check' })
    expect(a.doc.subjects[0].goalHistory).toEqual([])
    expect(a.doc.subjects[0].sortOrder).toBe(0)
    const b = addSubject(a.doc, { name: 'b', type: 'quantity', goal: 2.555 }, now)
    expect(b.subjects[1].goalHistory).toEqual([{ from: TODAY, goal: 2.56 }])
    expect(b.subjects[1].sortOrder).toBe(1)
    expect(a.doc.subjects).toHaveLength(1)
  })
})

describe('toggleToday', () => {
  it('toggle check creates then clears today', () => {
    const { doc, id } = mk({ name: 'a', type: 'check' })
    const r1 = toggleToday(doc, id, now)
    expect(live(r1.doc, id)[0].value).toBe(1)
    const r2 = toggleToday(r1.doc, id, later)
    expect(live(r2.doc, id)).toHaveLength(0)
    expect(r2.doc.entries).toHaveLength(1) // tombstone kept
    expect(r2.doc.entries[0].deletedAt).toBe(later.toISOString())
    expect(doc.entries).toHaveLength(0)
  })
  it('toggle quantity below goal logs the goal', () => {
    const { doc, id } = mk({ name: 'a', type: 'quantity', goal: 8 })
    expect(live(toggleToday(doc, id, now).doc, id)[0].value).toBe(8)
  })
  it('toggle quantity at goal clears', () => {
    const { doc, id } = mk({ name: 'a', type: 'quantity', goal: 8 })
    const r1 = toggleToday(doc, id, now)
    expect(live(toggleToday(r1.doc, id, later).doc, id)).toHaveLength(0)
  })
  it('toggle quantity with no goal logs 1 then clears', () => {
    const { doc, id } = mk({ name: 'a', type: 'quantity' })
    const r1 = toggleToday(doc, id, now)
    expect(live(r1.doc, id)[0].value).toBe(1)
    expect(live(toggleToday(r1.doc, id, later).doc, id)).toHaveLength(0)
  })
  it('re-creating after a tombstone makes a new row', () => {
    const { doc, id } = mk({ name: 'a', type: 'check' })
    const r1 = toggleToday(doc, id, now).doc
    const r2 = toggleToday(r1, id, later).doc
    const r3 = toggleToday(r2, id, later).doc
    expect(r3.entries).toHaveLength(2)
    expect(live(r3, id)[0].id).not.toBe(r1.entries[0].id)
  })
})

describe('setAmount', () => {
  it('setAmount 0 clears today', () => {
    const { doc, id } = mk({ name: 'a', type: 'quantity', goal: 8 })
    const r1 = setAmount(doc, id, 5, now)
    expect(live(r1.doc, id)[0].value).toBe(5)
    expect(live(setAmount(r1.doc, id, 0, later).doc, id)).toHaveLength(0)
  })
  it('setAmount rounds with round2 and updates in place', () => {
    const { doc, id } = mk({ name: 'a', type: 'quantity' })
    const r1 = setAmount(doc, id, 2.555, now)
    expect(live(r1.doc, id)[0].value).toBe(2.56)
    const r2 = setAmount(r1.doc, id, 3, later)
    expect(r2.doc.entries).toHaveLength(1)
    expect(live(r2.doc, id)[0].value).toBe(3)
  })
})

describe('setAmount guards', () => {
  it.each([-5, NaN, Infinity, 1000001])('setAmount %s throws RangeError', (v) => {
    const { doc, id } = mk({ name: 'a', type: 'quantity' })
    expect(() => setAmount(doc, id, v, now)).toThrow(RangeError)
  })
  it('setAmount 0.004 tombstones and writes no live 0', () => {
    const { doc, id } = mk({ name: 'a', type: 'quantity' })
    const r1 = setAmount(doc, id, 5, now)
    const r2 = setAmount(r1.doc, id, 0.004, later)
    expect(live(r2.doc, id)).toHaveLength(0)
    expect(r2.doc.entries[0].deletedAt).toBe(later.toISOString())
    expect(live(setAmount(doc, id, 0.004, now).doc, id)).toHaveLength(0)
  })
})

describe('non-positive goals', () => {
  it('addSubject with goal 0 stores no goal and toggle logs 1', () => {
    const { doc, id } = mk({ name: 'a', type: 'quantity', goal: 0 })
    expect(doc.subjects[0].goalHistory).toEqual([])
    expect(live(toggleToday(doc, id, now).doc, id)[0].value).toBe(1)
  })
  it('editSubject with goal -1 or NaN clears the goal', () => {
    const { doc, id } = mk({ name: 'a', type: 'quantity', goal: 8 })
    expect(goalOn(editSubject(doc, id, { goal: -1 }, now).subjects[0], TODAY)).toBeNull()
    expect(goalOn(editSubject(doc, id, { goal: NaN }, now).subjects[0], TODAY)).toBeNull()
  })
})

describe('applyUndo', () => {
  it('undo restores the previous entry exactly', () => {
    const { doc, id } = mk({ name: 'a', type: 'quantity', goal: 8 })
    const r1 = setAmount(doc, id, 5, now)
    const orig = live(r1.doc, id)[0]
    const r2 = setAmount(r1.doc, id, 0, later)
    const undone = applyUndo(r2.doc, r2.undo, new Date(2026, 11, 9, 12))
    const e = live(undone, id)[0]
    expect(e).toBeDefined()
    expect({ id: e.id, subjectId: e.subjectId, date: e.date, value: e.value, isFireFilled: e.isFireFilled, deletedAt: e.deletedAt })
      .toEqual({ id: orig.id, subjectId: orig.subjectId, date: orig.date, value: orig.value, isFireFilled: orig.isFireFilled, deletedAt: null })
  })
  it('undo of an update restores the old value', () => {
    const { doc, id } = mk({ name: 'a', type: 'quantity' })
    const r1 = setAmount(doc, id, 5, now)
    const r2 = setAmount(r1.doc, id, 7, later)
    expect(live(applyUndo(r2.doc, r2.undo, later), id)[0].value).toBe(5)
  })
  it('undo of a creation tombstones the entry', () => {
    const { doc, id } = mk({ name: 'a', type: 'check' })
    const r = toggleToday(doc, id, now)
    expect(r.undo.previous).toBeNull()
    const u = applyUndo(r.doc, r.undo, later)
    expect(live(u, id)).toHaveLength(0)
    expect(u.entries).toHaveLength(1)
    expect(u.entries[0].deletedAt).toBe(later.toISOString())
  })
  it('undo re-appends previous when the row is gone', () => {
    const { doc, id } = mk({ name: 'a', type: 'check' })
    const r1 = toggleToday(doc, id, now)
    const r2 = toggleToday(r1.doc, id, later)
    const stripped = { ...r2.doc, entries: [] }
    const u = applyUndo(stripped, r2.undo, later)
    expect(live(u, id)[0].id).toBe(r2.undo.previous!.id)
    expect(live(u, id)[0].updatedAt).toBe(later.toISOString())
  })
})

describe('editSubject', () => {
  it('editSubject goal change appends goalHistory and leaves history days judged by old goal', () => {
    const { doc, id } = mk({ name: 'a', type: 'quantity', goal: 8 })
    const past = { ...doc, subjects: [{ ...doc.subjects[0], createdAt: '2026-12-01T12:00:00', goalHistory: [{ from: '2026-12-01', goal: 8 }] }] }
    const withEntry = { ...past, entries: [{ id: 'e', subjectId: id, date: '2026-12-05', value: 8, isFireFilled: false, createdAt: '', updatedAt: '', deletedAt: null }] }
    const edited = editSubject(withEntry, id, { goal: 20 }, now)
    expect(edited.subjects[0].goalHistory).toEqual([{ from: '2026-12-01', goal: 8 }, { from: TODAY, goal: 20 }])
    expect(deriveHabit(edited.subjects[0], edited.entries, TODAY).status('2026-12-05')).toBe('done')
    expect(withEntry.subjects[0].goalHistory).toHaveLength(1)
  })
  it('unchanged or undefined goal appends nothing', () => {
    const { doc, id } = mk({ name: 'a', type: 'quantity', goal: 8 })
    expect(editSubject(doc, id, { goal: 8 }, now).subjects[0].goalHistory).toHaveLength(1)
    const r = editSubject(doc, id, { name: 'z' }, now)
    expect(r.subjects[0].goalHistory).toHaveLength(1)
    expect(r.subjects[0].name).toBe('z')
  })
  it('same-day goal edits replace in place; null clears', () => {
    const { doc, id } = mk({ name: 'a', type: 'quantity', goal: 8 })
    const r1 = editSubject(doc, id, { goal: 10 }, now)
    expect(r1.subjects[0].goalHistory).toEqual([{ from: TODAY, goal: 10 }])
    const r2 = editSubject(r1, id, { goal: null }, now)
    expect(r2.subjects[0].goalHistory).toEqual([{ from: TODAY, goal: null }])
    expect(goalOn(r2.subjects[0], TODAY)).toBeNull()
  })
})

describe('pauseSubject / resumeSubject', () => {
  const on = (day: number) => new Date(2026, 11, day, 10)
  const pauses = (doc: StreakDoc) => doc.subjects[0].pauses
  it('pauses from today until the day of resuming', () => {
    const { doc, id } = mk({ name: 'a', type: 'check' })
    const paused = pauseSubject(doc, id, on(9))
    expect(pauses(paused)).toEqual([{ from: '2026-12-09', to: null }])
    expect(paused.subjects[0].updatedAt).toBe(on(9).toISOString())
    expect(pauseSubject(paused, id, on(10))).toBe(paused)
    const resumed = resumeSubject(paused, id, on(12))
    expect(pauses(resumed)).toEqual([{ from: '2026-12-09', to: '2026-12-12' }])
    expect(resumeSubject(resumed, id, on(12))).toBe(resumed)
    expect(resumeSubject(doc, id, on(12))).toBe(doc)
  })
  it('resume on or before the first day removes the pause', () => {
    const { doc, id } = mk({ name: 'a', type: 'check' })
    const paused = pauseSubject(doc, id, on(9))
    expect(pauses(resumeSubject(paused, id, on(9)))).toEqual([])
    expect(pauses(resumeSubject(paused, id, on(8)))).toEqual([])
  })
  it('pausing again on the day of resuming reopens the last pause, so starts stay unique', () => {
    const { doc, id } = mk({ name: 'a', type: 'check' })
    const resumed = resumeSubject(pauseSubject(doc, id, on(9)), id, on(12))
    expect(pauses(pauseSubject(resumed, id, on(12)))).toEqual([{ from: '2026-12-09', to: null }])
    expect(pauses(pauseSubject(resumed, id, on(13)))).toEqual([{ from: '2026-12-09', to: '2026-12-12' }, { from: '2026-12-13', to: null }])
  })
})

describe('deleteSubject / moveSubject / purge', () => {
  it('deleteSubject tombstones subject and entries and bumps updatedAt', () => {
    const { doc, id } = mk({ name: 'a', type: 'check' })
    const withE = toggleToday(doc, id, now).doc
    const r = deleteSubject(withE, id, later)
    expect(r.subjects[0].deletedAt).toBe(later.toISOString())
    expect(r.subjects[0].updatedAt).toBe(later.toISOString())
    expect(r.entries[0].deletedAt).toBe(later.toISOString())
    expect(r.entries[0].updatedAt).toBe(later.toISOString())
  })
  it('moveSubject swaps with adjacent live subject; ends unchanged', () => {
    let doc = addSubject(newDoc(now), { name: 'a', type: 'check' }, now)
    doc = addSubject(doc, { name: 'b', type: 'check' }, now)
    const [a, b] = doc.subjects.map((s) => s.id)
    const down = moveSubject(doc, a, 'down', later)
    expect(down.subjects.find((s) => s.id === a)!.sortOrder).toBe(1)
    expect(down.subjects.find((s) => s.id === b)!.sortOrder).toBe(0)
    expect(down.subjects.find((s) => s.id === b)!.updatedAt).toBe(later.toISOString())
    expect(moveSubject(doc, a, 'up', later)).toBe(doc)
    expect(moveSubject(doc, b, 'down', later)).toBe(doc)
  })
  it('moveSubject moves past a paused habit', () => {
    let doc = newDoc(now)
    for (const name of ['a', 'b', 'c']) doc = addSubject(doc, { name, type: 'check' }, now)
    const [a, b, c] = doc.subjects.map((s) => s.id)
    doc = pauseSubject(doc, b, now)
    const up = moveSubject(doc, c, 'up', later)
    expect([...up.subjects].sort((p, q) => p.sortOrder - q.sortOrder).map((s) => s.id)).toEqual([c, b, a])
    expect(moveSubject(pauseSubject(doc, a, now), c, 'up', later).subjects.map((s) => s.sortOrder)).toEqual([0, 1, 2])
  })
  it('moveSubject renumbers when two habits share a position', () => {
    let d = newDoc(new Date(2026, 0, 1))
    for (const name of ['a', 'b', 'c']) d = addSubject(d, { name, type: 'check' }, new Date(2026, 0, 1))
    d = { ...d, subjects: d.subjects.map((s) => ({ ...s, sortOrder: s.name === 'a' ? 0 : 1 })) }
    const names = (x: typeof d) => [...x.subjects].sort((p, q) => p.sortOrder - q.sortOrder).map((s) => s.name)
    const up = moveSubject(d, d.subjects[2].id, 'up', new Date(2026, 0, 2))
    expect(names(up)).toEqual(['a', 'c', 'b'])
    expect(new Set(up.subjects.map((s) => s.sortOrder)).size).toBe(3)
    expect(names(moveSubject(d, d.subjects[1].id, 'down', new Date(2026, 0, 2)))).toEqual(['a', 'c', 'b'])
  })
  it('purgeTombstones drops rows deleted over 90 days ago and keeps newer', () => {
    const { doc, id } = mk({ name: 'a', type: 'check' })
    const old = new Date(now.getTime() - 91 * 86400000).toISOString()
    const recent = new Date(now.getTime() - 10 * 86400000).toISOString()
    const e = (i: string, deletedAt: string | null) => ({ id: i, subjectId: id, date: TODAY, value: 1, isFireFilled: false, createdAt: '', updatedAt: '', deletedAt })
    const d2 = { ...doc, entries: [e('old', old), e('new', recent), e('live', null)], subjects: [...doc.subjects, { ...doc.subjects[0], id: 'gone', deletedAt: old }] }
    const r = purgeTombstones(d2, now)
    expect(r.entries.map((x) => x.id)).toEqual(['new', 'live'])
    expect(r.subjects.map((s) => s.id)).toEqual([id])
  })
})

describe('spendFire', () => {
  it('spendFire returns null for a before-start day', () => {
    const { doc, id } = mk({ name: 'a', type: 'check' })
    expect(spendFire(doc, id, '2026-11-01', now)).toBeNull()
  })
  it('spendFire creates a fire entry when allowed', () => {
    const { doc, id } = mk({ name: 'a', type: 'check' })
    const subj = { ...doc.subjects[0], createdAt: '2026-12-01T12:00:00' }
    const entries = ['01', '02', '03', '04', '05'].map((d) => ({ id: 'e' + d, subjectId: id, date: `2026-12-${d}`, value: 1, isFireFilled: false, createdAt: '', updatedAt: '', deletedAt: null }))
    const d2 = { ...doc, subjects: [subj], entries }
    const r = spendFire(d2, id, '2026-12-06', now)
    expect(r).not.toBeNull()
    const f = live(r!, id, '2026-12-06')[0]
    expect(f).toMatchObject({ isFireFilled: true, value: null })
  })
})

describe('parseAmount', () => {
  it.each([
    ['2.555', 2.56], ['', null], ['-1', null], ['abc', null], ['1e9', null], ['3000', 3000],
    ['  4 ', 4], ['1e5', 100000], ['Infinity', null], ['NaN', null], ['1000001', null], ['1000000', 1000000],
  ])('parseAmount %j -> %j', (inp, out) => expect(parseAmount(inp)).toBe(out))
})

describe('misc', () => {
  it('recordExport, dismissNudge, markSeen', () => {
    const d = newDoc(now)
    expect(recordExport(d, later).lastExportedAt).toBe(later.toISOString())
    expect(dismissNudge(d, later).nudgeDismissedAt).toBe(later.toISOString())
    expect(markSeen(d, 'onboarding', later)).toEqual({ ...d, onboardingSeen: true })
    expect(markSeen(d, 'fireExplainer', later)).toEqual({ ...d, fireExplainerSeen: true })
  })
  it('crypto.randomUUID is available', () => expect(typeof crypto.randomUUID()).toBe('string'))
})

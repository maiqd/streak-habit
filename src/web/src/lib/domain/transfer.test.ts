import { describe, expect, it } from 'vitest'
import { addSubject, newDoc } from './actions'
import { exportDoc, exportFilename, mergeDocs, parseImport, previewMerge, shouldShowNudge } from './transfer'
import type { Entry, StreakDoc, Subject } from './types'

const now = new Date(2026, 11, 9, 10)
const iso = (d: number, h = 10) => new Date(2026, 11, d, h).toISOString()
const sub = (id: string, o: Partial<Subject> = {}): Subject => ({ id, name: id, type: 'check', unit: null, goalHistory: [], sortOrder: 0, createdAt: iso(1), updatedAt: iso(1), deletedAt: null, ...o })
const ent = (id: string, subjectId: string, date: string, o: Partial<Entry> = {}): Entry => ({ id, subjectId, date, value: 1, isFireFilled: false, createdAt: iso(1), updatedAt: iso(1), deletedAt: null, ...o })
const doc = (subjects: Subject[] = [], entries: Entry[] = [], o: Partial<StreakDoc> = {}): StreakDoc => ({ ...newDoc(now), subjects, entries, ...o })
const parse = (v: unknown) => parseImport(JSON.stringify(v))

describe('export / parseImport', () => {
  it('filename uses local date', () => expect(exportFilename(now)).toBe('streak-2026-12-09.json'))
  it('round-trips', () => {
    const d = addSubject(newDoc(now), { name: 'a', type: 'check' }, now)
    const r = parseImport(exportDoc(d))
    expect(r).toEqual({ ok: true, doc: d })
  })
  it('rejects non-JSON', () => expect(parseImport('not json').ok).toBe(false))
  it('rejects non-object', () => expect(parse([1]).ok).toBe(false))
  it('rejects schemaVersion 2 and names it', () => {
    const r = parse({ schemaVersion: 2 })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('2')
  })
  it('rejects subject type other', () => expect(parse(doc([sub('a', { type: 'other' as never })])).ok).toBe(false))
  it('rejects entry value string', () => expect(parse(doc([sub('a')], [ent('e', 'a', '2026-12-01', { value: '5' as never })])).ok).toBe(false))
  it('rejects garbage timestamp', () => expect(parse(doc([sub('a', { updatedAt: 'garbage' })])).ok).toBe(false))
  it('rejects bad goalHistory item', () => expect(parse(doc([sub('a', { goalHistory: [{ from: '2026-12-01', goal: 'x' as never }] })])).ok).toBe(false))
  it('rejects bad entry date', () => expect(parse(doc([sub('a')], [ent('e', 'a', '12/01/2026')])).ok).toBe(false))
  it('rejects duplicate subject ids', () => expect(parse(doc([sub('a'), sub('a')])).ok).toBe(false))
  it('rejects duplicate entry ids', () => expect(parse(doc([sub('a')], [ent('e', 'a', '2026-12-01'), ent('e', 'a', '2026-12-02')])).ok).toBe(false))
  it('accepts two live entries for one subject/date; merge keeps newer', () => {
    const d = doc([sub('a')], [ent('e1', 'a', '2026-12-01', { updatedAt: iso(2) }), ent('e2', 'a', '2026-12-01', { updatedAt: iso(3) })])
    const r = parse(d)
    expect(r.ok).toBe(true)
    if (r.ok) expect(mergeDocs(doc(), r.doc, now).entries.filter((e) => e.deletedAt == null).map((e) => e.id)).toEqual(['e2'])
  })
  it('accepts orphan entries; merge drops them', () => {
    const r = parse(doc([], [ent('e', 'zz', '2026-12-01')]))
    expect(r.ok).toBe(true)
    if (r.ok) expect(mergeDocs(doc(), r.doc, now).entries).toEqual([])
  })
})

describe('mergeDocs', () => {
  it('keeps the newer row', () => {
    const m = mergeDocs(doc([sub('a', { name: 'old' })]), doc([sub('a', { name: 'new', updatedAt: iso(2) })]), now)
    expect(m.subjects[0].name).toBe('new')
    const m2 = mergeDocs(doc([sub('a', { name: 'loc', updatedAt: iso(3) })]), doc([sub('a', { name: 'inc', updatedAt: iso(2) })]), now)
    expect(m2.subjects[0].name).toBe('loc')
  })
  it('equal updatedAt keeps local', () => {
    expect(mergeDocs(doc([sub('a', { name: 'loc' })]), doc([sub('a', { name: 'inc' })]), now).subjects[0].name).toBe('loc')
  })
  it('ignores incoming tombstone older than 90 days', () => {
    const old = new Date(2026, 5, 1).toISOString()
    const m = mergeDocs(doc([sub('a')]), doc([sub('a', { deletedAt: old, updatedAt: old }), sub('b', { deletedAt: old, updatedAt: old })]), now)
    expect(m.subjects.map((s) => s.id)).toEqual(['a'])
    expect(m.subjects[0].deletedAt).toBeNull()
  })
  it('newer tombstone deletes live local row', () => {
    const m = mergeDocs(doc([sub('a')], [ent('e', 'a', '2026-12-01')]), doc([sub('a')], [ent('e', 'a', '2026-12-01', { deletedAt: iso(5), updatedAt: iso(5) })]), now)
    expect(m.entries[0].deletedAt).toBe(iso(5))
  })
  it('collapses duplicate live entries to the newest', () => {
    const m = mergeDocs(doc([sub('a')], [ent('e1', 'a', '2026-12-01', { updatedAt: iso(2) })]), doc([sub('a')], [ent('e2', 'a', '2026-12-01', { updatedAt: iso(4) })]), now)
    expect(m.entries.filter((e) => e.deletedAt == null).map((e) => e.id)).toEqual(['e2'])
  })
  it('tombstones the duplicate loser instead of dropping it', () => {
    const m = mergeDocs(doc([sub('a')], [ent('e1', 'a', '2026-12-01', { updatedAt: iso(2) })]), doc([sub('a')], [ent('e2', 'a', '2026-12-01', { updatedAt: iso(4) })]), now)
    const loser = m.entries.find((e) => e.id === 'e1')!
    expect(loser.deletedAt).toBe(now.toISOString())
    expect(loser.updatedAt).toBe(now.toISOString())
  })
  it('second merge is a no-op', () => {
    const a = doc([sub('a')], [ent('e1', 'a', '2026-12-01', { updatedAt: iso(2) })])
    const b = doc([sub('a')], [ent('e2', 'a', '2026-12-01', { updatedAt: iso(4) })])
    const m = mergeDocs(a, b, now)
    expect(mergeDocs(m, m, now)).toEqual(m)
  })
  it('equal updatedAt picks the same winner in both directions', () => {
    const a = doc([sub('a')], [ent('e1', 'a', '2026-12-01', { updatedAt: iso(2) })])
    const b = doc([sub('a')], [ent('e2', 'a', '2026-12-01', { updatedAt: iso(2) })])
    const liveId = (d: StreakDoc) => d.entries.filter((e) => e.deletedAt == null).map((e) => e.id)
    expect(liveId(mergeDocs(a, b, now))).toEqual(['e2'])
    expect(liveId(mergeDocs(b, a, now))).toEqual(['e2'])
  })
  it('drops orphan entries and entries of tombstoned subjects', () => {
    const m = mergeDocs(doc([sub('a')], [ent('e', 'zz', '2026-12-01')]), doc([sub('b', { deletedAt: iso(5), updatedAt: iso(5) })], [ent('f', 'b', '2026-12-01')]), now)
    expect(m.entries).toEqual([])
  })
  it('merges flags and timestamps', () => {
    const m = mergeDocs(
      doc([], [], { onboardingSeen: true, firstUsedAt: iso(5), lastExportedAt: iso(2), nudgeDismissedAt: null }),
      doc([], [], { fireExplainerSeen: true, firstUsedAt: iso(3), lastExportedAt: iso(4), nudgeDismissedAt: iso(6) }), now)
    expect(m).toMatchObject({ onboardingSeen: true, fireExplainerSeen: true, firstUsedAt: iso(3), lastExportedAt: iso(4), nudgeDismissedAt: iso(6), mode: 'guest', schemaVersion: 1 })
  })
})

describe('previewMerge', () => {
  it('counts added and replaced', () => {
    const local = doc([sub('a'), sub('c', { updatedAt: iso(5) })], [ent('e1', 'a', '2026-12-01')])
    const inc = doc([sub('a', { updatedAt: iso(2) }), sub('b'), sub('c')], [ent('e1', 'a', '2026-12-01', { updatedAt: iso(2) }), ent('e2', 'b', '2026-12-02')])
    expect(previewMerge(local, inc, now)).toEqual({ subjectsAdded: 1, subjectsReplaced: 1, entriesAdded: 1, entriesReplaced: 1 })
  })
  it('equals a diff of mergeDocs for fixtures', () => {
    const fixtures: [StreakDoc, StreakDoc][] = [
      [doc(), doc([sub('a')], [ent('e', 'a', '2026-12-01')])],
      [doc([sub('a')], [ent('e', 'a', '2026-12-01')]), doc([sub('a', { updatedAt: iso(3) })], [ent('f', 'a', '2026-12-01', { updatedAt: iso(3) })])],
      [doc([sub('a')], [ent('e', 'a', '2026-12-01')]), doc([sub('b', { deletedAt: iso(3), updatedAt: iso(3) })], [ent('g', 'b', '2026-12-01')])],
    ]
    for (const [l, i] of fixtures) {
      const m = mergeDocs(l, i, now)
      const diff = (a: { id: string; updatedAt: string }[], b: { id: string; updatedAt: string }[]) => {
        const loc = new Map(a.map((r) => [r.id, r]))
        let added = 0, replaced = 0
        for (const r of b) { const x = loc.get(r.id); if (!x) added++; else if (x.updatedAt !== r.updatedAt) replaced++ }
        return [added, replaced]
      }
      const [sa, sr] = diff(l.subjects, m.subjects)
      const [ea, er] = diff(l.entries, m.entries)
      expect(previewMerge(l, i, now)).toEqual({ subjectsAdded: sa, subjectsReplaced: sr, entriesAdded: ea, entriesReplaced: er })
    }
  })
})

describe('shouldShowNudge', () => {
  const entries = (n: number) => Array.from({ length: n }, (_, i) => ent(`e${i}`, 'a', `2026-11-${String(i + 1).padStart(2, '0')}`))
  const base = (days: number, n: number, o: Partial<StreakDoc> = {}) =>
    doc([sub('a')], entries(n), { firstUsedAt: new Date(2026, 11, 9 - days, 23).toISOString(), ...o })
  it('false at day 6 with 9 entries', () => expect(shouldShowNudge(base(6, 9), now)).toBe(false))
  it('true at day 7', () => expect(shouldShowNudge(base(7, 0), now)).toBe(true))
  it('true at 10 entries', () => expect(shouldShowNudge(base(1, 10), now)).toBe(true))
  it('false within 30 days of lastExportedAt, true after', () => {
    expect(shouldShowNudge(base(7, 0, { lastExportedAt: new Date(2026, 10, 10, 1).toISOString() }), now)).toBe(false) // 29 days
    expect(shouldShowNudge(base(7, 0, { lastExportedAt: new Date(2026, 10, 8, 23).toISOString() }), now)).toBe(true) // 31 days
  })
  it('false within 30 days of nudgeDismissedAt', () => {
    expect(shouldShowNudge(base(7, 0, { nudgeDismissedAt: new Date(2026, 10, 10).toISOString() }), now)).toBe(false)
  })
})

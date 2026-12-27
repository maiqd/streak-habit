import { describe, expect, it } from 'vitest'
import { addSubject, deleteSubject, moveSubject, newDoc, pauseSubject, setAmount, toggleToday } from './domain/actions'
import { buildViewModel } from './viewModel'

const now = new Date(2026, 11, 9, 10)

describe('buildViewModel', () => {
  it('2 habits, 1 done: progress 0.5, "One down."', () => {
    let doc = addSubject(addSubject(newDoc(now), { name: 'a', type: 'check' }, now), { name: 'b', type: 'check' }, now)
    doc = toggleToday(doc, doc.subjects[0].id, now).doc
    const vm = buildViewModel(doc, now)
    expect(vm.today).toBe('2026-12-09')
    expect(vm.progress).toBe(0.5)
    expect(vm.headline).toBe('One down.')
  })
  it('excludes deleted subjects and follows sortOrder', () => {
    let doc = newDoc(now)
    for (const n of ['a', 'b', 'c']) doc = addSubject(doc, { name: n, type: 'check' }, now)
    doc = deleteSubject(doc, doc.subjects[1].id, now)
    doc = moveSubject(doc, doc.subjects[2].id, 'up', now)
    expect(buildViewModel(doc, now).habits.map((h) => h.subject.name)).toEqual(['c', 'a'])
  })
  it('empty doc', () => {
    const vm = buildViewModel(newDoc(now), now)
    expect(vm.habits).toEqual([])
    expect(vm.headline).toBe('Add your first habit')
  })
  it('amountLabel', () => {
    let doc = addSubject(newDoc(now), { name: 'q', type: 'quantity', unit: 'k', goal: 3 }, now)
    doc = addSubject(doc, { name: 'n', type: 'quantity', unit: 'km' }, now)
    doc = addSubject(doc, { name: 'c', type: 'check' }, now)
    doc = setAmount(doc, doc.subjects[0].id, 2, now).doc
    doc = setAmount(doc, doc.subjects[1].id, 1.5, now).doc
    const [q, n, c] = buildViewModel(doc, now).habits
    expect(q.amountLabel).toBe('2.0 of 3 k')
    expect(n.amountLabel).toBe('1.5 km')
    expect(c.amountLabel).toBeNull()
    expect(q.completion).toBeCloseTo(2 / 3)
  })
  it('amountLabel never rounds an unfinished amount up to the goal', () => {
    let doc = addSubject(newDoc(now), { name: 'q', type: 'quantity', goal: 3 }, now)
    const label = (value: number) => buildViewModel(setAmount(doc, doc.subjects[0].id, value, now).doc, now).habits[0].amountLabel
    expect([2.95, 2.99, 2.9, 0.05, 3].map(label)).toEqual(['2.95 of 3', '2.99 of 3', '2.9 of 3', '0.05 of 3', '3.0 of 3'])
  })
  it('paused habits are kept apart and left out of every count', () => {
    let doc = newDoc(now)
    for (const n of ['a', 'b', 'c']) doc = addSubject(doc, { name: n, type: 'check' }, now)
    const [a, b, c] = doc.subjects.map((s) => s.id)
    doc = pauseSubject(toggleToday(toggleToday(doc, a, now).doc, b, now).doc, b, now) // b was done today, then paused
    const vm = buildViewModel(doc, now)
    expect(vm.habits.map((h) => h.subject.id)).toEqual([a, c])
    expect(vm.paused.map((h) => [h.subject.id, h.pausedSince, h.state.streak])).toEqual([[b, '2026-12-09', 1]])
    expect([vm.progress, vm.headline]).toEqual([0.5, 'One down.'])
    const all = buildViewModel(pauseSubject(pauseSubject(doc, a, now), c, now), now)
    expect([all.habits.length, all.paused.length, all.headline, all.atRisk]).toEqual([0, 3, 'All paused.', []])
  })
  describe('streak at risk', () => {
    const yesterday = new Date(2026, 11, 8, 10), evening = new Date(2026, 11, 9, 19)
    const withStreak = () => {
      let doc = addSubject(addSubject(newDoc(yesterday), { name: 'a', type: 'check' }, yesterday), { name: 'b', type: 'check' }, yesterday)
      for (const s of doc.subjects) doc = toggleToday(doc, s.id, yesterday).doc // both done yesterday: streak 1 each
      return doc
    }
    it('lists habits undone today that have a running streak', () => {
      const doc = withStreak()
      expect(buildViewModel(doc, now).atRisk).toEqual(doc.subjects.map((s) => s.id))
      const done = toggleToday(doc, doc.subjects[0].id, now).doc
      expect(buildViewModel(done, now).atRisk).toEqual([doc.subjects[1].id])
    })
    it('does not list a habit with no streak', () => {
      const doc = addSubject(newDoc(now), { name: 'new', type: 'check' }, now)
      expect(buildViewModel(doc, now).atRisk).toEqual([])
    })
    it('minutesLeft counts down to local midnight', () => {
      expect(buildViewModel(newDoc(now), new Date(2026, 11, 9, 23, 30)).minutesLeft).toBe(30)
      expect(buildViewModel(newDoc(now), new Date(2026, 11, 9, 18, 0)).minutesLeft).toBe(360)
    })
    it('evening is true from 18:00 local and false before', () => {
      const doc = withStreak()
      expect(buildViewModel(doc, new Date(2026, 11, 9, 17, 59)).evening).toBe(false)
      expect(buildViewModel(doc, evening).evening).toBe(true)
    })
  })
})

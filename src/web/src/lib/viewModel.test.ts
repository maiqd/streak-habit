import { describe, expect, it } from 'vitest'
import { addSubject, deleteSubject, moveSubject, newDoc, setAmount, toggleToday } from './domain/actions'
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
})

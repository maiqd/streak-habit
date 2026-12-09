import { describe, expect, it } from 'vitest'
import { completionOf, headline, numberWord, sunProgress } from './progress'
import type { Entry, Subject } from './types'

const subj = (o: Partial<Subject> = {}): Subject => ({
  id: 's', name: 'x', type: 'check', unit: null, goalHistory: [], sortOrder: 0,
  createdAt: '2026-01-01T12:00:00', updatedAt: '', deletedAt: null, ...o,
})
const ent = (o: Partial<Entry> = {}): Entry => ({
  id: 'e', subjectId: 's', date: '2026-01-10', value: null, isFireFilled: false,
  createdAt: '', updatedAt: '', deletedAt: null, ...o,
})
const today = '2026-01-10'
const qty = (goal: number | null) => subj({ type: 'quantity', goalHistory: [{ from: '2026-01-01', goal }] })

describe('completionOf', () => {
  it('check done / not done', () => {
    expect(completionOf(subj(), [ent()], today)).toBe(1)
    expect(completionOf(subj(), [], today)).toBe(0)
  })
  it('ignores tombstones', () => {
    expect(completionOf(subj(), [ent({ deletedAt: '2026-01-10T00:00:00' })], today)).toBe(0)
  })
  it('quantity with goal', () => {
    expect(completionOf(qty(3000), [ent({ value: 2000 })], today)).toBeCloseTo(2 / 3)
    expect(completionOf(qty(3000), [ent({ value: 1500 })], today)).toBe(0.5)
    expect(completionOf(qty(3000), [ent({ value: 9000 })], today)).toBe(1)
  })
  it('quantity without goal', () => {
    expect(completionOf(qty(null), [ent({ value: 0 })], today)).toBe(0)
    expect(completionOf(qty(null), [ent({ value: 5 })], today)).toBe(1)
  })
  it('goal of 0 is no goal', () => {
    expect(completionOf(qty(0), [ent({ value: 5 })], today)).toBe(1)
  })
  it('fire-filled quantity entry counts as 0', () => {
    expect(completionOf(qty(3000), [ent({ value: null, isFireFilled: true })], today)).toBe(0)
  })
})

describe('sunProgress', () => {
  it('mean', () => {
    expect(sunProgress([])).toBe(0)
    expect(sunProgress([1, 0])).toBe(0.5)
    expect(sunProgress([1, ...Array(19).fill(0)])).toBeCloseTo(0.05)
  })
})

describe('numberWord / headline', () => {
  it('words', () => {
    expect(numberWord(1)).toBe('one')
    expect(numberWord(20)).toBe('twenty')
    expect(numberWord(21)).toBe('21')
  })
  it('headline', () => {
    expect(headline(0, 4)).toBe("Let's begin.")
    expect(headline(1, 4)).toBe('One down.')
    expect(headline(21, 30)).toBe('21 down.')
    expect(headline(4, 4)).toBe('The sun is up.')
    expect(headline(0, 0)).toBe('Add your first habit')
  })
})

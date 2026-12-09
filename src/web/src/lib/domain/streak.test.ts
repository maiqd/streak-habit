import { describe, expect, it } from 'vitest'
import vectors from '../../../test-vectors/streak.json'
import { canSpendFire, deriveHabit } from './streak'
import type { Entry, Subject } from './types'

const subj = (v: { type: string; goalHistory: unknown[]; createdAt: string }): Subject =>
  ({ id: 's', name: 'h', unit: null, sortOrder: 0, updatedAt: v.createdAt, deletedAt: null, ...v }) as Subject
const ents = (rows: { date: string; value: number | null; isFireFilled: boolean }[]): Entry[] =>
  rows.map((r, i) => ({ id: `e${i}`, subjectId: 's', createdAt: '', updatedAt: '', deletedAt: null, ...r }))
const d = (n: number) => `2026-12-${String(n).padStart(2, '0')}`
const check = { type: 'check', goalHistory: [], createdAt: '2026-12-01T12:00:00' }
const run = (a: number, b: number) => ents(Array.from({ length: b - a + 1 }, (_, i) => ({ date: d(a + i), value: 1, isFireFilled: false })))

describe('vectors', () => {
  for (const c of vectors) {
    it(c.name, () => {
      const h = deriveHabit(subj(c.subject), ents(c.entries), c.today)
      expect([h.streak, h.best, h.fires]).toEqual([c.expect.streak, c.expect.best, c.expect.fires])
      for (const [date, s] of Object.entries(c.expect.statuses)) expect(h.status(date), date).toBe(s)
    })
  }
})

describe('canSpendFire', () => {
  it('false before start', () => {
    const c = vectors.find((v) => v.name === 'before-start')!
    expect(canSpendFire(subj(c.subject), ents(c.entries), d(4), d(6))).toBe(false)
  })
  it('false when bank is 0', () => {
    expect(canSpendFire(subj(check), run(1, 3), d(4), d(5))).toBe(false)
  })
  it('true for yesterday with 2 banked fires', () => {
    expect(canSpendFire(subj(check), run(1, 10), d(11), d(12))).toBe(true)
  })
})

describe('intensity', () => {
  it('quantity is value / trailing 60-day max', () => {
    const e = ents([{ date: d(1), value: 3000, isFireFilled: false }, { date: d(9), value: 1500, isFireFilled: false }])
    const h = deriveHabit(subj({ ...check, type: 'quantity' }), e, d(9))
    expect(h.intensity(d(9))).toBe(0.5)
  })
})

import { describe, it, expect } from 'vitest'
import { toLocalDate, addDays, daysBetween, mondayOf } from './dates'

describe('dates', () => {
  it('toLocalDate uses local calendar date', () => {
    expect(toLocalDate(new Date(2026, 11, 9, 23, 59))).toBe('2026-12-09')
  })
  it('addDays crosses year and month boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })
  it('daysBetween is to - from', () => {
    expect(daysBetween('2026-12-01', '2026-12-09')).toBe(8)
    expect(daysBetween('2026-12-09', '2026-12-01')).toBe(-8)
  })
  it('mondayOf returns the Monday of the week', () => {
    expect(mondayOf('2026-12-09')).toBe('2026-12-07')
    expect(mondayOf('2026-12-13')).toBe('2026-12-07')
    expect(mondayOf('2026-12-07')).toBe('2026-12-07')
  })
})

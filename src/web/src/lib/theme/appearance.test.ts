import { describe, expect, it } from 'vitest'
import { effectiveAppearance, effectiveLayout, getLayout, getMix, LAYOUTS, pickDaily, setLayout, setMix } from './appearance'
import { setActiveTheme } from './registry'

const mem = (): Storage => {
  const m = new Map<string, string>()
  return { get length() { return m.size }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, getItem: (k) => m.get(k) ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, String(v)) }
}
const dates = Array.from({ length: 60 }, (_, i) => `2026-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`)

describe('pickDaily', () => {
  it('is stable for the same date and salt, and varies across dates', () => {
    const list = ['a', 'b', 'c', 'd', 'e']
    expect(pickDaily('2026-12-10', list, 'x')).toBe(pickDaily('2026-12-10', list, 'x'))
    expect(new Set(dates.map((d) => pickDaily(d, list, 'x'))).size).toBeGreaterThan(2)
  })
  it('a different salt gives an independent pick on at least one date', () => {
    const list = ['a', 'b', 'c', 'd', 'e']
    expect(dates.some((d) => pickDaily(d, list, 'theme') !== pickDaily(d, list, 'flame'))).toBe(true)
  })
})

describe('mix settings', () => {
  it('defaults to off with theme and fx rotation on', () => {
    expect(getMix(mem())).toEqual({ on: false, rotate: { theme: true, fx: true, layout: false } })
  })
  it('round-trips, and falls back to the default on corrupt or wrong-shaped data', () => {
    const s = mem()
    setMix(s, { on: true, rotate: { theme: false, fx: true, layout: false } })
    expect(getMix(s)).toEqual({ on: true, rotate: { theme: false, fx: true, layout: false } })
    s.setItem('streak.appearance', '{')
    expect(getMix(s).on).toBe(false)
    s.setItem('streak.appearance', JSON.stringify({ on: 'yes', rotate: 5 }))
    expect(getMix(s)).toEqual({ on: false, rotate: { theme: true, fx: true, layout: false } })
  })
})

describe('effectiveAppearance', () => {
  it('with the mix off returns the active theme and its own fx (defaults when it has none)', () => {
    const s = mem(); setActiveTheme(s, 'sunrise')
    const r = effectiveAppearance(s, '2026-12-10')
    expect(r.pack.id).toBe('sunrise')
    expect(r.fx).toEqual({ flame: 'flicker', tap: 'pop' })
    setActiveTheme(s, 'neon')
    expect(effectiveAppearance(s, '2026-12-10').fx).toEqual({ flame: 'hue', tap: 'rays' })
  })
  it('with the mix on, is stable within a day and varies across days', () => {
    const s = mem(); setMix(s, { on: true, rotate: { theme: true, fx: true, layout: false } })
    const a = effectiveAppearance(s, '2026-12-10'), b = effectiveAppearance(s, '2026-12-10')
    expect(b).toEqual(a)
    const all = dates.map((d) => effectiveAppearance(s, d))
    expect(new Set(all.map((x) => x.pack.id)).size).toBeGreaterThan(2)
    expect(new Set(all.map((x) => x.fx.flame)).size).toBeGreaterThan(2)
    expect(new Set(all.map((x) => x.fx.tap)).size).toBeGreaterThan(2)
  })
  it('rotate.theme off keeps the chosen theme but still rotates fx', () => {
    const s = mem(); setActiveTheme(s, 'sunrise'); setMix(s, { on: true, rotate: { theme: false, fx: true, layout: false } })
    const all = dates.map((d) => effectiveAppearance(s, d))
    expect(all.every((x) => x.pack.id === 'sunrise')).toBe(true)
    expect(new Set(all.map((x) => x.fx.tap)).size).toBeGreaterThan(2)
  })
  it('rotate.fx off keeps each theme its own fx', () => {
    const s = mem(); setMix(s, { on: true, rotate: { theme: true, fx: false, layout: false } })
    for (const d of dates) {
      const x = effectiveAppearance(s, d)
      expect(x.fx).toEqual({ flame: x.pack.fx?.flame ?? 'flicker', tap: x.pack.fx?.tap ?? 'pop' })
    }
  })
})

describe('layout', () => {
  it('defaults to sun-list, round-trips, and ignores an unknown stored value', () => {
    const s = mem()
    expect(getLayout(s)).toBe('sun-list')
    setLayout(s, 'tile-grid')
    expect(getLayout(s)).toBe('tile-grid')
    s.setItem('streak.layout', 'bogus')
    expect(getLayout(s)).toBe('sun-list')
  })
  it('an old stored mix without rotate.layout reads as layout rotation off', () => {
    const s = mem(); s.setItem('streak.appearance', JSON.stringify({ on: true, rotate: { theme: true, fx: false } }))
    expect(getMix(s)).toEqual({ on: true, rotate: { theme: true, fx: false, layout: false } })
  })
  it('effectiveLayout is the chosen layout unless the mix rotates layouts, then date-seeded and stable', () => {
    const s = mem(); setLayout(s, 'focus')
    expect(effectiveLayout(s, '2026-12-10')).toBe('focus')
    setMix(s, { on: true, rotate: { theme: true, fx: true, layout: false } })
    expect(effectiveLayout(s, '2026-12-10')).toBe('focus')
    setMix(s, { on: true, rotate: { theme: true, fx: true, layout: true } })
    expect(effectiveLayout(s, '2026-12-10')).toBe(effectiveLayout(s, '2026-12-10'))
    expect(new Set(dates.map((d) => effectiveLayout(s, d))).size).toBeGreaterThan(2)
    expect(LAYOUTS).toEqual(['sun-list', 'fire-list', 'tile-grid', 'focus', 'heat-rows'])
  })
})

import { describe, expect, it } from 'vitest'
import { effectiveAppearance, getMix, pickDaily, setMix } from './appearance'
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
    expect(getMix(mem())).toEqual({ on: false, rotate: { theme: true, fx: true } })
  })
  it('round-trips, and falls back to the default on corrupt or wrong-shaped data', () => {
    const s = mem()
    setMix(s, { on: true, rotate: { theme: false, fx: true } })
    expect(getMix(s)).toEqual({ on: true, rotate: { theme: false, fx: true } })
    s.setItem('streak.appearance', '{')
    expect(getMix(s).on).toBe(false)
    s.setItem('streak.appearance', JSON.stringify({ on: 'yes', rotate: 5 }))
    expect(getMix(s)).toEqual({ on: false, rotate: { theme: true, fx: true } })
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
    const s = mem(); setMix(s, { on: true, rotate: { theme: true, fx: true } })
    const a = effectiveAppearance(s, '2026-12-10'), b = effectiveAppearance(s, '2026-12-10')
    expect(b).toEqual(a)
    const all = dates.map((d) => effectiveAppearance(s, d))
    expect(new Set(all.map((x) => x.pack.id)).size).toBeGreaterThan(2)
    expect(new Set(all.map((x) => x.fx.flame)).size).toBeGreaterThan(2)
    expect(new Set(all.map((x) => x.fx.tap)).size).toBeGreaterThan(2)
  })
  it('rotate.theme off keeps the chosen theme but still rotates fx', () => {
    const s = mem(); setActiveTheme(s, 'sunrise'); setMix(s, { on: true, rotate: { theme: false, fx: true } })
    const all = dates.map((d) => effectiveAppearance(s, d))
    expect(all.every((x) => x.pack.id === 'sunrise')).toBe(true)
    expect(new Set(all.map((x) => x.fx.tap)).size).toBeGreaterThan(2)
  })
  it('rotate.fx off keeps each theme its own fx', () => {
    const s = mem(); setMix(s, { on: true, rotate: { theme: true, fx: false } })
    for (const d of dates) {
      const x = effectiveAppearance(s, d)
      expect(x.fx).toEqual({ flame: x.pack.fx?.flame ?? 'flicker', tap: x.pack.fx?.tap ?? 'pop' })
    }
  })
})

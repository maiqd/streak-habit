import { describe, expect, it } from 'vitest'
import { contrastIssues, contrastRatio } from './contrast'
import type { ThemeColors } from './types'

const goodLight: ThemeColors = {
  bg: ['#ffffff', '#f5f5f5'], panel: '#ffffff', text: '#111111', textMuted: '#555555',
  accent: '#1d4ed8', accentText: '#ffffff', ring: '#1d4ed8', track: '#e5e7eb',
}

describe('contrastRatio', () => {
  it('black on white is 21', () => expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5))
  it('#777777 on white is about 4.48', () => {
    const r = contrastRatio('#777777', '#ffffff')
    expect(r).toBeCloseTo(4.48, 2)
    expect(r).toBeLessThan(4.5)
  })
  it('throws TypeError on malformed input', () => expect(() => contrastRatio('#fff', '#000000')).toThrow(TypeError))
})

describe('contrastIssues', () => {
  it('is empty for a known-good palette', () => expect(contrastIssues(goodLight)).toEqual([]))
  it('names text on bg[1] for a failing one', () => {
    const issues = contrastIssues({ ...goodLight, bg: ['#ffffff', '#777777'], text: '#222222' })
    expect(issues.map((i) => i.pair)).toContain('text on bg[1]')
    const i = issues.find((x) => x.pair === 'text on bg[1]')!
    expect(i.required).toBe(4.5)
    expect(i.ratio).toBeLessThan(4.5)
  })
  it('does not check risk when it is undefined', () => {
    expect(contrastIssues(goodLight).map((i) => i.pair).some((p) => p.startsWith('risk'))).toBe(false)
  })
  it('flags risk on panel at 3:1', () => {
    const i = contrastIssues({ ...goodLight, risk: goodLight.panel }).find((x) => x.pair === 'risk on panel')!
    expect(i.required).toBe(3)
  })
  it('checks panel, accentText on accent, accent on track', () => {
    const pairs = contrastIssues({ ...goodLight, panel: '#1d4ed8', accentText: '#1d4ed9', track: '#1d4ed8' }).map((i) => i.pair)
    expect(pairs).toEqual(expect.arrayContaining(['ring on panel', 'accentText on accent', 'accent on track']))
  })
})

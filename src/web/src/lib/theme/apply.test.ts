import { beforeEach, describe, expect, it } from 'vitest'
import { applyTheme, themeVars } from './apply'
import { builtInThemes } from './builtin'
import type { ThemePack } from './types'

const base = (): ThemePack => structuredClone(builtInThemes[1])

describe('themeVars', () => {
  it('defaults risk to accent and flame2 to a lightened accent, never undefined', () => {
    const p = base()
    delete p.tokens.light.risk; delete p.tokens.light.flame2
    const v = themeVars(p, 'light')
    expect(v['--risk']).toBe(p.tokens.light.accent)
    expect(v['--flame-2']).toBe(`color-mix(in srgb, ${p.tokens.light.accent} 60%, white)`)
    expect(Object.values(v).some((x) => x.includes('undefined'))).toBe(false)
  })
  it('passes flame2 and risk through verbatim', () => {
    const p = base()
    p.tokens.dark.flame2 = '#fde68a'; p.tokens.dark.risk = '#7fb3ff'
    const v = themeVars(p, 'dark')
    expect(v['--flame-2']).toBe('#fde68a')
    expect(v['--risk']).toBe('#7fb3ff')
  })

  it('says whether the theme is dark or light from its top colour, whichever scheme the phone is in', () => {
    const neon = builtInThemes.find((t) => t.id === 'neon')!
    const ink = builtInThemes.find((t) => t.id === 'ink')!
    expect(themeVars(neon, 'light')['--scheme']).toBe('dark')
    expect(themeVars(ink, 'dark')['--scheme']).toBe('light')
  })
})

describe('applyTheme', () => {
  beforeEach(() => { document.documentElement.removeAttribute('data-flame'); document.documentElement.removeAttribute('data-tap') })

  it('sets data-flame and data-tap from fx, then resets them for a pack without fx', () => {
    const root = document.documentElement
    const withFx = base(); withFx.fx = { flame: 'sparks', tap: 'rays' }
    applyTheme(root, withFx, 'light', localStorage)
    expect(root.dataset.flame).toBe('sparks')
    expect(root.dataset.tap).toBe('rays')
    applyTheme(root, base(), 'light', localStorage)
    expect(root.dataset.flame).toBe('flicker')
    expect(root.dataset.tap).toBe('pop')
  })
  it('persists --risk in both scheme maps for the pre-paint replay', () => {
    applyTheme(document.documentElement, base(), 'light', localStorage)
    const m = JSON.parse(localStorage.getItem('streak.theme.vars')!)
    expect(m.light['--risk']).toBeTruthy()
    expect(m.dark['--risk']).toBeTruthy()
  })
})

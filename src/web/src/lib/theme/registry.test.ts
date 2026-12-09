import { beforeEach, describe, expect, it } from 'vitest'
import { contrastIssues, contrastRatio } from './contrast'
import { builtInThemes } from './builtin'
import { applyTheme, themeVars } from './apply'
import { getActiveTheme, installTheme, listThemes, setActiveTheme, uninstallTheme } from './registry'

const mem = (): Storage => {
  const m = new Map<string, string>()
  return {
    get length() { return m.size }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => m.get(k) ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, String(v)),
  }
}
const pack = (over: any = {}): any => ({
  id: 'mine', name: 'Mine', version: '1.0.0', themeApi: 1, view: { id: 'sun-list' },
  tokens: { ...structuredClone(builtInThemes[0].tokens) }, ...over,
})
const install = (s: Storage, p: unknown) => installTheme(s, JSON.stringify(p))
let s: Storage
beforeEach(() => { s = mem() })

describe('registry', () => {
  it('has exactly the two built-ins in order', () => {
    expect(builtInThemes.map((p) => p.id)).toEqual(['dawn', 'high-contrast'])
  })
  it('getActiveTheme falls back to Dawn: nothing set', () => {
    expect(getActiveTheme(s).id).toBe('dawn')
  })
  it('getActiveTheme falls back to Dawn: active id uninstalled', () => {
    install(s, pack()); setActiveTheme(s, 'mine'); expect(getActiveTheme(s).id).toBe('mine')
    uninstallTheme(s, 'mine'); expect(getActiveTheme(s).id).toBe('dawn')
  })
  it('getActiveTheme falls back to Dawn: corrupt JSON', () => {
    s.setItem('streak.themes', '{nope'); s.setItem('streak.theme.active', 'mine')
    expect(getActiveTheme(s).id).toBe('dawn')
    expect(listThemes(s).map((p) => p.id)).toEqual(['dawn', 'high-contrast'])
  })
  it('installTheme stores a valid pack and lists it after built-ins', () => {
    const r = install(s, pack())
    expect(r.ok).toBe(true)
    expect(listThemes(s).map((p) => p.id)).toEqual(['dawn', 'high-contrast', 'mine'])
  })
  it('invalid pack returns errors and stores nothing', () => {
    const r = install(s, pack({ themeApi: 2 }))
    expect(r.ok).toBe(false)
    expect(s.getItem('streak.themes')).toBeNull()
  })
  it('rejects an id equal to a built-in', () => {
    const r = install(s, pack({ id: 'dawn' }))
    expect(r.ok).toBe(false)
    expect(s.getItem('streak.themes')).toBeNull()
  })
  it('rejects a pack whose assets.sun fails sanitizing, storing nothing (R42)', () => {
    const r = install(s, pack({ assets: { sun: '<svg xmlns="http://www.w3.org/2000/svg"><script>x</script></svg>' } }))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors.join()).toContain('assets.sun')
    expect(s.getItem('streak.themes')).toBeNull()
  })
  it('rejects any other asset key that fails sanitizing (R42)', () => {
    expect(install(s, pack({ assets: { flame: 'not svg' } })).ok).toBe(false)
  })
  it('uninstallTheme of a built-in is a no-op', () => {
    uninstallTheme(s, 'dawn'); uninstallTheme(s, 'high-contrast')
    expect(listThemes(s).map((p) => p.id)).toEqual(['dawn', 'high-contrast'])
  })
  it('built-ins satisfy contrastIssues in light and dark', () => {
    for (const p of builtInThemes) for (const m of ['light', 'dark'] as const) expect(contrastIssues(p.tokens[m])).toEqual([])
  })
  it('Dawn passes contrastIssues in both schemes', () => {
    expect(contrastIssues(builtInThemes[0].tokens.light)).toEqual([])
    expect(contrastIssues(builtInThemes[0].tokens.dark)).toEqual([])
  })
  it('High contrast text pairs are >= 7:1', () => {
    for (const m of ['light', 'dark'] as const) {
      const c = builtInThemes[1].tokens[m]
      for (const bg of [...c.bg, c.panel]) expect(contrastRatio(c.text, bg)).toBeGreaterThanOrEqual(7)
    }
  })
})

describe('themeVars / applyTheme', () => {
  it('themeVars maps tokens', () => {
    const p = builtInThemes[0]
    const v = themeVars(p, 'light')
    expect(v['--accent']).toBe(p.tokens.light.accent)
    expect(v['--bg-0']).toBe(p.tokens.light.bg[0])
    expect(v['--rise']).toBe(String(p.tokens.motion.rise))
    expect(themeVars(p, 'dark')['--accent']).toBe(p.tokens.dark.accent)
  })
  it('only emits as many bg stops as the pack has', () => {
    const p = pack(); p.tokens.light.bg = ['#ffffff']
    const v = themeVars(p, 'light')
    expect(v['--bg-0']).toBe('#ffffff'); expect(v['--bg-1']).toBeUndefined()
  })
  it('applyTheme sets style vars and stores the map', () => {
    const root = document.createElement('div')
    applyTheme(root, builtInThemes[1], 'dark', s)
    expect(root.style.getPropertyValue('--accent')).toBe(builtInThemes[1].tokens.dark.accent)
    expect(JSON.parse(s.getItem('streak.theme.vars')!)['--accent']).toBe(builtInThemes[1].tokens.dark.accent)
  })
})

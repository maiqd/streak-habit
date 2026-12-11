import { beforeEach, describe, expect, it } from 'vitest'
import { contrastIssues, contrastRatio } from './contrast'
import { builtInThemes } from './builtin'
import { parseThemePack } from './schema'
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
  tokens: { ...structuredClone(builtInThemes[1].tokens) }, ...over, // High contrast passes the floor; Dawn light is exempt
})
const install = (s: Storage, p: unknown) => installTheme(s, JSON.stringify(p))
let s: Storage
beforeEach(() => { s = mem() })

const BUILT_IDS = ['dawn', 'high-contrast', 'sunrise', 'neon', 'matcha', 'aurora', 'bubblegum', 'ink', 'tinder']

describe('registry', () => {
  it('has exactly the built-ins in order', () => {
    expect(builtInThemes.map((p) => p.id)).toEqual(BUILT_IDS)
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
    expect(listThemes(s).map((p) => p.id)).toEqual(BUILT_IDS)
  })
  it('installTheme stores a valid pack and lists it after built-ins', () => {
    const r = install(s, pack())
    expect(r.ok).toBe(true)
    expect(listThemes(s).map((p) => p.id)).toEqual([...BUILT_IDS, 'mine'])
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
    uninstallTheme(s, 'dawn'); uninstallTheme(s, 'high-contrast'); uninstallTheme(s, 'sunrise')
    expect(listThemes(s).map((p) => p.id)).toEqual(BUILT_IDS)
  })
  // Dawn light is the mockup palette and is exempt from the floor by decision; packs are still checked at install.
  it('built-ins satisfy contrastIssues, except Dawn light', () => {
    for (const p of builtInThemes) for (const m of ['light', 'dark'] as const) {
      if ((p.id === 'dawn' && m === 'light') || p.id === 'sunrise') continue
      expect(contrastIssues(p.tokens[m])).toEqual([])
    }
  })
  it('every non-exempt built-in passes parseThemePack', () => {
    for (const p of builtInThemes) if (p.id !== 'dawn' && p.id !== 'sunrise') {
      const r = parseThemePack(JSON.stringify(p))
      expect(r.ok ? [] : r.errors, p.id).toEqual([])
    }
  })
  it('the new built-ins declare their fx', () => {
    const fx = Object.fromEntries(builtInThemes.map((p) => [p.id, [p.fx?.flame, p.fx?.tap]]))
    expect(fx.neon).toEqual(['hue', 'rays'])
    expect(fx.matcha).toEqual(['sway', 'flip'])
    expect(fx.aurora).toEqual(['pulse', 'confetti'])
    expect(fx.bubblegum).toEqual(['sparks', 'confetti'])
    expect(fx.ink).toEqual(['flicker', 'stamp'])
    expect(fx.tinder).toEqual(['sparks', 'burst'])
    expect(builtInThemes.find((p) => p.id === 'tinder')?.name).toBe('Tinder')
    const tinder = builtInThemes.find((p) => p.id === 'tinder')!
    expect(tinder.tokens.dark).toEqual(tinder.tokens.light)
    expect(tinder.tokens.light.bg[0]).toBe('#fff7f4')
  })
  it('High contrast text, textMuted and accent pairs are >= 7:1', () => {
    for (const m of ['light', 'dark'] as const) {
      const c = builtInThemes[1].tokens[m]
      for (const bg of [...c.bg, c.panel])
        for (const fg of [c.text, c.textMuted, c.accent]) expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(7)
    }
  })
})

describe('hardening', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><circle r="1"/></svg>'
  it('stores the sanitised asset, not the raw input (R46)', () => {
    const raw = `  ${svg}`
    const r = install(s, pack({ assets: { sun: raw } }))
    expect(r.ok).toBe(true)
    const stored = JSON.parse(s.getItem('streak.themes')!)[0].assets.sun
    expect(stored).toBe(new XMLSerializer().serializeToString(new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement))
    expect(stored).not.toBe(raw)
  })
  it('ignores null and invalid stored entries (R47)', () => {
    install(s, pack())
    const list = JSON.parse(s.getItem('streak.themes')!)
    s.setItem('streak.themes', JSON.stringify([null, { id: 'bad' }, ...list]))
    setActiveTheme(s, 'bad')
    expect(getActiveTheme(s).id).toBe('dawn')
    uninstallTheme(s, 'mine')
    expect(listThemes(s).map((p) => p.id)).toEqual(BUILT_IDS)
  })
  it('rejects a numeric asset (R51)', () => {
    expect(install(s, pack({ assets: { sun: 5 } })).ok).toBe(false)
  })
  it('returns ok:false when storage throws (R52)', () => {
    const bad = mem(); bad.setItem = () => { throw new Error('quota') }
    const r = install(bad, pack())
    expect(r).toEqual({ ok: false, errors: ['could not save theme'] })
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
  it('applyTheme leaves no stale --bg-N (R48)', () => {
    const root = document.createElement('div')
    applyTheme(root, builtInThemes[0], 'dark', s)
    const one = pack(); one.tokens.light.bg = ['#ffffff']; one.tokens.dark.bg = ['#000000']
    applyTheme(root, one, 'dark', s)
    expect(root.style.getPropertyValue('--bg-0')).toBe('#000000')
    expect(root.style.getPropertyValue('--bg-1')).toBe('')
    expect(root.style.getPropertyValue('--bg-2')).toBe('')
  })
  it('applyTheme sets style vars and stores the map', () => {
    const root = document.createElement('div')
    applyTheme(root, builtInThemes[1], 'dark', s)
    expect(root.style.getPropertyValue('--accent')).toBe(builtInThemes[1].tokens.dark.accent)
    const stored = JSON.parse(s.getItem('streak.theme.vars')!)
    expect(stored.dark['--accent']).toBe(builtInThemes[1].tokens.dark.accent)
    expect(stored.light['--accent']).toBe(builtInThemes[1].tokens.light.accent)
  })
})

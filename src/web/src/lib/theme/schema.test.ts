import { describe, expect, it } from 'vitest'
import { parseThemePack } from './schema'

const goodLight = {
  bg: ['#ffffff', '#f5f5f5'], panel: '#ffffff', text: '#111111', textMuted: '#555555',
  accent: '#1d4ed8', accentText: '#ffffff', ring: '#1d4ed8', track: '#e5e7eb',
}
const goodDark = {
  bg: ['#0f172a', '#111827'], panel: '#1e293b', text: '#f8fafc', textMuted: '#cbd5e1',
  accent: '#60a5fa', accentText: '#0f172a', ring: '#60a5fa', track: '#334155',
}
const pack = (): any => ({
  id: 'test', name: 'Test', version: '1.0.0', themeApi: 1, view: { id: 'sun-list' },
  tokens: {
    light: structuredClone(goodLight), dark: structuredClone(goodDark),
    font: { body: 'system-ui, sans-serif', display: 'Georgia, serif' },
    radius: { circle: '50%', panel: '16px' }, motion: { rise: 400, fill: 600 },
  },
})
const parse = (p: unknown) => parseThemePack(JSON.stringify(p))
const errs = (r: ReturnType<typeof parseThemePack>) => (r.ok ? [] : r.errors)

describe('parseThemePack', () => {
  it('accepts a valid pack', () => {
    const r = parse(pack())
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.pack.id).toBe('test')
  })
  it('accepts fx, flame2 and risk', () => {
    const p = pack(); p.fx = { flame: 'sparks', tap: 'confetti' }
    p.tokens.light.risk = '#b91c1c'; p.tokens.dark.flame2 = '#fde68a'
    expect(parse(p).ok).toBe(true)
  })
  it('rejects an unknown flame', () => {
    const p = pack(); p.fx = { flame: 'inferno' }
    expect(errs(parse(p)).join('\n')).toMatch(/fx\.flame/)
  })
  it('rejects a non-string tap', () => {
    const p = pack(); p.fx = { tap: 5 }
    expect(errs(parse(p)).join('\n')).toMatch(/fx\.tap/)
  })
  it('rejects a flame containing CSS', () => {
    const p = pack(); p.fx = { flame: 'pop; x' }
    expect(parse(p).ok).toBe(false)
  })
  it('rejects a non-object fx', () => {
    const p = pack(); p.fx = 'sparks'
    expect(errs(parse(p)).join('\n')).toMatch(/fx must be an object/)
  })
  it('rejects a malformed risk colour', () => {
    const p = pack(); p.tokens.light.risk = 'red'
    expect(errs(parse(p)).join('\n')).toMatch(/tokens\.light\.risk/)
  })
  it('rejects a risk with low contrast and names the pair', () => {
    const p = pack(); p.tokens.light.risk = '#f5f5f5'
    expect(errs(parse(p)).join('\n')).toMatch(/risk on bg\[0\]/)
  })
  it('rejects 200001-byte input', () => {
    const r = parseThemePack(' '.repeat(200001))
    expect(r.ok).toBe(false)
  })
  it('accepts exactly 200000 bytes of valid JSON (limit is inclusive)', () => {
    const text = JSON.stringify(pack()) + ' '.repeat(200000 - JSON.stringify(pack()).length)
    expect(parseThemePack(text).ok).toBe(true)
  })
  it('rejects multibyte input under 200000 chars but over 200000 bytes', () => {
    const text = JSON.stringify({ ...pack(), name: 'é'.repeat(100000) })
    expect(text.length).toBeLessThan(200000)
    expect(new TextEncoder().encode(text).byteLength).toBeGreaterThan(200000)
    expect(parseThemePack(text).ok).toBe(false)
  })
  it('rejects invalid JSON', () => expect(parseThemePack('{').ok).toBe(false))
  it('rejects themeApi 2', () => expect(parse({ ...pack(), themeApi: 2 }).ok).toBe(false))
  it('rejects themeApi "1" (string)', () => expect(parse({ ...pack(), themeApi: '1' }).ok).toBe(false))
  it('rejects a missing tokens.dark', () => {
    const p = pack(); delete p.tokens.dark
    expect(parse(p).ok).toBe(false)
  })
  it('rejects #fff', () => {
    const p = pack(); p.tokens.light.text = '#fff'
    expect(parse(p).ok).toBe(false)
  })
  it('rejects rgb(0,0,0)', () => {
    const p = pack(); p.tokens.dark.accent = 'rgb(0,0,0)'
    expect(parse(p).ok).toBe(false)
  })
  it('rejects an unknown view.id', () => expect(parse({ ...pack(), view: { id: 'grid' } }).ok).toBe(false))
  it('rejects a low-contrast pack and names the pair', () => {
    const p = pack(); p.tokens.light.bg = ['#ffffff', '#777777']; p.tokens.light.text = '#222222'
    const r = parse(p)
    expect(r.ok).toBe(false)
    expect(errs(r).join('\n')).toMatch(/text on bg\[1\]/)
  })
  it('reports contrast failures for dark too, and collects several errors', () => {
    const p = pack(); p.tokens.light.text = '#fafafa'; p.tokens.dark.ring = '#1e293b'
    const e = errs(parse(p)).join('\n')
    expect(e).toMatch(/text on bg\[0\]/)
    expect(e).toMatch(/ring on panel/)
  })
  it('rejects bg: [] and 4 stops', () => {
    const a = pack(); a.tokens.light.bg = []
    const b = pack(); b.tokens.dark.bg = ['#000000', '#000000', '#000000', '#000000']
    expect(parse(a).ok).toBe(false)
    expect(parse(b).ok).toBe(false)
  })
  it('accepts 1 and 3 bg stops', () => {
    const p = pack(); p.tokens.light.bg = ['#ffffff']; p.tokens.dark.bg = ['#0f172a', '#0f172a', '#111827']
    expect(parse(p).ok).toBe(true)
  })
  it('rejects a font stack containing url(', () => {
    const p = pack(); p.tokens.font.body = 'url(https://evil.example/f.woff)'
    expect(parse(p).ok).toBe(false)
  })
  it('rejects other forbidden font characters', () => {
    for (const bad of ['a; b', '@import x', 'a{b', 'a}b', '<a>']) {
      const p = pack(); p.tokens.font.display = bad
      expect(parse(p).ok).toBe(false)
    }
  })
  it('rejects a radius containing ;', () => {
    const p = pack(); p.tokens.radius.circle = '50%; x'
    expect(parse(p).ok).toBe(false)
  })
  it('rejects a value containing a backslash (CSS escape)', () => {
    const p = pack(); p.tokens.font.body = '\\75rl(x)'
    expect(parse(p).ok).toBe(false)
  })
  it('rejects an infinite motion duration', () => {
    const text = JSON.stringify(pack()).replace('"rise":400', '"rise":1e999')
    expect(text).toContain('1e999')
    expect(parseThemePack(text).ok).toBe(false)
  })
  it('rejects motion durations outside 0 to 5000 ms', () => {
    const a = pack(); a.tokens.motion.fill = 6000
    const b = pack(); b.tokens.motion.rise = -1
    expect(parse(a).ok).toBe(false)
    expect(parse(b).ok).toBe(false)
    const c = pack(); c.tokens.motion.rise = 0; c.tokens.motion.fill = 5000
    expect(parse(c).ok).toBe(true)
  })
})

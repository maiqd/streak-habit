import { contrastIssues, HEX } from './contrast'
import { FLAMES, TAPS } from './types'
import type { ThemeColors, ThemePack } from './types'

const MAX_BYTES = 200000
const BAD_CSS = /url\(|@import|[;{}<>\\]/
const OPTIONAL_COLOR_KEYS = ['flame2', 'risk'] as const
const COLOR_KEYS = ['panel', 'text', 'textMuted', 'accent', 'accentText', 'ring', 'track'] as const

const isObj = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null && !Array.isArray(v)

function colorErrors(name: string, c: unknown): string[] {
  if (!isObj(c)) return [`tokens.${name} missing`]
  const e: string[] = []
  const bg = c.bg
  if (!Array.isArray(bg) || bg.length < 1 || bg.length > 3) e.push(`tokens.${name}.bg must be 1-3 colours`)
  else bg.forEach((b, i) => { if (typeof b !== 'string' || !HEX.test(b)) e.push(`tokens.${name}.bg[${i}] must be #rrggbb`) })
  for (const k of COLOR_KEYS) if (typeof c[k] !== 'string' || !HEX.test(c[k])) e.push(`tokens.${name}.${k} must be #rrggbb`)
  for (const k of OPTIONAL_COLOR_KEYS) if (c[k] !== undefined && (typeof c[k] !== 'string' || !HEX.test(c[k]))) e.push(`tokens.${name}.${k} must be #rrggbb`)
  return e
}

export function parseThemePack(text: string): { ok: true; pack: ThemePack } | { ok: false; errors: string[] } {
  const fail = (...errors: string[]) => ({ ok: false as const, errors })
  if (new TextEncoder().encode(text).byteLength > MAX_BYTES) return fail('pack exceeds 200000 bytes')
  let p: any
  try { p = JSON.parse(text) } catch { return fail('invalid JSON') }
  if (!isObj(p)) return fail('pack must be an object')
  const errors: string[] = []
  if (p.themeApi !== 1) errors.push('themeApi must be 1')
  for (const k of ['id', 'name', 'version']) if (typeof p[k] !== 'string' || !p[k]) errors.push(`${k} must be a non-empty string`)
  if (!isObj(p.view) || p.view.id !== 'sun-list') errors.push("view.id must be 'sun-list'")
  if (p.fx !== undefined) {
    if (!isObj(p.fx)) errors.push('fx must be an object')
    else {
      if (p.fx.flame !== undefined && !(FLAMES as readonly unknown[]).includes(p.fx.flame)) errors.push(`fx.flame must be one of ${FLAMES.join(', ')}`)
      if (p.fx.tap !== undefined && !(TAPS as readonly unknown[]).includes(p.fx.tap)) errors.push(`fx.tap must be one of ${TAPS.join(', ')}`)
    }
  }
  const t = p.tokens
  if (!isObj(t)) return fail(...errors, 'tokens missing')
  const modes = (['light', 'dark'] as const).map((m) => ({ m, errs: colorErrors(m, t[m]) }))
  for (const { errs } of modes) errors.push(...errs)
  for (const f of ['body', 'display'])
    if (!isObj(t.font) || typeof t.font[f] !== 'string' || BAD_CSS.test(t.font[f])) errors.push(`tokens.font.${f} must be a plain font stack`)
  for (const r of ['circle', 'panel']) if (!isObj(t.radius) || typeof t.radius[r] !== 'string' || BAD_CSS.test(t.radius[r])) errors.push(`tokens.radius.${r} must be a plain CSS length`)
  for (const m of ['rise', 'fill']) if (!isObj(t.motion) || typeof t.motion[m] !== 'number' || !(t.motion[m] >= 0 && t.motion[m] <= 5000)) errors.push(`tokens.motion.${m} must be 0 to 5000 ms`)
  // Contrast math is only safe once the colours are well-formed.
  for (const { m, errs } of modes)
    if (!errs.length) for (const i of contrastIssues(t[m] as ThemeColors))
      errors.push(`${m}: ${i.pair} contrast ${i.ratio.toFixed(2)} < ${i.required}`)
  return errors.length ? fail(...errors) : { ok: true, pack: p as ThemePack }
}

import type { LocalDate } from '../domain/types'
import { applyTheme } from './apply'
import { getActiveTheme, listThemes } from './registry'
import { FLAMES, TAPS, type Flame, type Tap, type ThemePack } from './types'

const KEY = 'streak.appearance'
export interface Mix { on: boolean; rotate: { theme: boolean; fx: boolean; layout: boolean } }
const DEFAULT: Mix = { on: false, rotate: { theme: true, fx: true, layout: false } }
export const LAYOUTS = ['sun-list', 'fire-list', 'tile-grid', 'focus', 'heat-rows'] as const
export type Layout = (typeof LAYOUTS)[number]
const LAYOUT_KEY = 'streak.layout'

export function getMix(storage: Storage): Mix {
  try {
    const v = JSON.parse(storage.getItem(KEY) ?? 'null')
    if (typeof v?.on === 'boolean' && typeof v.rotate?.theme === 'boolean' && typeof v.rotate?.fx === 'boolean') return { on: v.on, rotate: { theme: v.rotate.theme, fx: v.rotate.fx, layout: v.rotate.layout === true } }
  } catch { /* corrupt: fall through to the default */ }
  return structuredClone(DEFAULT)
}
export const setMix = (storage: Storage, mix: Mix): void => storage.setItem(KEY, JSON.stringify(mix))

export function getLayout(storage: Storage): Layout {
  try { const v = storage.getItem(LAYOUT_KEY); return (LAYOUTS as readonly string[]).includes(v ?? '') ? (v as Layout) : 'sun-list' } catch { return 'sun-list' }
}
export const setLayout = (storage: Storage, layout: Layout): void => storage.setItem(LAYOUT_KEY, layout)

// The evening streak warning on the Sun list; on unless the user turned it off.
export const getWarn = (storage: Storage): boolean => { try { return storage.getItem('streak.riskHint') !== '0' } catch { return true } }
export const setWarn = (storage: Storage, on: boolean): void => storage.setItem('streak.riskHint', on ? '1' : '0')

// shortcut: FNV-1a of "date|salt", fine for picking from a handful of options; use a seeded PRNG if fairness across many options matters.
export function pickDaily<T>(date: LocalDate, list: readonly T[], salt: string): T {
  let h = 0x811c9dc5
  for (const ch of `${date}|${salt}`) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0
  return list[h % list.length]
}

// What to show today: the chosen theme and its fx, or (mix on) the date-seeded picks. The pool is every listed theme, built-in and installed.
export function effectiveAppearance(storage: Storage, today: LocalDate): { pack: ThemePack; fx: { flame: Flame; tap: Tap } } {
  const mix = getMix(storage)
  const active = getActiveTheme(storage)
  const pack = mix.on && mix.rotate.theme ? pickDaily(today, listThemes(storage), 'theme') : active
  const fx = mix.on && mix.rotate.fx
    ? { flame: pickDaily(today, FLAMES, 'flame'), tap: pickDaily(today, TAPS, 'tap') }
    : { flame: pack.fx?.flame ?? 'flicker', tap: pack.fx?.tap ?? 'pop' }
  return { pack, fx }
}

export function effectiveLayout(storage: Storage, today: LocalDate): Layout {
  const mix = getMix(storage)
  return mix.on && mix.rotate.layout ? pickDaily(today, LAYOUTS, 'layout') : getLayout(storage)
}

export function paintAppearance(root: HTMLElement, storage: Storage, scheme: 'light' | 'dark', today: LocalDate): void {
  const { pack, fx } = effectiveAppearance(storage, today)
  applyTheme(root, { ...pack, fx }, scheme, storage)
}

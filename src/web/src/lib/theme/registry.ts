import { builtInThemes } from './builtin'
import { parseThemePack } from './schema'
import { sanitizeSvg } from './sanitize'
import type { ThemePack } from './types'

const THEMES = 'streak.themes'
const ACTIVE = 'streak.theme.active'
const isBuiltIn = (id: string) => builtInThemes.some((p) => p.id === id)

function installed(storage: Storage): ThemePack[] {
  try {
    const v = JSON.parse(storage.getItem(THEMES) ?? '[]')
    return Array.isArray(v) ? v : []
  } catch { return [] }
}

export const listThemes = (storage: Storage): ThemePack[] => [...builtInThemes, ...installed(storage)]

export function installTheme(storage: Storage, text: string): { ok: true; pack: ThemePack } | { ok: false; errors: string[] } {
  const r = parseThemePack(text)
  if (!r.ok) return r
  const fail = (...errors: string[]) => ({ ok: false as const, errors })
  if (isBuiltIn(r.pack.id)) return fail(`id '${r.pack.id}' is reserved by a built-in theme`)
  // parseThemePack does not look at assets, so this is the only place they are checked.
  const bad = Object.entries(r.pack.assets ?? {}).filter(([, svg]) => typeof svg !== 'string' || sanitizeSvg(svg) === null)
  if (bad.length) return fail(...bad.map(([k]) => `assets.${k} is not a safe SVG`))
  storage.setItem(THEMES, JSON.stringify([...installed(storage).filter((p) => p.id !== r.pack.id), r.pack]))
  return r
}

export function uninstallTheme(storage: Storage, id: string): void {
  if (isBuiltIn(id)) return
  storage.setItem(THEMES, JSON.stringify(installed(storage).filter((p) => p.id !== id)))
}

export function getActiveTheme(storage: Storage): ThemePack {
  try {
    const id = storage.getItem(ACTIVE)
    return listThemes(storage).find((p) => p.id === id) ?? builtInThemes[0]
  } catch { return builtInThemes[0] }
}

export const setActiveTheme = (storage: Storage, id: string): void => storage.setItem(ACTIVE, id)

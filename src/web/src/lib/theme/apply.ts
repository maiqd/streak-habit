import type { ThemePack } from './types'

export function themeVars(pack: ThemePack, scheme: 'light' | 'dark'): Record<string, string> {
  const c = pack.tokens[scheme]
  const v: Record<string, string> = {}
  c.bg.forEach((b, i) => { v[`--bg-${i}`] = b })
  Object.assign(v, {
    '--panel': c.panel, '--text': c.text, '--text-muted': c.textMuted, '--accent': c.accent,
    '--accent-text': c.accentText, '--ring': c.ring, '--track': c.track,
    '--radius-circle': pack.tokens.radius.circle, '--radius-panel': pack.tokens.radius.panel,
    '--font-body': pack.tokens.font.body, '--font-display': pack.tokens.font.display,
    '--rise': String(pack.tokens.motion.rise), '--fill': String(pack.tokens.motion.fill),
  })
  return v
}

// The stored map is for this scheme only; index.html replays it before first paint.
export function applyTheme(root: HTMLElement, pack: ThemePack, scheme: 'light' | 'dark', storage: Storage): void {
  const v = themeVars(pack, scheme)
  for (const [k, val] of Object.entries(v)) root.style.setProperty(k, val)
  storage.setItem('streak.theme.vars', JSON.stringify(v))
}

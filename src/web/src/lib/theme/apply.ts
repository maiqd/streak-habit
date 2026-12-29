import { contrastRatio } from './contrast'
import type { ThemePack } from './types'

export function themeVars(pack: ThemePack, scheme: 'light' | 'dark'): Record<string, string> {
  const c = pack.tokens[scheme]
  const v: Record<string, string> = {}
  c.bg.forEach((b, i) => { v[`--bg-${i}`] = b })
  Object.assign(v, {
    // Dark or light as the theme looks, not as the phone is set: iOS draws the status bar and native controls from it.
    '--scheme': contrastRatio(c.bg[0], '#ffffff') > contrastRatio(c.bg[0], '#000000') ? 'dark' : 'light',
    '--panel': c.panel, '--text': c.text, '--text-muted': c.textMuted, '--accent': c.accent,
    '--accent-text': c.accentText, '--ring': c.ring, '--track': c.track,
    '--flame-2': c.flame2 ?? `color-mix(in srgb, ${c.accent} 60%, white)`, '--risk': c.risk ?? c.accent,
    '--radius-circle': pack.tokens.radius.circle, '--radius-panel': pack.tokens.radius.panel,
    '--font-body': pack.tokens.font.body, '--font-display': pack.tokens.font.display,
    '--rise': String(pack.tokens.motion.rise), '--fill': String(pack.tokens.motion.fill),
  })
  return v
}

// Both scheme maps are stored so index.html can pick one with matchMedia before first paint.
const BG_KEYS = ['--bg-0', '--bg-1', '--bg-2']

export function applyTheme(root: HTMLElement, pack: ThemePack, scheme: 'light' | 'dark', storage: Storage): void {
  const v = themeVars(pack, scheme)
  for (const k of BG_KEYS) root.style.removeProperty(k)
  for (const [k, val] of Object.entries(v)) root.style.setProperty(k, val)
  root.dataset.flame = pack.fx?.flame ?? 'flicker'
  root.dataset.tap = pack.fx?.tap ?? 'pop'
  // The status bar / Dynamic Island area takes this colour, so it must follow the theme.
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', v['--bg-0'])
  storage.setItem('streak.theme.vars', JSON.stringify({ light: themeVars(pack, 'light'), dark: themeVars(pack, 'dark') }))
}

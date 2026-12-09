import type { ThemePack } from './types'

const font = { body: "'Instrument Sans', system-ui, sans-serif", display: "'Instrument Serif', Georgia, serif" }
const radius = { circle: '50%', panel: '26px' }
const motion = { rise: 400, fill: 600 }
const view = { id: 'sun-list' as const }

export const builtInThemes: ThemePack[] = [
  {
    id: 'dawn', name: 'Dawn', version: '1.0.0', themeApi: 1, view,
    tokens: {
      light: { bg: ['#cfdcff', '#e6ebff', '#fff1e6'], panel: '#ffffff', text: '#1b2142', textMuted: '#4a5380', accent: '#c2410c', accentText: '#ffffff', ring: '#c2410c', track: '#f1e4d8' },
      dark: { bg: ['#0e0b09', '#1a1410'], panel: '#241b15', text: '#f5ece4', textMuted: '#c9b8aa', accent: '#ff7a45', accentText: '#1a0f08', ring: '#ff7a45', track: '#3a2d24' },
      font, radius, motion,
    },
  },
  {
    id: 'high-contrast', name: 'High contrast', version: '1.0.0', themeApi: 1, view,
    tokens: {
      light: { bg: ['#ffffff'], panel: '#ffffff', text: '#000000', textMuted: '#1f1f1f', accent: '#a32e00', accentText: '#ffffff', ring: '#000000', track: '#e0e0e0' },
      dark: { bg: ['#000000'], panel: '#0a0a0a', text: '#ffffff', textMuted: '#e6e6e6', accent: '#ffb000', accentText: '#000000', ring: '#ffffff', track: '#333333' },
      font: { body: 'system-ui, sans-serif', display: 'system-ui, sans-serif' }, radius, motion,
    },
  },
]

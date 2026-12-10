import type { ThemePack } from './types'

const font = { body: "'Instrument Sans', system-ui, sans-serif", display: "'Instrument Serif', Georgia, serif" }
const radius = { circle: '50%', panel: '26px' }
const motion = { rise: 400, fill: 600 }
const view = { id: 'sun-list' as const }

export const builtInThemes: ThemePack[] = [
  {
    id: 'dawn', name: 'Dawn', version: '1.0.0', themeApi: 1, view,
    tokens: {
      // Light values are the Dawn mockup's colours. The translucent layers are resolved to opaque: panel is white at 55%
      // over the sky, ring is navy at 28%, track is navy at 8%. This palette is exempt from the contrast floor (see the spec).
      light: { bg: ['#cfdcff', '#e6ebff', '#fff1e6'], panel: '#f7f7fc', text: '#1b2142', textMuted: '#667099', accent: '#ff7a45', accentText: '#ffffff', ring: '#9da8ca', track: '#e2e5ee' },
      // Dusk: the mockup's sky (blue to peach) turned to night, same accent.
      dark: { bg: ['#141a3a', '#241f4a', '#4a2f45'], panel: '#262a52', text: '#f3eefc', textMuted: '#b4b3d8', accent: '#ff7a45', accentText: '#1a0f08', ring: '#8f93c4', track: '#3a3f6e' },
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
  {
    // The dawn-v3 mockup palette exactly, in both schemes (the mockup has no dark variant). Exempt from the contrast floor, like Dawn light.
    id: 'sunrise', name: 'Sunrise', version: '1.0.0', themeApi: 1, view,
    tokens: {
      light: { bg: ['#cfdcff', '#e6ebff', '#fff1e6'], panel: '#f7f7fc', text: '#1b2142', textMuted: '#667099', accent: '#ff7a45', accentText: '#ffffff', ring: '#9da8ca', track: '#e2e5ee' },
      dark: { bg: ['#cfdcff', '#e6ebff', '#fff1e6'], panel: '#f7f7fc', text: '#1b2142', textMuted: '#667099', accent: '#ff7a45', accentText: '#ffffff', ring: '#9da8ca', track: '#e2e5ee' },
      font, radius, motion,
    },
  },
]

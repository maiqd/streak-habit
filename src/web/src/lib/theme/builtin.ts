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
      light: { bg: ['#cfdcff', '#e6ebff', '#fff1e6'], panel: '#f7f7fc', text: '#1b2142', textMuted: '#667099', accent: '#ff7a45', accentText: '#ffffff', ring: '#9da8ca', track: '#e2e5ee', flame2: '#ffd36b', risk: '#b8431a' },
      // Dusk: the mockup's sky (blue to peach) turned to night, same accent.
      dark: { bg: ['#141a3a', '#241f4a', '#4a2f45'], panel: '#262a52', text: '#f3eefc', textMuted: '#b4b3d8', accent: '#ff7a45', accentText: '#1a0f08', ring: '#8f93c4', track: '#3a3f6e', flame2: '#ffd36b', risk: '#ff8f6b' },
      font, radius, motion,
    },
  },
  {
    id: 'high-contrast', name: 'High contrast', version: '1.0.0', themeApi: 1, view,
    tokens: {
      light: { bg: ['#ffffff'], panel: '#ffffff', text: '#000000', textMuted: '#1f1f1f', accent: '#a32e00', accentText: '#ffffff', ring: '#000000', track: '#e0e0e0', flame2: '#ffb000', risk: '#0b3d91' },
      dark: { bg: ['#000000'], panel: '#0a0a0a', text: '#ffffff', textMuted: '#e6e6e6', accent: '#ffb000', accentText: '#000000', ring: '#ffffff', track: '#333333', flame2: '#ffb000', risk: '#7fb3ff' },
      font: { body: 'system-ui, sans-serif', display: 'system-ui, sans-serif' }, radius, motion,
    },
  },
  {
    // The dawn-v3 mockup palette exactly, in both schemes (the mockup has no dark variant). Exempt from the contrast floor, like Dawn light.
    id: 'sunrise', name: 'Sunrise', version: '1.0.0', themeApi: 1, view,
    tokens: {
      light: { bg: ['#cfdcff', '#e6ebff', '#fff1e6'], panel: '#f7f7fc', text: '#1b2142', textMuted: '#667099', accent: '#ff7a45', accentText: '#ffffff', ring: '#9da8ca', track: '#e2e5ee', flame2: '#ffd36b', risk: '#b8431a' },
      dark: { bg: ['#cfdcff', '#e6ebff', '#fff1e6'], panel: '#f7f7fc', text: '#1b2142', textMuted: '#667099', accent: '#ff7a45', accentText: '#ffffff', ring: '#9da8ca', track: '#e2e5ee', flame2: '#ffd36b', risk: '#b8431a' },
      font, radius, motion,
    },
  },
  {
    // Single-scheme palette (like Sunrise): light and dark are the same.
    id: 'neon', name: 'Neon', version: '1.0.0', themeApi: 1, view,
    fx: { flame: 'hue', tap: 'rays' },
    tokens: {
      light: { bg: ['#0a0014', '#1a0536', '#001a33'], panel: '#170a2b', text: '#f4f0ff', textMuted: '#a999d1', accent: '#00f5d4', accentText: '#05101a', ring: '#735cae', track: '#2a1650', flame2: '#f15bb5', risk: '#fee440' },
      dark: { bg: ['#0a0014', '#1a0536', '#001a33'], panel: '#170a2b', text: '#f4f0ff', textMuted: '#a999d1', accent: '#00f5d4', accentText: '#05101a', ring: '#735cae', track: '#2a1650', flame2: '#f15bb5', risk: '#fee440' },
      font: { body: 'system-ui, sans-serif', display: "'Syne', system-ui, sans-serif" }, radius, motion,
    },
  },
  {
    // Single-scheme palette (like Sunrise): light and dark are the same.
    id: 'matcha', name: 'Matcha', version: '1.0.0', themeApi: 1, view,
    fx: { flame: 'sway', tap: 'flip' },
    tokens: {
      light: { bg: ['#dfe9c9', '#eef3dd', '#faf6e6'], panel: '#fbfaf0', text: '#24331a', textMuted: '#5d6950', accent: '#4f7a28', accentText: '#ffffff', ring: '#7a8568', track: '#e1e8cf', flame2: '#e9c46a', risk: '#b5532f' },
      dark: { bg: ['#dfe9c9', '#eef3dd', '#faf6e6'], panel: '#fbfaf0', text: '#24331a', textMuted: '#5d6950', accent: '#4f7a28', accentText: '#ffffff', ring: '#7a8568', track: '#e1e8cf', flame2: '#e9c46a', risk: '#b5532f' },
      font: { body: 'system-ui, sans-serif', display: "'Young Serif', Georgia, serif" }, radius, motion,
    },
  },
  {
    // Single-scheme palette (like Sunrise): light and dark are the same.
    id: 'aurora', name: 'Aurora', version: '1.0.0', themeApi: 1, view,
    fx: { flame: 'pulse', tap: 'confetti' },
    tokens: {
      light: { bg: ['#04141f', '#0b2a3a', '#2b1650'], panel: '#0e2433', text: '#e6fbff', textMuted: '#8fb8c7', accent: '#7cf2c1', accentText: '#03140e', ring: '#4c7787', track: '#17384a', flame2: '#c4a1ff', risk: '#ff8fa3' },
      dark: { bg: ['#04141f', '#0b2a3a', '#2b1650'], panel: '#0e2433', text: '#e6fbff', textMuted: '#8fb8c7', accent: '#7cf2c1', accentText: '#03140e', ring: '#4c7787', track: '#17384a', flame2: '#c4a1ff', risk: '#ff8fa3' },
      font: { body: 'system-ui, sans-serif', display: "'Unbounded', system-ui, sans-serif" }, radius, motion,
    },
  },
  {
    // Single-scheme palette (like Sunrise): light and dark are the same.
    id: 'bubblegum', name: 'Bubblegum', version: '1.0.0', themeApi: 1, view,
    fx: { flame: 'sparks', tap: 'confetti' },
    tokens: {
      light: { bg: ['#ffd1e8', '#ffe6f3', '#d9f7f3'], panel: '#fff5fa', text: '#4a1536', textMuted: '#8c4d71', accent: '#d0337e', accentText: '#ffffff', ring: '#9f708a', track: '#f6d6e6', flame2: '#ffe14d', risk: '#2a49c9' },
      dark: { bg: ['#ffd1e8', '#ffe6f3', '#d9f7f3'], panel: '#fff5fa', text: '#4a1536', textMuted: '#8c4d71', accent: '#d0337e', accentText: '#ffffff', ring: '#9f708a', track: '#f6d6e6', flame2: '#ffe14d', risk: '#2a49c9' },
      font: { body: 'system-ui, sans-serif', display: "'Shrikhand', Georgia, serif" }, radius, motion,
    },
  },
  {
    // Single-scheme palette (like Sunrise): light and dark are the same.
    id: 'ink', name: 'Ink', version: '1.0.0', themeApi: 1, view,
    fx: { flame: 'flicker', tap: 'stamp' },
    tokens: {
      light: { bg: ['#f1efe8', '#f1efe8', '#f1efe8'], panel: '#ffffff', text: '#111111', textMuted: '#555555', accent: '#e11d1d', accentText: '#ffffff', ring: '#111111', track: '#ddd9cc', flame2: '#111111', risk: '#1d4ed8' },
      dark: { bg: ['#f1efe8', '#f1efe8', '#f1efe8'], panel: '#ffffff', text: '#111111', textMuted: '#555555', accent: '#e11d1d', accentText: '#ffffff', ring: '#111111', track: '#ddd9cc', flame2: '#111111', risk: '#1d4ed8' },
      font: { body: 'system-ui, sans-serif', display: "'Playfair Display', Georgia, serif" }, radius, motion,
    },
  },
  {
    // Single-scheme palette (like Sunrise): the light Tinder look in both schemes, so a dark system still shows it.
    id: 'tinder', name: 'Tinder', version: '1.0.0', themeApi: 1, view,
    fx: { flame: 'sparks', tap: 'burst' },
    tokens: {
      light: { bg: ['#fff7f4', '#ffe8e0', '#ffd4c8'], panel: '#ffffff', text: '#2a1418', textMuted: '#6e454c', accent: '#c4184a', accentText: '#ffffff', ring: '#9a4a58', track: '#f3ddd8', flame2: '#ff8a4c', risk: '#9a3412' },
      dark: { bg: ['#fff7f4', '#ffe8e0', '#ffd4c8'], panel: '#ffffff', text: '#2a1418', textMuted: '#6e454c', accent: '#c4184a', accentText: '#ffffff', ring: '#9a4a58', track: '#f3ddd8', flame2: '#ff8a4c', risk: '#9a3412' },
      font: { body: "'Instrument Sans', system-ui, sans-serif", display: "'Instrument Serif', Georgia, serif" },
      radius: { circle: '50%', panel: '28px' },
      motion,
    },
  },
]

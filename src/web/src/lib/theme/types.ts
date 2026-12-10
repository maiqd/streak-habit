export const FLAMES = ['flicker', 'sway', 'sparks', 'pulse', 'hue'] as const
export const TAPS = ['pop', 'burst', 'stamp', 'confetti', 'rays', 'flip'] as const
export type Flame = (typeof FLAMES)[number]
export type Tap = (typeof TAPS)[number]
export interface ThemeColors { bg: string[] /* 1-3 gradient stops */; panel: string; text: string; textMuted: string; accent: string; accentText: string; ring: string; track: string; flame2?: string; risk?: string }
export interface ThemePack {
  id: string; name: string; author?: string; version: string; themeApi: 1
  view: { id: 'sun-list'; options?: Record<string, unknown> }
  tokens: {
    light: ThemeColors; dark: ThemeColors
    font: { body: string; display: string }
    radius: { circle: string; panel: string }
    motion: { rise: number; fill: number }
  }
  fx?: { flame?: Flame; tap?: Tap }
  assets?: { sun?: string; flame?: string }
}
export interface ContrastIssue { pair: string; ratio: number; required: number }

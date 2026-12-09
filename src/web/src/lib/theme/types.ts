export interface ThemeColors { bg: string[] /* 1-3 gradient stops */; panel: string; text: string; textMuted: string; accent: string; accentText: string; ring: string; track: string }
export interface ThemePack {
  id: string; name: string; author?: string; version: string; themeApi: 1
  view: { id: 'sun-list'; options?: Record<string, unknown> }
  tokens: {
    light: ThemeColors; dark: ThemeColors
    font: { body: string; display: string }
    radius: { circle: string; panel: string }
    motion: { rise: number; fill: number }
  }
  assets?: { sun?: string; flame?: string }
}
export interface ContrastIssue { pair: string; ratio: number; required: number }

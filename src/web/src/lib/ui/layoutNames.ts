import type { Layout } from '../theme/appearance'

export const LAYOUT_NAMES: Record<Layout, string> = { 'sun-list': 'Sun list', 'fire-list': 'Fire hero', 'tile-grid': 'Tile grid', focus: 'Focus', 'heat-rows': 'Heat rows' }
export const LAYOUT_HINTS: Record<Layout, string> = {
  'sun-list': 'The rising sun and your list. The default.',
  'fire-list': 'A big flame and a count of streaks at risk.',
  'tile-grid': 'Two columns, one tile per habit.',
  focus: 'One habit at a time, big tap.',
  'heat-rows': 'Dense rows with a four-week heatmap.',
}

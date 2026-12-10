import type { ContrastIssue, ThemeColors } from './types'

export const HEX = /^#[0-9a-fA-F]{6}$/

function luminance(hex: string): number {
  if (!HEX.test(hex)) throw new TypeError(`bad colour: ${hex}`)
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

export function contrastIssues(c: ThemeColors): ContrastIssue[] {
  const out: ContrastIssue[] = []
  const check = (fg: string, bg: string, pair: string, required: number) => {
    const ratio = contrastRatio(c[fg as keyof ThemeColors] as string, bg)
    if (ratio < required) out.push({ pair, ratio, required })
  }
  const bgs: [string, string][] = [...c.bg.map((b, i): [string, string] => [`bg[${i}]`, b]), ['panel', c.panel]]
  for (const [name, bg] of bgs) {
    check('text', bg, `text on ${name}`, 4.5)
    check('textMuted', bg, `textMuted on ${name}`, 4.5)
    check('accent', bg, `accent on ${name}`, 3)
    check('ring', bg, `ring on ${name}`, 3)
    if (c.risk !== undefined) check('risk', bg, `risk on ${name}`, 3)
  }
  check('accentText', c.accent, 'accentText on accent', 4.5)
  check('accent', c.track, 'accent on track', 3)
  return out
}

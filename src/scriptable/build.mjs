// Builds streak-widget.js, the one file that people paste into Scriptable.
// Run `node src/scriptable/build.mjs` after changing widget.src.js or the app's built-in themes.
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { builtInThemes } from '../web/src/lib/theme/builtin.ts'
import { glyphs } from './glyphs.mjs'

const KEYS = ['text', 'textMuted', 'accent', 'accentText', 'ring', 'track', 'panel', 'risk']

const palette = (c) => `{ bg: ${JSON.stringify(c.bg)}, ${KEYS.map((k) => `${k}: "${c[k]}"`).join(', ')} }`

function theme({ id, tokens }) {
  const font = tokens.font.display
  const display = /Instrument/.test(font) ? 'instrument' : /Georgia/.test(font) ? 'georgia' : 'system'
  const light = palette(tokens.light)
  const dark = palette(tokens.dark)
  return [
    `  "${id}": {`,
    `    display: "${display}",`,
    `    light: ${light},`,
    ...(light === dark ? [] : [`    dark: ${dark},`]),
    '  },',
  ].join('\n')
}

const glyph = ([char, [advance, path]]) => `  ${JSON.stringify(char)}: [${advance}, "${path}"],`

export function build() {
  return readFileSync(new URL('widget.src.js', import.meta.url), 'utf8')
    .replace('/*GLYPHS*/', () => Object.entries(glyphs).map(glyph).join('\n'))
    .replace('/*THEMES*/', () => builtInThemes.map(theme).join('\n'))
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  writeFileSync(new URL('streak-widget.js', import.meta.url), build())
}

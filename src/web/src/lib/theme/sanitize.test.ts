import { describe, expect, it } from 'vitest'
import { sanitizeSvg } from './sanitize'

const wrap = (inner: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${inner}</svg>`

describe('sanitizeSvg', () => {
  it('passes a clean sun SVG', () => {
    const out = sanitizeSvg(wrap('<defs><radialGradient id="g"><stop offset="0" stop-color="#ffd29b"/></radialGradient></defs><circle cx="5" cy="5" r="4" fill="url(#g)" stroke-width="2"/>'))
    expect(out).toContain('<circle')
    expect(out).toContain('fill="url(#g)"')
    expect(out).toContain('stroke-width="2"')
  })
  it('accepts fill="url(#grad)"', () => {
    expect(sanitizeSvg(wrap('<circle r="1" fill="url(#grad)"/>'))).toContain('url(#grad)')
  })
  it.each([
    ['<script>', wrap('<script>alert(1)</script>')],
    ['onload', wrap('<circle onload="x" r="1"/>')],
    ['href javascript', wrap('<path href="javascript:x" d="M0 0"/>')],
    ['foreignObject', wrap('<foreignObject><div/></foreignObject>')],
    ['use', wrap('<use x="1"/>')],
    ['image', wrap('<image width="1"/>')],
    ['style', wrap('<style>*{}</style>')],
    ['external url()', wrap('<circle r="1" fill="url(https://x)"/>')],
    ['unclosed url(', wrap('<circle r="1" fill="url(https://x"/>')],
    ['css-escaped url', wrap('<circle r="1" fill="\\75rl(https://x)"/>')],
    ['url(#a) plus external token', wrap('<circle r="1" fill="url(#a) https://x"/>')],
    ['DOCTYPE', '<!DOCTYPE svg><svg xmlns="http://www.w3.org/2000/svg"/>'],
    ['internal ENTITY', '<!DOCTYPE svg [<!ENTITY e "x">]><svg xmlns="http://www.w3.org/2000/svg"><g id="&e;"/></svg>'],
    ['not svg', 'hello world'],
    ['non-svg root', '<div></div>'],
  ])('rejects %s', (_n, s) => {
    expect(sanitizeSvg(s)).toBeNull()
  })
})

const NS = 'http://www.w3.org/2000/svg'
const TAGS = new Set('svg g path circle ellipse rect line polyline polygon defs linearGradient radialGradient stop clipPath'.split(' '))
const ATTRS = new Set('d cx cy r x y width height points fill stroke opacity transform viewBox id offset stop-color clip-path gradientUnits xmlns'.split(' '))

function safeAttr(name: string, value: string): boolean {
  if (!ATTRS.has(name) && !name.startsWith('stroke-')) return false
  if (name === 'xmlns') return value === NS
  // After removing valid url(#id) refs, no url(, backslash (CSS escape) or colon (scheme) may remain.
  return !/[\\:]|url\(/i.test(value.replace(/url\(#[\w-]+\)/gi, ''))
}

function safeNode(el: Element): boolean {
  if (el.namespaceURI !== NS || !TAGS.has(el.localName)) return false
  for (const a of Array.from(el.attributes)) if (!safeAttr(a.name, a.value)) return false
  // Only elements and whitespace text; anything else (CDATA, PI) is rejected rather than dropped.
  for (const n of Array.from(el.childNodes)) {
    if (n.nodeType === 1) { if (!safeNode(n as Element)) return false }
    else if (!(n.nodeType === 3 && !n.textContent?.trim())) return false
  }
  return true
}

/** Returns the serialised SVG, or null if it is not a clean <svg> document. */
export function sanitizeSvg(svg: string): string | null {
  if (/<!(DOCTYPE|ENTITY)/i.test(svg)) return null
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const root = doc.documentElement
  if (!root || root.localName !== 'svg' || doc.getElementsByTagName('parsererror').length) return null
  return safeNode(root) ? new XMLSerializer().serializeToString(root) : null
}

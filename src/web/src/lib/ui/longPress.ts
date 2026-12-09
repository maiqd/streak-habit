// Svelte action: calls cb after a 500 ms press and swallows the click that follows,
// so a long-press never also fires the element's tap action.
export function longPress(node: HTMLElement, cb: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let fired = false
  const cancel = () => clearTimeout(timer)
  const down = () => {
    fired = false
    timer = setTimeout(() => { fired = true; cb() }, 500)
  }
  const click = (e: Event) => {
    if (!fired) return
    fired = false
    e.stopImmediatePropagation()
    e.preventDefault()
  }
  node.addEventListener('pointerdown', down)
  for (const t of ['pointerup', 'pointerleave', 'pointercancel']) node.addEventListener(t, cancel)
  node.addEventListener('click', click, true)
  return {
    update(next: () => void) { cb = next },
    destroy() {
      cancel()
      node.removeEventListener('pointerdown', down)
      for (const t of ['pointerup', 'pointerleave', 'pointercancel']) node.removeEventListener(t, cancel)
      node.removeEventListener('click', click, true)
    },
  }
}

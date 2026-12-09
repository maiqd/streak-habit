// Svelte action: calls cb after a 500 ms press and swallows the click that follows,
// so a long-press never also fires the element's tap action.
export function longPress(node: HTMLElement, cb: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let fired = false
  const cancel = () => clearTimeout(timer)
  // No click follows when the pointer leaves after the timer fired, so the flag must not outlive the press.
  const leave = () => { cancel(); fired = false }
  const menu = (e: Event) => e.preventDefault() // Android shows a context menu on long-press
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
  node.addEventListener('pointerup', cancel)
  node.addEventListener('pointerleave', leave)
  node.addEventListener('pointercancel', leave)
  node.addEventListener('contextmenu', menu)
  node.addEventListener('click', click, true)
  return {
    update(next: () => void) { cb = next },
    destroy() {
      cancel()
      node.removeEventListener('pointerdown', down)
      node.removeEventListener('pointerup', cancel)
      node.removeEventListener('pointerleave', leave)
      node.removeEventListener('pointercancel', leave)
      node.removeEventListener('contextmenu', menu)
      node.removeEventListener('click', click, true)
    },
  }
}

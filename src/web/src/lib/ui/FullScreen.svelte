<script lang="ts">
  import type { Snippet } from 'svelte'

  let { title, onclose, children }: {
    title: string
    onclose: () => void
    children: Snippet<[{ close: () => void }]>
  } = $props()

  let dialog = $state<HTMLElement>()
  let closing = $state(false)
  const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'

  function reducedMotion() {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  }

  function requestClose() {
    if (closing) return
    if (reducedMotion()) {
      onclose()
      return
    }
    closing = true
  }

  function onExitEnd() {
    if (!closing) return
    onclose()
  }

  $effect(() => {
    const opener = document.activeElement as HTMLElement | null
    dialog?.focus()
    return () => opener?.focus?.()
  })

  function trap(e: KeyboardEvent) {
    if (e.key !== 'Tab' || !dialog) return
    const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)]
    const first = items[0], last = items[items.length - 1]
    const active = document.activeElement
    if (!first || (e.shiftKey && (active === first || active === dialog))) { e.preventDefault(); last?.focus() }
    else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus() }
  }
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && requestClose()} />
<div class="scrim" role="presentation" onclick={requestClose}>
  <div
    class="panel"
    class:closing
    bind:this={dialog}
    role="dialog"
    aria-modal="true"
    aria-label={title}
    tabindex="-1"
    onclick={(e) => e.stopPropagation()}
    onkeydown={trap}
    onanimationend={onExitEnd}
  >
    <div class="top">
      <h2>{title}</h2>
      <button type="button" class="close" onclick={requestClose}>Close</button>
    </div>
    {@render children({ close: requestClose })}
  </div>
</div>

<style>
  .scrim {
    position: fixed; inset: 0; z-index: 10;
    overflow-y: auto;
    overscroll-behavior: contain;
    background: color-mix(in srgb, var(--bg-0, #000) 88%, transparent);
    display: flex; align-items: stretch; justify-content: center;
  }
  .panel {
    width: min(480px, 100%); min-height: 100%; box-sizing: border-box;
    padding: 24px; display: flex; flex-direction: column; gap: 16px;
    background: linear-gradient(180deg, var(--bg-0) 0%, var(--bg-1, var(--bg-0)) 40%, var(--bg-2, var(--bg-1, var(--bg-0))) 100%);
    color: var(--text);
  }
  .panel:focus { outline: none; }
  .top { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  h2 { font-family: var(--font-display); margin: 0; font-size: 1.25rem; }
  .close {
    min-height: 44px; padding: 0 16px; border-radius: 999px;
    border: 1px solid var(--text-muted); background: transparent; color: var(--text);
    font: inherit; font-weight: 600; cursor: pointer;
  }
  @media (prefers-reduced-motion: no-preference) {
    .panel { animation: rise calc(var(--rise, 400) * 1ms) ease-out; }
    .panel.closing { animation: sink calc(var(--rise, 400) * 1ms) ease-in forwards; }
  }
  @keyframes rise { from { opacity: 0; transform: translateY(12px); } }
  @keyframes sink { to { opacity: 0; transform: translateY(12px); } }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

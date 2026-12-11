<script lang="ts">
  import type { Snippet } from 'svelte'
  let { title, onclose, children }: { title: string; onclose: () => void; children: Snippet } = $props()
  let dialog = $state<HTMLElement>()
  const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'

  // Focus moves in on open and back to the opener on close.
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

<svelte:window onkeydown={(e) => e.key === 'Escape' && onclose()} />
<!-- Backdrop is a pointer shortcut; Escape and the in-sheet buttons are the keyboard path. -->
<div class="scrim" role="presentation" onclick={onclose}>
  <div class="sheet" bind:this={dialog} role="dialog" aria-modal="true" aria-label={title} tabindex="-1" onclick={(e) => e.stopPropagation()} onkeydown={trap}>
    <h2>{title}</h2>
    {@render children()}
  </div>
</div>

<style>
  .scrim { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.45); display: flex; align-items: flex-end; justify-content: center; z-index: 10; }
  .sheet { width: min(480px, 100%); max-height: 100dvh; overflow-y: auto; background: var(--panel); color: var(--text); border-radius: var(--radius-panel) var(--radius-panel) 0 0; padding: 24px; box-sizing: border-box; display: flex; flex-direction: column; gap: 12px; }
  .sheet:focus { outline: none; }
  h2 { font-family: var(--font-display); margin: 0; }
  @media (prefers-reduced-motion: no-preference) { .sheet { animation: up calc(var(--rise, 400) * 1ms) ease-out; } }
  @keyframes up { from { transform: translateY(24px); opacity: 0; } }
</style>

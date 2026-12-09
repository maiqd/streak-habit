<script lang="ts">
  let { kind, done, completion, label, onTap }: { kind: 'check' | 'quantity'; done: boolean; completion: number; label: string; onTap: () => void } = $props()
</script>

<button class="tap" class:done class:quantity={kind === 'quantity'} style:--c="{Math.round(Math.min(1, Math.max(0, completion)) * 360)}deg" aria-pressed={done} aria-label={label} onclick={onTap}>
  {#if done}
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" /></svg>
  {/if}
</button>

<style>
  /* --size comes from the parent (48px phone, larger on the laptop layout). */
  .tap { position: relative; width: var(--size, 48px); height: var(--size, 48px); min-width: var(--size, 48px); box-sizing: border-box; border-radius: var(--radius-circle, 50%); border: 2.5px solid var(--ring); background: transparent; color: var(--accent-text); display: grid; place-items: center; padding: 0; cursor: pointer; flex: none; }
  .tap svg { width: 50%; height: 50%; }
  .tap.done { background: var(--accent); border-color: var(--accent); }
  /* Quantity: a progress ring drawn by a masked pseudo-element, so the button keeps its focus outline. */
  .quantity { border: 0; }
  .quantity::before { content: ''; position: absolute; inset: 0; border-radius: inherit; background: conic-gradient(var(--accent) var(--c), var(--track) var(--c) 360deg); -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px)); mask: radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px)); }
  .quantity.done { background: var(--accent); }
  .quantity.done::before { display: none; }
  @media (prefers-reduced-motion: no-preference) { .tap { transition: background 200ms; } }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
</style>

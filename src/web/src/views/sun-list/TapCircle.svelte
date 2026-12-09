<script lang="ts">
  let { kind, done, completion, label, onTap }: { kind: 'check' | 'quantity'; done: boolean; completion: number; label: string; onTap: () => void } = $props()
</script>

<button class="tap" class:done class:quantity={kind === 'quantity'} style:--c="{Math.round(Math.min(1, Math.max(0, completion)) * 360)}deg" aria-pressed={done} aria-label={label} onclick={onTap}>
  {#if done}
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" /></svg>
  {/if}
</button>

<style>
  .tap { width: 48px; height: 48px; min-width: 48px; border-radius: var(--radius-circle, 50%); border: 3px solid var(--ring); background: transparent; color: var(--accent-text); display: grid; place-items: center; padding: 0; cursor: pointer; flex: none; }
  .tap.done { background: var(--accent); border-color: var(--accent); }
  .quantity { border: 0; background: conic-gradient(var(--accent) var(--c), var(--track) 0); position: relative; }
  .quantity::before { content: ''; position: absolute; inset: 5px; border-radius: inherit; background: var(--panel); }
  .quantity.done::before { background: var(--accent); }
  .quantity svg { position: relative; }
  @media (prefers-reduced-motion: no-preference) { .tap { transition: background calc(var(--fill, 200) * 1ms); } }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
</style>

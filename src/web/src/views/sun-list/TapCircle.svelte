<script lang="ts">
  let { kind, done, completion, label, onTap, celebrate = false }: { kind: 'check' | 'quantity'; done: boolean; completion: number; label: string; onTap: () => void; celebrate?: boolean } = $props()
  // Particles and the themed tap effect only play for a tap made here, never for a circle that was already done on load.
  let fired = $state(false)
  function tap() { if (!done) fired = true; onTap() }
  $effect(() => { if (celebrate) fired = true })
  const PARTS = Array.from({ length: 18 }, (_, k) => {
    const a = (k / 18) * Math.PI * 2, r = 34 + (k % 3) * 14
    return `--x:${(Math.cos(a) * r).toFixed(1)}px;--y:${(Math.sin(a) * r).toFixed(1)}px;--rot:${(k * 97) % 360}deg`
  })
</script>

<button class="tap" class:done class:quantity={kind === 'quantity'} class:fired={fired || celebrate} style:--c="{Math.round(Math.min(1, Math.max(0, completion)) * 360)}deg" aria-pressed={done} aria-label={label} onclick={tap}>
  {#if done}
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" /></svg>
  {/if}
  {#if done && (fired || celebrate)}{#each PARTS as style (style)}<i class="p" {style}></i>{/each}{/if}
</button>

<style>
  /* --size comes from the parent (48px phone, larger on the laptop layout). */
  .tap { position: relative; width: var(--size, 48px); height: var(--size, 48px); min-width: var(--size, 48px); box-sizing: border-box; border-radius: var(--radius-circle, 50%); border: 2.5px solid var(--ring); background: transparent; color: var(--accent-text); display: grid; place-items: center; padding: 0; cursor: pointer; flex: none; }
  .tap svg { width: 50%; height: 50%; }
  .tap.done { background: var(--accent); border-color: var(--accent); animation: tapPop 420ms cubic-bezier(0.34, 1.56, 0.64, 1); }
  .tap.done path { stroke-dasharray: 24; animation: draw 320ms 80ms ease-out both; }
  .tap:active { transform: scale(0.92); }
  @keyframes tapPop { 40% { transform: scale(1.22); box-shadow: 0 0 0 10px color-mix(in srgb, var(--accent) 25%, transparent); } }
  @keyframes draw { from { stroke-dashoffset: 24; } }
  /* Quantity: a progress ring drawn by a masked pseudo-element, so the button keeps its focus outline. */
  .quantity { border: 0; }
  .quantity::before { content: ''; position: absolute; inset: 0; border-radius: inherit; background: conic-gradient(var(--accent) var(--c), var(--track) var(--c) 360deg); -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px)); mask: radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px)); }
  .quantity.done { background: var(--accent); }
  .quantity.done::before { display: none; }
  @media (prefers-reduced-motion: no-preference) { .tap { transition: background 200ms; } }
  /* Themed tap effects (data-tap on the root). 'pop' is the default and keeps tapPop above. */
  .p { display: none; position: absolute; left: 50%; top: 50%; width: 6px; height: 6px; margin: -3px; border-radius: 50%; background: var(--flame-2); pointer-events: none; }
  @media (prefers-reduced-motion: no-preference) {
    :global([data-tap='burst']) .tap.fired.done .p:nth-of-type(-n + 8) { display: block; animation: burst 700ms ease-out forwards; }
    :global([data-tap='confetti']) .tap.fired.done .p { display: block; width: 5px; height: 9px; border-radius: 1px; animation: confetti 950ms ease-out forwards; }
    :global([data-tap='confetti']) .tap.fired.done .p:nth-of-type(4n + 1) { background: var(--accent); }
    :global([data-tap='confetti']) .tap.fired.done .p:nth-of-type(4n + 3) { background: var(--text); }
    :global([data-tap='confetti']) .tap.fired.done .p:nth-of-type(4n) { background: var(--ring); }
    :global([data-tap='rays']) .tap.fired.done { isolation: isolate; }
    :global([data-tap='rays']) .tap.fired.done::after { content: ''; position: absolute; inset: -16px; border-radius: 50%; z-index: -1; pointer-events: none; background: repeating-conic-gradient(var(--flame-2) 0 7deg, transparent 7deg 30deg); -webkit-mask: radial-gradient(circle, transparent 55%, #000 56%); mask: radial-gradient(circle, transparent 55%, #000 56%); animation: rays 700ms ease-out forwards; }
    :global([data-tap='stamp']) .tap.fired.done { animation: stamp 380ms cubic-bezier(0.2, 1.6, 0.4, 1); }
    :global([data-tap='flip']) .tap.fired.done { animation: flip 550ms cubic-bezier(0.3, 1.4, 0.5, 1); }
    @keyframes burst { to { transform: translate(var(--x), var(--y)) scale(0.3); opacity: 0; } }
    @keyframes confetti { to { transform: translate(var(--x), calc(var(--y) + 46px)) rotate(var(--rot)); opacity: 0; } }
    @keyframes rays { from { transform: scale(0.5) rotate(0); opacity: 1; } to { transform: scale(1.5) rotate(50deg); opacity: 0; } }
    @keyframes stamp { 0% { transform: scale(2) rotate(-14deg); opacity: 0; } 70% { transform: scale(0.92) rotate(3deg); opacity: 1; } 100% { transform: none; } }
    @keyframes flip { from { transform: perspective(300px) rotateY(-180deg) scale(0.7); } }
  }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
</style>

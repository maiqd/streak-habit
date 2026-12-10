<script lang="ts">
  // Lit is a filled flame; unlit is an outline, so the fire state reads without colour.
  let { lit = true }: { lit?: boolean } = $props()
</script>

<svg class="flame" class:lit viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4-1-6 1-10z" /><circle class="spark" cx="9" cy="6" r="0.9" /><circle class="spark" cx="15" cy="8" r="0.8" /><circle class="spark" cx="12" cy="4" r="0.7" /></svg>

<style>
  .flame { width: 1em; height: 1em; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linejoin: round; }
  .flame.lit { fill: currentColor; transform-origin: 50% 90%; animation: flicker 1.6s ease-in-out infinite; }
  @keyframes flicker { 50% { transform: scale(1.12, 1.2) rotate(-4deg); } }
  .flame:not(.lit) { opacity: 0.55; }
  .flame { overflow: visible; }
  .spark { display: none; fill: var(--flame-2); stroke: none; opacity: 0; transform-box: fill-box; }
  /* Themed flame styles (data-flame on the root). 'flicker' is the default and is the animation above. */
  @media (prefers-reduced-motion: no-preference) {
    :global([data-flame='sway']) .flame.lit { animation: sway 4.2s ease-in-out infinite; }
    :global([data-flame='sparks']) .flame.lit { animation: flicker 1.1s ease-in-out infinite; }
    :global([data-flame='sparks']) .flame.lit .spark { display: block; animation: rise 2.2s ease-out infinite; }
    :global([data-flame='sparks']) .flame.lit .spark:nth-of-type(2) { animation-delay: 0.7s; }
    :global([data-flame='sparks']) .flame.lit .spark:nth-of-type(3) { animation-delay: 1.4s; }
    :global([data-flame='pulse']) .flame.lit { animation: beat 1s ease-in-out infinite; }
    :global([data-flame='hue']) .flame.lit { animation: flicker 1.6s ease-in-out infinite, hue 5s linear infinite; }
    @keyframes sway { 0%, 100% { transform: skewX(-5deg) scaleY(1); } 50% { transform: skewX(5deg) scaleY(1.07); } }
    @keyframes rise { 0% { opacity: 0; transform: translate(0, 0); } 15% { opacity: 1; } 100% { opacity: 0; transform: translate(2px, -14px); } }
    @keyframes beat { 0%, 40%, 100% { transform: scale(1); } 15% { transform: scale(1.14); } 30% { transform: scale(1.03); } 55% { transform: scale(1.08); } }
    @keyframes hue { to { filter: hue-rotate(360deg); } }
  }
</style>

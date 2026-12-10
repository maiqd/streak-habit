<script lang="ts">
  // Lit is a filled flame; unlit is an outline, so the fire state reads without colour.
  let { lit = true }: { lit?: boolean } = $props()
</script>

<svg class="flame" class:lit viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4-1-6 1-10z" /></svg>

<style>
  .flame { width: 1em; height: 1em; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linejoin: round; }
  .flame.lit { fill: currentColor; transform-origin: 50% 90%; animation: flicker 1.6s ease-in-out infinite; }
  @keyframes flicker { 50% { transform: scale(1.12, 1.2) rotate(-4deg); } }
  .flame:not(.lit) { opacity: 0.55; }
</style>

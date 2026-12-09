<script lang="ts">
  // Lit is a filled flame; unlit is an outline, so the fire state reads without colour.
  let { lit = true }: { lit?: boolean } = $props()
</script>

<svg class="flame" class:lit viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4-1-6 1-10z" /></svg>

<style>
  .flame { width: 1em; height: 1em; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linejoin: round; }
  .flame.lit { fill: currentColor; }
  .flame:not(.lit) { opacity: 0.55; }
</style>

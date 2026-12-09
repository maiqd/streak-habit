<script lang="ts">
  let { progress, collapsed = false }: { progress: number; collapsed?: boolean } = $props()
</script>

<div class="sun-hero" class:collapsed style:--rise={progress} aria-hidden="true">
  <div class="sun"></div>
  <div class="horizon"></div>
</div>

<style>
  .sun-hero { position: relative; height: 140px; overflow: hidden; }
  .sun { position: absolute; left: 50%; bottom: 0; width: 96px; height: 96px; margin-left: -48px; border-radius: 50%; background: var(--accent); transform: translateY(calc((1 - var(--rise)) * 100px)); }
  .horizon { position: absolute; left: 0; right: 0; bottom: 0; height: 2px; background: var(--ring); }
  .collapsed { height: 40px; }
  .collapsed .sun { width: 32px; height: 32px; margin-left: -16px; transform: translateY(calc((1 - var(--rise)) * 36px)); }
  @media (prefers-reduced-motion: no-preference) { .sun { transition: transform 700ms cubic-bezier(0.34, 1.56, 0.64, 1); } .sun-hero { transition: height 200ms; } }
</style>

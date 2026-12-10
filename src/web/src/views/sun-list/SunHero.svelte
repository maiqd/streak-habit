<script lang="ts">
  let { progress, collapsed = false }: { progress: number; collapsed?: boolean } = $props()
</script>

<!-- The sun rises out of the horizon as progress grows (0 = hidden, 1 = fully up). The ring and glow are part of the sun, so they rise with it. -->
<div class="sun-hero" class:collapsed style:--rise={progress} aria-hidden="true">
  <svg viewBox="0 -40 430 210" preserveAspectRatio={collapsed ? 'xMidYMax slice' : 'xMidYMax meet'}>
    <defs>
      <radialGradient id="sun-glow" cx="50%" cy="35%" r="75%">
        <stop offset="0" stop-color="#ffd29b" />
        <stop offset="1" style="stop-color: var(--accent)" />
      </radialGradient>
      <clipPath id="sky"><rect x="0" y="-40" width="430" height="210" /></clipPath>
    </defs>
    <g clip-path="url(#sky)">
      <g class="sun">
        <circle class="ring" cx="215" cy="170" r="110" />
        <circle class="halo" cx="215" cy="170" r="100" />
        <circle cx="215" cy="170" r="88" fill="url(#sun-glow)" />
      </g>
    </g>
    <line class="horizon" x1="0" x2="430" y1="169.5" y2="169.5" />
  </svg>
</div>

<style>
  svg { display: block; width: 100%; height: auto; }
  .collapsed { height: 56px; }
  .collapsed svg { height: 100%; }
  .ring { fill: none; stroke: var(--accent); stroke-opacity: 0.22; stroke-width: 16; stroke-dasharray: 1.5 12; }
  .halo { fill: var(--accent); opacity: 0.13; transform-origin: 215px 170px; }
  .ring { transform-origin: 215px 170px; }
  .horizon { stroke: var(--text); stroke-opacity: 0.16; }
  /* Centre starts 88 units below the horizon (hidden) and ends 88 above (sitting on it). */
  .sun { transform: translateY(calc((1 - 2 * var(--rise)) * 88px)); }
  @media (prefers-reduced-motion: no-preference) {
    .sun { transition: transform 700ms cubic-bezier(0.34, 1.56, 0.64, 1); }
    .sun-hero { transition: height 200ms; }
    .halo { animation: glow 3.5s ease-in-out infinite; }
    .ring { animation: spin 90s linear infinite; }
    @keyframes glow { 50% { transform: scale(1.08); opacity: 0.22; } }
    @keyframes spin { to { transform: rotate(360deg); } }
  }
</style>

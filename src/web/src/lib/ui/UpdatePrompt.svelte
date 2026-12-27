<script lang="ts">
  import { onDestroy } from 'svelte'
  import { registerSW } from 'virtual:pwa-register'

  const CHECK_EVERY = 60 * 60_000

  let needRefresh = $state(false)
  let timer: ReturnType<typeof setInterval> | undefined
  const updateSW = registerSW({
    onNeedRefresh: () => (needRefresh = true),
    // Browsers look for a new version when the page loads, which an installed app left open never does again.
    onRegisteredSW: (_url, r) => {
      if (r) timer = setInterval(() => void r.update().catch(() => { /* offline: next hour */ }), CHECK_EVERY)
    },
  })
  function reload() {
    void updateSW(true)
    // A page still open from its very first visit has no worker in control, so no handover will reload it.
    if (navigator.serviceWorker && !navigator.serviceWorker.controller) location.reload()
  }
  onDestroy(() => clearInterval(timer))
</script>

{#if needRefresh}
  <div class="update" role="status">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.5-5.8M20 4v5h-5" /></svg>
    <span>New version available</span>
    <button onclick={reload}>Reload</button>
  </div>
{/if}

<style>
  /* Sits above the toast's slot (bottom 28px, 52px tall) so the two never overlap. */
  .update { position: fixed; left: 50%; bottom: 96px; transform: translateX(-50%); width: max-content; max-width: calc(100% - 32px); box-sizing: border-box; display: flex; align-items: center; gap: 12px; padding: 8px 8px 8px 16px; border-radius: 999px; background: var(--panel); color: var(--text); border: 1.5px solid var(--ring); box-shadow: 0 10px 30px color-mix(in srgb, var(--text) 22%, transparent); font-weight: 600; z-index: 30; }
  svg { flex: none; width: 20px; height: 20px; fill: none; stroke: var(--accent); stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
  button { min-height: 44px; min-width: 44px; padding: 0 20px; border: 0; border-radius: 999px; background: var(--accent); color: var(--accent-text); font: inherit; font-weight: 700; cursor: pointer; }
  button:active { transform: scale(0.96); }
  @media (prefers-reduced-motion: no-preference) { .update { animation: rise 350ms cubic-bezier(0.2, 0.9, 0.3, 1) both; } @keyframes rise { from { opacity: 0; transform: translate(-50%, 16px); } } }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

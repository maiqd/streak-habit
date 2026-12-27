<script lang="ts">
  let { error = '', onExport, onDismiss }: { error?: string; onExport: () => void; onDismiss: () => void } = $props()
  const standalone = (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches) ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
</script>

<section class="nudge" aria-label="Back up your data">
  <p>Your habits live only on this device. Export a copy to keep them safe.</p>
  {#if !standalone}
    <p class="hint">On iPhone, Safari may clear data it has not seen in a while. Tap Share, then Add to Home Screen, to keep it.</p>
  {/if}
  <div class="row">
    <button class="primary" onclick={onExport}>Export now</button>
    <button onclick={onDismiss}>Dismiss</button>
  </div>
  {#if error}<p role="alert">{error}</p>{/if}
</section>

<style>
  .nudge { max-width: 480px; margin: 16px auto; border: 2px solid var(--accent); background: var(--panel); color: var(--text); border-radius: 12px; padding: 12px; box-sizing: border-box; }
  p { margin: 0 0 8px; }
  .hint { color: var(--text-muted); }
  .row { display: flex; gap: 8px; }
  button { min-height: 44px; padding: 0 16px; border-radius: 999px; border: 1px solid var(--text-muted); background: transparent; color: var(--text); font: inherit; font-weight: 600; cursor: pointer; }
  button.primary { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

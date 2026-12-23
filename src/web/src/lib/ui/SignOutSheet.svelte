<script lang="ts">
  import Sheet from './Sheet.svelte'
  // onConfirm resolves to the error to show, or null when signed out.
  let { removes = true, onConfirm, onClose }: { removes?: boolean; onConfirm: () => Promise<string | null>; onClose: () => void } = $props()
  let busy = $state(false)
  let error = $state<string | null>(null)

  async function confirm() {
    if (busy) return
    busy = true
    error = null
    try { error = await onConfirm() } finally { busy = false }
  }
</script>

<Sheet title="Sign out?" onclose={onClose}>
  <p>{removes ? 'Your habits stay in your account and are removed from this device.' : 'Your habits stay on this device.'}</p>
  {#if error}<p role="alert">{error}</p>{/if}
  <button class="primary" disabled={busy} onclick={confirm}>{busy ? 'Signing out' : 'Sign out'}</button>
  <button onclick={onClose}>Cancel</button>
</Sheet>

<style>
  p { margin: 0; }
  [role='alert'] { font-weight: 600; }
  button { min-height: 44px; border-radius: 999px; border: 1px solid var(--text-muted); font: inherit; font-weight: 600; cursor: pointer; background: transparent; color: var(--text); }
  button.primary { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }
  button:disabled { opacity: 0.5; cursor: not-allowed; }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

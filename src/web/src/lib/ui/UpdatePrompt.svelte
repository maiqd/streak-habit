<script lang="ts">
  import { registerSW } from 'virtual:pwa-register'

  let needRefresh = $state(false)
  const updateSW = registerSW({ onNeedRefresh: () => (needRefresh = true) })
</script>

{#if needRefresh}
  <div class="update" role="status">
    <span>New version available</span>
    <button onclick={() => updateSW(true)}>Reload</button>
  </div>
{/if}

<style>
  .update { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); display: flex; align-items: center; gap: 16px; padding: 4px 8px 4px 20px; border-radius: 999px; background: var(--text); color: var(--bg-0); z-index: 30; }
  button { min-height: 44px; min-width: 44px; padding: 0 16px; border: 0; border-radius: 999px; background: transparent; color: inherit; font: inherit; font-weight: 700; text-decoration: underline; cursor: pointer; }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

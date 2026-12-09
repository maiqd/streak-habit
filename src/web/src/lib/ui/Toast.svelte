<script lang="ts">
  let { text, canUndo, onUndo, onDismiss }: { text: string; canUndo: boolean; onUndo: () => void; onDismiss: () => void } = $props()
  $effect(() => {
    const t = setTimeout(onDismiss, 5000)
    return () => clearTimeout(t)
  })
</script>

<div class="toast" role="status">
  <span>{text}</span>
  {#if canUndo}<button onclick={onUndo}>Undo</button>{/if}
</div>

<style>
  .toast { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); display: flex; align-items: center; gap: 16px; padding: 4px 8px 4px 20px; border-radius: 999px; background: var(--text); color: var(--bg-0); z-index: 20; }
  button { min-height: 44px; min-width: 44px; padding: 0 16px; border: 0; border-radius: 999px; background: transparent; color: inherit; font: inherit; font-weight: 700; text-decoration: underline; cursor: pointer; }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

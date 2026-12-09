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
  /* Dark pill (the text colour, inverted) with the message left and Undo right, like the mockup. */
  .toast { position: fixed; left: 50%; bottom: 28px; transform: translateX(-50%); width: min(calc(100% - 56px), 420px); box-sizing: border-box; height: 52px; display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 0 8px 0 24px; border-radius: 26px; background: var(--text); color: var(--panel); font-size: 16px; z-index: 20; }
  button { min-height: 44px; min-width: 44px; padding: 0 12px; border: 0; border-radius: 999px; background: transparent; color: inherit; font: inherit; font-weight: 600; text-decoration: underline; cursor: pointer; }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

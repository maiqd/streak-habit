<script lang="ts">
  import Sheet from './Sheet.svelte'
  let { onAddHabit, onDismiss }: { onAddHabit: () => void; onDismiss: () => void } = $props()
</script>

<Sheet title="Welcome to Streak" onclose={onDismiss}>
  <ol>
    <li>Add a habit.</li>
    <li>Tap once a day.</li>
    <li>Don't break the chain.</li>
  </ol>
  <button class="primary" onclick={() => { onDismiss(); onAddHabit() }}>Add a habit</button>
  <button onclick={onDismiss}>Not now</button>
</Sheet>

<style>
  ol { margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 4px; }
  button { min-height: 44px; border-radius: 999px; border: 1px solid var(--text-muted); font: inherit; font-weight: 600; cursor: pointer; background: transparent; color: var(--text); }
  button.primary { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

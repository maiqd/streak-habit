<script lang="ts">
  import Sheet from './Sheet.svelte'
  let { onDismiss }: { onDismiss: () => void } = $props()
</script>

<Sheet title="You earned a fire" onclose={onDismiss}>
  <p>Every 5 days in a row banks a fire, up to 3.</p>
  <p>A banked fire can cover a day you missed, so your streak keeps going. Tap an empty past day to use one.</p>
  <button class="primary" onclick={onDismiss}>Got it</button>
</Sheet>

<style>
  p { margin: 0; }
  button { min-height: 44px; border-radius: 999px; border: 1px solid var(--accent); font: inherit; font-weight: 600; cursor: pointer; background: var(--accent); color: var(--accent-text); }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

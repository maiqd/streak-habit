<script lang="ts">
  import type { HabitVM } from '../../lib/viewModel'
  import type { ViewProps } from '../sun-list/SunListView.svelte'

  // Quantity habits: tap the amount to edit it, +1 to add one.
  let { habit, actions }: { habit: HabitVM; actions: ViewProps['actions'] } = $props()
</script>

{#if habit.amountLabel}
  <span class="qty">
    <button class="amount" onclick={() => actions.openAmount(habit.subject.id)}>{habit.amountLabel}</button>
    <button class="inc" aria-label="{habit.subject.name}, add 1" onclick={() => actions.increment(habit.subject.id)}>+1</button>
  </span>
{/if}

<style>
  .qty { display: inline-flex; align-items: center; gap: 8px; }
  button { font: inherit; cursor: pointer; color: var(--text-muted); background: none; border: 0; padding: 0; min-height: 32px; }
  .amount { text-decoration: underline dotted; font-size: 14px; }
  .inc { min-width: 44px; padding: 0 12px; border-radius: 999px; border: 1.5px solid var(--accent); color: var(--accent); font-weight: 700; font-size: 14px; }
</style>

<script lang="ts">
  import { dayLabel } from '../../views/sun-list/labels'
  import type { LocalDate } from '../domain/types'
  import Sheet from './Sheet.svelte'
  let { date, onConfirm, onClose }: { date: LocalDate; onConfirm: () => void; onClose: () => void } = $props()
</script>

<Sheet title="Cover this day with a fire?" onclose={onClose}>
  <p>{dayLabel(date, 'missed').replace(/, missed$/, '')}</p>
  <p>Spending a fire can't be undone.</p>
  <button class="primary" onclick={onConfirm}>Spend a fire</button>
  <button onclick={onClose}>Cancel</button>
</Sheet>

<style>
  p { margin: 0; }
  button { min-height: 44px; border-radius: 999px; border: 1px solid var(--text-muted); font: inherit; font-weight: 600; cursor: pointer; background: transparent; color: var(--text); }
  button.primary { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

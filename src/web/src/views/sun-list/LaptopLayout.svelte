<script lang="ts">
  import { addDays, mondayOf } from '../../lib/domain/dates'
  import type { LocalDate } from '../../lib/domain/types'
  import type { HabitVM } from '../../lib/viewModel'
  import DayCircle from './DayCircle.svelte'
  import HistoryGrid from './HistoryGrid.svelte'
  import { dayCell } from './labels'

  let { habit, today, onSpend, onLegend }: { habit: HabitVM; today: LocalDate; onSpend: (date: LocalDate) => void; onLegend: () => void } = $props()
  const week = $derived(Array.from({ length: 7 }, (_, i) => addDays(mondayOf(today), i)))
</script>

<section class="detail" aria-label="{habit.subject.name}, history">
  <h2>{habit.subject.name}</h2>
  <div class="week">
    {#each week as d (d)}
      {@const c = dayCell(habit, d)}
      <div class="big">
        <DayCircle status={c.status} intensity={c.intensity} label={c.label} onTap={c.spend ? () => onSpend(d) : undefined} onLongPress={onLegend} />
      </div>
    {/each}
  </div>
  <HistoryGrid {habit} {today} {onSpend} {onLegend} />
</section>

<style>
  .detail { min-width: 0; background: var(--panel); border-radius: var(--radius-panel); padding: 24px; display: flex; flex-direction: column; gap: 24px; }
  h2 { font-family: var(--font-display); font-size: 32px; font-weight: 400; margin: 0; overflow-wrap: anywhere; }
  .week { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); justify-items: center; gap: 8px; }
  .big { min-height: 56px; display: grid; place-items: center; }
  .big :global(.dc) { width: 48px; height: 48px; }
</style>

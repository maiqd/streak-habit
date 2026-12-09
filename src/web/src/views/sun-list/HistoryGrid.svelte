<script lang="ts">
  import { addDays, mondayOf } from '../../lib/domain/dates'
  import type { LocalDate } from '../../lib/domain/types'
  import type { HabitVM } from '../../lib/viewModel'
  import DayCircle from './DayCircle.svelte'
  import { dayCell } from './labels'

  const WEEKS = 20
  let { habit, today, onSpend, onLegend }: { habit: HabitVM; today: LocalDate; onSpend: (date: LocalDate) => void; onLegend: () => void } = $props()
  const start = $derived(addDays(mondayOf(today), -7 * (WEEKS - 1)))
  // Column-major: one column per Monday-start week, Monday at the top.
  const days = $derived(Array.from({ length: WEEKS * 7 }, (_, i) => addDays(start, i)))
</script>

<div class="grid">
  {#each days as d (d)}
    {@const c = dayCell(habit, d)}
    <div class="day-slot">
      <DayCircle status={c.status} intensity={c.intensity} label={c.label} onTap={c.spend ? () => onSpend(d) : undefined} onLongPress={onLegend} />
    </div>
  {/each}
</div>

<style>
  .grid { display: grid; grid-auto-flow: column; grid-template-rows: repeat(7, auto); grid-template-columns: repeat(20, 1fr); gap: 4px; justify-items: center; }
  .day-slot { min-height: 36px; display: grid; place-items: center; }
</style>

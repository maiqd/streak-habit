<script lang="ts">
  import { addDays, mondayOf } from '../../lib/domain/dates'
  import type { LocalDate } from '../../lib/domain/types'
  import type { HabitVM } from '../../lib/viewModel'
  import DayCircle from './DayCircle.svelte'
  import { dayCell } from './labels'

  const WEEKS = 20
  let { habit, today, onSpend, onLegend }: { habit: HabitVM; today: LocalDate; onSpend: (date: LocalDate) => void; onLegend: () => void } = $props()
  const start = $derived(addDays(mondayOf(today), -7 * (WEEKS - 1)))
  // Column-major: one column per Monday-start week, Monday at the top. Newest week is on the right.
  let scroller = $state<HTMLElement>()
  $effect(() => {
    void today // a new week adds a column at midnight
    if (scroller) scroller.scrollLeft = scroller.scrollWidth
  })
  const days = $derived(Array.from({ length: WEEKS * 7 }, (_, i) => addDays(start, i)))
</script>

<div class="scroll" bind:this={scroller}>
  <div class="grid">
    {#each days as d (d)}
      {@const c = dayCell(habit, d)}
      <div class="day-slot">
        <DayCircle status={c.status} intensity={c.intensity} label={c.label} onTap={c.spend ? () => onSpend(d) : undefined} onLongPress={onLegend} />
      </div>
    {/each}
  </div>
</div>

<style>
  /* Small dots with a 26px tap cell; 20 weeks fit the laptop panel and scroll sideways when it is narrower. */
  .scroll { overflow-x: auto; }
  .grid { --dot: 15px; --pitch: 26px; display: grid; grid-auto-flow: column; grid-template-rows: repeat(7, auto); grid-template-columns: repeat(20, minmax(var(--pitch), 1fr)); gap: 10px 0; justify-items: center; min-width: calc(20 * var(--pitch)); }
  .day-slot { display: grid; place-items: center; }
</style>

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
  let scroller = $state<HTMLElement>()
  // Newest week is on the right; start scrolled there.
  $effect(() => { if (scroller) scroller.scrollLeft = scroller.scrollWidth })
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
  /* One pitch for both directions: a 44px cell is the tap target, so neighbours never overlap. 20 weeks scroll sideways. */
  .scroll { --pitch: 44px; overflow-x: auto; }
  .grid { display: grid; grid-auto-flow: column; grid-template-rows: repeat(7, var(--pitch)); grid-template-columns: repeat(20, var(--pitch)); width: max-content; }
  .day-slot { width: var(--pitch); height: var(--pitch); display: grid; place-items: center; }
  /* Hit area is exactly the cell (the circle's 48px ::after would overlap neighbours). */
  .day-slot :global(button.dc::after) { inset: calc((32px - var(--pitch)) / 2); }
</style>

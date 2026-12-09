<script lang="ts">
  import { addDays, mondayOf } from '../../lib/domain/dates'
  import type { LocalDate } from '../../lib/domain/types'
  import type { HabitVM } from '../../lib/viewModel'
  import DayCircle from './DayCircle.svelte'
  import { dayCell } from './labels'

  let { habit, today, weeksShown, onEarlier, onSpend, onLegend }: { habit: HabitVM; today: LocalDate; weeksShown: number; onEarlier: () => void; onSpend: (date: LocalDate) => void; onLegend: () => void } = $props()
  const start = $derived(addDays(mondayOf(today), -7 * (weeksShown - 1)))
  const days = $derived(Array.from({ length: weeksShown * 7 }, (_, i) => addDays(start, i)))
</script>

<div class="cal-wrap">
  {#if weeksShown < 20}<button class="earlier" onclick={onEarlier}>Earlier</button>{/if}
  <div class="cal">
    {#each days as d (d)}
      {@const c = dayCell(habit, d)}
      <div class="day-slot">
        <DayCircle status={c.status} intensity={c.intensity} label={c.label} onTap={c.spend ? () => onSpend(d) : undefined} onLongPress={onLegend} />
      </div>
    {/each}
  </div>
</div>

<style>
  .cal { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; justify-items: center; }
  .day-slot { min-height: 44px; display: grid; place-items: center; }
  .earlier { min-height: 44px; width: 100%; background: transparent; border: 0; color: var(--text-muted); font: inherit; cursor: pointer; }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

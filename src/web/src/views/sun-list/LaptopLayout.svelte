<script lang="ts">
  import { addDays, mondayOf } from '../../lib/domain/dates'
  import type { LocalDate } from '../../lib/domain/types'
  import type { HabitVM } from '../../lib/viewModel'
  import DayCircle from './DayCircle.svelte'
  import HistoryGrid from './HistoryGrid.svelte'
  import TapCircle from './TapCircle.svelte'
  import { dayCell } from './labels'

  const WEEKDAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
  let { habit, today, onToggle, onSpend, onLegend }: { habit: HabitVM; today: LocalDate; onToggle: () => void; onSpend: (date: LocalDate) => void; onLegend: () => void } = $props()
  const week = $derived(Array.from({ length: 7 }, (_, i) => addDays(mondayOf(today), i)))
  const done = $derived(habit.state.todayDone)
</script>

<section class="detail" aria-label="{habit.subject.name}, history">
  <div class="ph">
    <!-- Distinct from the list row's circle for the same habit, so the two names don't collide for screen readers. -->
    <!-- Keyed so a different habit never inherits this circle's 'just tapped' state. -->
    {#key habit.subject.id}
      <TapCircle kind={habit.subject.type} {done} completion={habit.completion} label="{habit.subject.name}, today, {done ? 'not done' : 'done'}" onTap={onToggle} />
    {/key}
    <h2>{habit.subject.name}</h2>
    <span class="num" role="img" aria-label="Streak {habit.state.streak}">{habit.state.streak}</span>
  </div>
  <div class="week">
    {#each week as d, i (d)}
      {@const c = dayCell(habit, d)}
      <div class="day">
        <span aria-hidden="true">{WEEKDAY[i]}</span>
        <DayCircle status={c.status} intensity={c.intensity} label={c.label} onTap={c.spend ? () => onSpend(d) : undefined} onLongPress={onLegend} />
      </div>
    {/each}
  </div>
  <div class="gl">Last 20 weeks · best {habit.state.best} days</div>
  <HistoryGrid {habit} {today} {onSpend} {onLegend} />
</section>

<style>
  .detail { min-width: 0; background: var(--panel); border-radius: var(--radius-panel); padding: 36px 40px 40px; display: flex; flex-direction: column; }
  .ph { --size: 76px; display: flex; align-items: center; gap: 22px; }
  h2 { flex: 1; min-width: 0; margin: 0; font-size: 38px; font-weight: 600; line-height: 1.15; overflow-wrap: anywhere; }
  .num { font-size: 52px; font-weight: 600; line-height: 1; color: var(--text-muted); letter-spacing: -0.02em; }
  .week { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 14px; margin: 34px 0 8px; text-align: center; font-size: 16px; font-weight: 600; color: var(--text-muted); }
  .day { --dot: 40px; --pitch: 44px; display: grid; justify-items: center; gap: 12px; }
  .gl { margin: 34px 0 14px; font-size: 19px; color: var(--text-muted); }
</style>

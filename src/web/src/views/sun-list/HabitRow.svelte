<script lang="ts">
  import { addDays } from '../../lib/domain/dates'
  import type { LocalDate } from '../../lib/domain/types'
  import type { HabitVM } from '../../lib/viewModel'
  import HistoryCalendar from './HistoryCalendar.svelte'
  import TapCircle from './TapCircle.svelte'

  import { longPress } from '../../lib/ui/longPress'

  let { habit, today, open, calendar = true, weeksShown, onToggle, onOpen, onEarlier, onSpend, onAmount, onEdit, onLegend }: {
    habit: HabitVM; today: LocalDate; open: boolean; calendar?: boolean; weeksShown: number
    onToggle: () => void; onOpen: () => void; onEarlier: () => void; onSpend: (date: LocalDate) => void
    onAmount: () => void; onEdit: () => void; onLegend: () => void
  } = $props()
  const done = $derived(habit.state.todayDone)
  const strip = $derived(Array.from({ length: 14 }, (_, i) => addDays(today, i - 13)))
  const doneCount = $derived(strip.filter((d) => habit.state.status(d) === 'done').length)
</script>

<li class="row" class:open>
  <div class="head">
    <TapCircle kind={habit.subject.type} {done} completion={habit.completion} label="{habit.subject.name}, mark {done ? 'not done' : 'done'}" onTap={onToggle} />
    <div class="main">
      <button class="name" aria-expanded={open} use:longPress={onEdit} onclick={onOpen}>{habit.subject.name}</button>
      {#if habit.amountLabel}<button class="amount" onclick={onAmount}>{habit.amountLabel}</button>{/if}
      <span class="strip" role="img" aria-label="Last 14 days: {doneCount} done">
        {#each strip as d (d)}<i class={habit.state.status(d)}></i>{/each}
      </span>
    </div>
    <span class="streak" role="img" aria-label="Streak {habit.state.streak}">{habit.state.streak}</span>
    <span class="fires" role="img" aria-label="{habit.state.fires} fires banked">
      {#each [0, 1, 2] as i (i)}<b class:lit={i < habit.state.fires}>{i < habit.state.fires ? '▲' : '△'}</b>{/each}
    </span>
    <button class="more" aria-label="{habit.subject.name}, edit" onclick={onEdit}>⋯</button>
  </div>
  {#if open && calendar}
    <HistoryCalendar {habit} {today} {weeksShown} {onEarlier} {onSpend} {onLegend} />
  {/if}
</li>

<style>
  .row { list-style: none; background: var(--panel); border-radius: var(--radius-panel); padding: 12px; display: flex; flex-direction: column; gap: 8px; }
  .head { display: flex; align-items: center; gap: 12px; }
  .main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .name { min-height: 44px; text-align: left; background: transparent; border: 0; padding: 0; color: var(--text); font: inherit; font-weight: 600; cursor: pointer; overflow-wrap: anywhere; }
  .amount { align-self: flex-start; min-height: 44px; padding: 0; background: transparent; border: 0; color: var(--text-muted); font: inherit; font-size: 14px; text-decoration: underline dotted; cursor: pointer; }
  .more { min-width: 44px; min-height: 44px; background: transparent; border: 0; color: var(--text); font-size: 20px; cursor: pointer; }
  .strip { display: flex; gap: 3px; }
  .strip i { width: 8px; height: 8px; border-radius: 50%; box-sizing: border-box; background: var(--track); }
  .strip .done { background: var(--accent); }
  .strip .fire { background: transparent; border: 2px solid var(--ring); }
  .strip .today-open { background: transparent; border: 2px dashed var(--ring); }
  .strip .before-start, .strip .future { opacity: 0.35; }
  .streak { font-family: var(--font-display); font-size: 24px; min-width: 24px; text-align: right; }
  .fires { color: var(--accent); font-size: 12px; display: flex; flex-direction: column; }
  .fires b:not(.lit) { color: var(--text-muted); }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

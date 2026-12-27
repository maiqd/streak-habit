<script lang="ts">
  import { addDays } from '../../lib/domain/dates'
  import type { LocalDate } from '../../lib/domain/types'
  import type { HabitVM } from '../../lib/viewModel'
  import HistoryCalendar from './HistoryCalendar.svelte'
  import TapCircle from './TapCircle.svelte'
  import Flame from './Flame.svelte'

  import { longPress } from '../../lib/ui/longPress'

  let { habit, today, atRisk = false, open, calendar = true, weeksShown, onToggle, onOpen, onEarlier, onSpend, onAmount, onIncrement, onFires, onEdit, onLegend }: {
    habit: HabitVM; today: LocalDate; atRisk?: boolean; open: boolean; calendar?: boolean; weeksShown: number
    onToggle: () => void; onOpen: () => void; onEarlier: () => void; onSpend: (date: LocalDate) => void
    onAmount: () => void; onIncrement: () => void; onFires: () => void; onEdit: () => void; onLegend: () => void
  } = $props()
  const done = $derived(habit.state.todayDone)
  const strip = $derived(Array.from({ length: 14 }, (_, i) => addDays(today, i - 13)))
  const doneCount = $derived(strip.filter((d) => habit.state.status(d) === 'done').length)
</script>

<li class="row" class:open={open && calendar}>
  <div class="head">
    <TapCircle kind={habit.subject.type} {done} completion={habit.completion} label="{habit.subject.name}, mark {done ? 'not done' : 'done'}" onTap={onToggle} />
    <div class="main">
      <div class="title">
        <button class="name" aria-expanded={open} use:longPress={onEdit} onclick={onOpen}>{habit.subject.name}</button>
        <button class="fires" aria-label="{habit.state.fires} fires banked, what are fires?" onclick={onFires}>
          {#each [0, 1, 2] as i (i)}<Flame lit={i < habit.state.fires} />{/each}
        </button>
      </div>
      {#if habit.amountLabel}
        <span class="qty">
          <button class="amount" onclick={onAmount}>{habit.amountLabel}</button>
          <button class="inc" aria-label="{habit.subject.name}, add 1" onclick={onIncrement}>+1</button>
        </span>
      {/if}
      <span class="strip" role="img" aria-label="Last 14 days: {doneCount} done">
        {#each strip as d (d)}<i class={habit.state.status(d)}></i>{/each}
      </span>
    </div>
    <span class="streak" class:risk={atRisk} role="img" aria-label="Streak {habit.state.streak}">{habit.state.streak}</span>
    <button class="more" aria-label="{habit.subject.name}, edit" onclick={onEdit}>⋯</button>
  </div>
  {#if open && calendar}
    <HistoryCalendar {habit} {today} {weeksShown} {onEarlier} {onSpend} {onLegend} />
  {/if}
</li>

<style>
  /* Rows sit on the sky with no card; only the open habit gets the panel. Its head is inset 12px so it lines up with the other rows. */
  .row { list-style: none; padding: 0 4px; animation: rowIn 450ms ease-out both; }
  .row:nth-child(2) { animation-delay: 60ms; } .row:nth-child(3) { animation-delay: 120ms; } .row:nth-child(n+4) { animation-delay: 180ms; }
  @keyframes rowIn { from { opacity: 0; transform: translateY(12px); } }
  .row.open { margin: 0 -8px 6px; padding: 6px 12px 14px; background: var(--panel); border-radius: var(--radius-panel); }
  .head { --size: 48px; display: flex; align-items: center; gap: 16px; min-height: 74px; }
  .main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  /* Flames wrap under a long name instead of squeezing it; words break only when they can't fit at all. */
  .title { display: flex; flex-wrap: wrap; align-items: center; column-gap: 8px; min-width: 0; }
  .name { min-height: 44px; min-width: 0; text-align: left; background: transparent; border: 0; padding: 0; color: var(--text); font: inherit; font-size: 20px; font-weight: 600; cursor: pointer; overflow-wrap: break-word; }
  .fires { display: inline-flex; gap: 2px; flex: none; color: var(--accent); font-size: 14px; background: transparent; border: 0; padding: 14px 4px; margin: -14px -4px; cursor: pointer; }
  .fires:active { transform: scale(0.85); }
  .qty { display: flex; align-items: center; gap: 10px; }
  .inc { min-width: 44px; min-height: 32px; padding: 0 12px; border-radius: 999px; border: 1.5px solid var(--accent); background: transparent; color: var(--accent); font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; transition: transform 120ms, background 120ms; }
  .inc:active { background: var(--accent); color: var(--accent-text); transform: scale(0.9); }
  .amount { align-self: flex-start; min-height: 32px; padding: 0; background: transparent; border: 0; color: var(--text-muted); font: inherit; font-size: 14px; text-decoration: underline dotted; cursor: pointer; }
  /* 14 cells that shrink to fit a narrow phone, capped at the mockup's 9px dot. */
  .strip { display: grid; grid-template-columns: repeat(14, minmax(0, 9px)); gap: 5px; margin-top: 7px; }
  .strip i { width: 100%; aspect-ratio: 1; border-radius: 50%; box-sizing: border-box; background: var(--track); }
  .strip .done { background: var(--accent); }
  .strip .fire { border: 2px solid var(--accent); }
  .strip .today-open { border: 1.5px dashed var(--accent); }
  .strip .paused { border-radius: 0; background: linear-gradient(var(--text-muted), var(--text-muted)) center / 100% 2px no-repeat; }
  .strip .before-start, .strip .future { opacity: 0.35; }
  .strip .done { animation: pop 400ms ease-out; }
  @keyframes pop { 50% { transform: scale(1.5); } }
  .streak.risk { color: var(--risk); }
  .streak { font-size: 26px; font-weight: 600; min-width: 28px; text-align: right; color: var(--text-muted); letter-spacing: -0.02em; }
  .more { min-width: 44px; min-height: 44px; background: transparent; border: 0; color: var(--text-muted); font-size: 22px; cursor: pointer; }
  @media (min-width: 900px) {
    .head { --size: 64px; gap: 22px; min-height: 104px; }
    .name { font-size: 29px; }
    .fires { font-size: 18px; }
    .strip { grid-template-columns: repeat(14, minmax(0, 11px)); }
    .streak { font-size: 36px; }
  }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

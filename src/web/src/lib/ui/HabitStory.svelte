<script lang="ts">
  import { addDays, mondayOf } from '../domain/dates'
  import { parseAmount } from '../domain/actions'
  import { goalOn } from '../domain/streak'
  import type { LocalDate } from '../domain/types'
  import type { HabitVM } from '../viewModel'
  import Flame from '../../views/sun-list/Flame.svelte'
  import HistoryCalendar from '../../views/sun-list/HistoryCalendar.svelte'
  import { dayCell, shortDate } from '../../views/sun-list/labels'
  import Sheet from './Sheet.svelte'

  const TITLE = 'Habit story'
  const ADJUST = 'Adjust'
  const SPEND_HINT = 'Tap a pale day to cover it with a fire.'
  const STREAK_UNIT = 'day streak'
  const BEST_PREFIX = 'Best'
  const PAUSE = 'Pause'
  const RESUME = 'Resume'
  const PAUSE_HINT = 'Your streak waits until you resume.'
  const DELETE = 'Delete'
  const CONFIRM_DELETE = 'Confirm delete'
  const START_WEEKS = 3
  const MAX_WEEKS = 20
  const ERR_NAME = 'Give the habit a name'
  const ERR_GOAL = 'Goal must be a number from 0 to 1,000,000'

  let { habit, today, onSave, onDelete, onMove, onPause, onResume, onClose, onSpend, onLegend }: {
    habit: HabitVM; today: LocalDate
    onSave: (input: { name: string; unit: string | null; goal: number | null }) => void
    onDelete: () => void; onMove: (direction: 'up' | 'down') => void; onClose: () => void
    onPause: () => void; onResume: () => void
    onSpend: (date: LocalDate) => void; onLegend: () => void
  } = $props()

  /* svelte-ignore state_referenced_locally */
  const s = habit.subject
  let name = $state(s.name)
  let unit = $state(s.unit ?? '')
  /* svelte-ignore state_referenced_locally */
  let goal = $state(String(goalOn(s, today) ?? ''))
  let error = $state('')
  let confirming = $state(false)

  let weeksShown = $state(START_WEEKS)
  const firstShown = $derived(addDays(mondayOf(today), -7 * (weeksShown - 1)))
  const canCover = $derived(habit.state.fires > 0 && Array.from({ length: weeksShown * 7 }, (_, i) => addDays(firstShown, i)).some((d) => dayCell(habit, d).spend))
  const typeLabel = $derived(s.type === 'check' ? 'Check off' : 'Amount')

  function save(e: Event) {
    e.preventDefault()
    error = ''
    if (!name.trim()) { error = ERR_NAME; return }
    const g = s.type === 'quantity' && goal.trim() !== '' ? parseAmount(goal) : null
    if (s.type === 'quantity' && goal.trim() !== '' && g === null) { error = ERR_GOAL; return }
    onSave({
      name: name.trim(),
      unit: s.type === 'quantity' && unit.trim() ? unit.trim() : null,
      goal: s.type === 'quantity' ? g : null,
    })
  }
</script>

<Sheet title={TITLE} onclose={onClose}>
  <section class="story" aria-label="Story">
    <h3 class="habit-name">{s.name}</h3>
    <p class="streak" aria-label="Streak {habit.state.streak}">
      <span class="streak-n">{habit.state.streak}</span>
      <span class="streak-unit">{STREAK_UNIT}</span>
    </p>
    <p class="aside">
      <span>{BEST_PREFIX} {habit.state.best}</span>
      <span class="fires" aria-label="{habit.state.fires} fires banked">
        {#each [0, 1, 2] as i (i)}<Flame lit={i < habit.state.fires} />{/each}
      </span>
    </p>
    {#if habit.pausedSince}
      <p class="hint" role="status">Paused since {shortDate(habit.pausedSince)}</p>
      <button type="button" class="primary" onclick={onResume}>{RESUME}</button>
    {:else}
      <button type="button" aria-describedby="pause-hint" onclick={onPause}>{PAUSE}</button>
      <p class="hint" id="pause-hint">{PAUSE_HINT}</p>
    {/if}
    <HistoryCalendar {habit} {today} {weeksShown} {onSpend} {onLegend} onEarlier={() => (weeksShown = Math.min(MAX_WEEKS, weeksShown + 1))} />
    {#if canCover}<p class="hint">{SPEND_HINT}</p>{/if}
  </section>

  <form class="adjust" onsubmit={save}>
    <h3>{ADJUST}</h3>
    <p class="type">Type <span>{typeLabel}</span></p>
    <label>Name <input bind:value={name} maxlength="60" aria-label="Name" /></label>
    {#if s.type === 'quantity'}
      <label>Unit <input bind:value={unit} maxlength="12" aria-label="Unit" /></label>
      <label>Daily goal (optional) <input inputmode="decimal" bind:value={goal} aria-label="Daily goal (optional)" /></label>
    {/if}
    {#if error}<p role="alert">{error}</p>{/if}
    <div class="actions">
      <button class="primary" type="submit">Save</button>
      {#if confirming}
        <button type="button" class="danger" onclick={() => onDelete()}>{CONFIRM_DELETE}</button>
      {:else}
        <button type="button" class="danger" onclick={() => (confirming = true)}>{DELETE}</button>
      {/if}
    </div>
    <div class="pair">
      <button type="button" onclick={() => onMove('up')}>Move up</button>
      <button type="button" onclick={() => onMove('down')}>Move down</button>
    </div>
  </form>
</Sheet>

<style>
  .story { display: flex; flex-direction: column; gap: 10px; }
  .habit-name { margin: 0; font-family: var(--font-display); font-size: 1.5rem; }
  .streak {
    display: flex; align-items: baseline; gap: 0.35em; margin: 0;
    font-family: var(--font-display); line-height: 1;
  }
  .streak-n { font-size: 2.25rem; font-weight: 600; letter-spacing: -0.02em; }
  .streak-unit { color: var(--text-muted); font-size: 1rem; font-weight: 500; }
  .aside {
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    margin: 0; color: var(--text-muted); font-size: 0.9375rem; font-weight: 500;
  }
  .fires { display: inline-flex; gap: 2px; color: var(--accent); }
  .hint { margin: 0; color: var(--text-muted); font-size: 0.875rem; }
  .adjust { display: flex; flex-direction: column; gap: 12px; margin-top: 8px; }
  .adjust h3 { margin: 0; font-size: 1rem; }
  .type { margin: 0; color: var(--text-muted); }
  .type span { color: var(--text); font-weight: 600; }
  label { display: flex; flex-direction: column; gap: 4px; }
  input {
    min-height: 44px; font: inherit; padding: 0 12px; border-radius: 12px;
    border: 1px solid var(--text-muted); background: var(--bg-0); color: var(--text);
  }
  p[role='alert'] { margin: 0; font-weight: 600; }
  .actions { display: flex; flex-direction: column; gap: 8px; }
  .pair { display: flex; gap: 8px; }
  .pair button { flex: 1; }
  button {
    min-height: 44px; border-radius: 999px; border: 1px solid var(--text-muted);
    font: inherit; font-weight: 600; cursor: pointer; background: transparent; color: var(--text);
  }
  button.primary { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }
  button.danger { border-color: var(--text); text-decoration: underline; }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

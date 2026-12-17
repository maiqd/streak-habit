<script lang="ts">
  import { addDays, mondayOf } from '../domain/dates'
  import { parseAmount } from '../domain/actions'
  import { goalOn } from '../domain/streak'
  import type { LocalDate } from '../domain/types'
  import type { HabitVM } from '../viewModel'
  import Flame from '../../views/sun-list/Flame.svelte'
  import HistoryCalendar from '../../views/sun-list/HistoryCalendar.svelte'
  import { dayCell } from '../../views/sun-list/labels'
  import Sheet from './Sheet.svelte'

  const TITLE = 'Habit story'
  const ADJUST = 'Adjust'
  const SPEND_HINT = 'Tap a pale day to cover it with a fire.'
  const START_WEEKS = 3
  const MAX_WEEKS = 20
  const ERR_NAME = 'Give the habit a name'
  const ERR_GOAL = 'Goal must be a number from 0 to 1,000,000'

  let { habit, today, onSave, onDelete, onMove, onClose, onSpend, onLegend }: {
    habit: HabitVM; today: LocalDate
    onSave: (input: { name: string; unit: string | null; goal: number | null }) => void
    onDelete: () => void; onMove: (direction: 'up' | 'down') => void; onClose: () => void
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
    <dl class="stats">
      <div><dt>Streak</dt><dd>{habit.state.streak}</dd></div>
      <div><dt>Best</dt><dd>{habit.state.best}</dd></div>
      <div>
        <dt>Fires</dt>
        <dd class="fires" aria-label="{habit.state.fires} fires banked">
          {#each [0, 1, 2] as i (i)}<Flame lit={i < habit.state.fires} />{/each}
        </dd>
      </div>
    </dl>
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
    <button class="primary" type="submit">Save</button>
    <div class="pair">
      <button type="button" onclick={() => onMove('up')}>Move up</button>
      <button type="button" onclick={() => onMove('down')}>Move down</button>
    </div>
    {#if confirming}
      <button type="button" class="danger" onclick={() => onDelete()}>Confirm delete</button>
    {:else}
      <button type="button" class="danger" onclick={() => (confirming = true)}>Delete</button>
    {/if}
    <button type="button" onclick={onClose}>Cancel</button>
  </form>
</Sheet>

<style>
  .story { display: flex; flex-direction: column; gap: 10px; }
  .habit-name { margin: 0; font-family: var(--font-display); font-size: 1.5rem; }
  .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 0; }
  .stats div { display: flex; flex-direction: column; gap: 2px; }
  .stats dt { margin: 0; color: var(--text-muted); font-size: 0.75rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; }
  .stats dd { margin: 0; font-size: 1.25rem; font-weight: 700; }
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

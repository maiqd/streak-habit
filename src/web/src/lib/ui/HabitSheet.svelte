<script lang="ts">
  import { parseAmount } from '../domain/actions'
  import { goalOn } from '../domain/streak'
  import type { SubjectType } from '../domain/types'
  import type { HabitVM } from '../viewModel'
  import Sheet from './Sheet.svelte'

  let { mode, habit, today, onSave, onDelete, onMove, onClose }: {
    mode: 'add' | 'edit'; habit?: HabitVM; today?: string
    onSave: (input: { name: string; type: SubjectType; unit: string | null; goal: number | null }) => void
    onDelete?: () => void; onMove?: (direction: 'up' | 'down') => void; onClose: () => void
  } = $props()
  // The sheet is mounted fresh on each open, so the props seed the form once on purpose.
  /* svelte-ignore state_referenced_locally */
  const s = habit?.subject
  let name = $state(s?.name ?? '')
  let type = $state<SubjectType>(s?.type ?? 'check')
  let unit = $state(s?.unit ?? '')
  /* svelte-ignore state_referenced_locally */
  let goal = $state(s && today ? String(goalOn(s, today) ?? '') : '')
  let error = $state('')
  let confirming = $state(false)

  function save(e: Event) {
    e.preventDefault()
    if (!name.trim()) { error = 'Give the habit a name'; return }
    const g = type === 'quantity' && goal.trim() !== '' ? parseAmount(goal) : null
    if (type === 'quantity' && goal.trim() !== '' && g === null) { error = 'Goal must be a number from 0 to 1,000,000'; return }
    onSave({ name: name.trim(), type, unit: type === 'quantity' && unit.trim() ? unit.trim() : null, goal: g })
  }
</script>

<Sheet title={mode === 'add' ? 'Add a habit' : 'Edit habit'} onclose={onClose}>
  <form onsubmit={save}>
    <label>Name <input bind:value={name} maxlength="60" /></label>
    <label>Type
      <select bind:value={type} disabled={mode === 'edit'}>
        <option value="check">Check off</option>
        <option value="quantity">Amount</option>
      </select>
    </label>
    {#if type === 'quantity'}
      <label>Unit <input bind:value={unit} maxlength="12" /></label>
      <label>Daily goal (optional) <input inputmode="decimal" bind:value={goal} /></label>
    {/if}
    {#if error}<p role="alert">{error}</p>{/if}
    <button class="primary" type="submit">Save</button>
    {#if mode === 'edit'}
      <div class="pair">
        <button type="button" onclick={() => onMove?.('up')}>Move up</button>
        <button type="button" onclick={() => onMove?.('down')}>Move down</button>
      </div>
      {#if confirming}
        <button type="button" class="danger" onclick={() => onDelete?.()}>Confirm delete</button>
      {:else}
        <button type="button" class="danger" onclick={() => (confirming = true)}>Delete</button>
      {/if}
    {/if}
    <button type="button" onclick={onClose}>Cancel</button>
  </form>
</Sheet>

<style>
  form { display: flex; flex-direction: column; gap: 12px; }
  label { display: flex; flex-direction: column; gap: 4px; }
  input, select { min-height: 44px; font: inherit; padding: 0 12px; border-radius: 12px; border: 1px solid var(--text-muted); background: var(--bg-0); color: var(--text); }
  select:disabled { opacity: 1; color: var(--text-muted); }
  p { margin: 0; font-weight: 600; }
  .pair { display: flex; gap: 8px; }
  .pair button { flex: 1; }
  button { min-height: 44px; border-radius: 999px; border: 1px solid var(--text-muted); font: inherit; font-weight: 600; cursor: pointer; background: transparent; color: var(--text); }
  button.primary { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }
  button.danger { border-color: var(--text); text-decoration: underline; }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

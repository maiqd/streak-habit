<script lang="ts">
  import { parseAmount } from '../domain/actions'
  import type { HabitVM } from '../viewModel'
  import Sheet from './Sheet.svelte'
  let { habit, onSubmit, onClose }: { habit: HabitVM; onSubmit: (value: number) => void; onClose: () => void } = $props()
  let text = $state('')
  let error = $state(false)

  function submit(e: Event) {
    e.preventDefault()
    const v = parseAmount(text)
    if (v === null) { error = true; return }
    onSubmit(v)
  }
</script>

<Sheet title="{habit.subject.name} amount" onclose={onClose}>
  <form onsubmit={submit}>
    <label>Amount today{habit.subject.unit ? ` (${habit.subject.unit})` : ''}
      <input inputmode="decimal" bind:value={text} aria-invalid={error} aria-describedby={error ? 'amount-err' : undefined} />
    </label>
    {#if error}<p id="amount-err" role="alert">Enter a number from 0 to 1,000,000</p>{/if}
    <p class="hint">Entering 0 clears today.</p>
    <button class="primary" type="submit">Save</button>
    <button type="button" onclick={onClose}>Cancel</button>
  </form>
</Sheet>

<style>
  form { display: flex; flex-direction: column; gap: 12px; }
  label { display: flex; flex-direction: column; gap: 4px; }
  input { min-height: 44px; font: inherit; padding: 0 12px; border-radius: 12px; border: 1px solid var(--text-muted); background: var(--bg-0); color: var(--text); }
  p { margin: 0; }
  .hint { color: var(--text-muted); font-size: 14px; }
  [role='alert'] { font-weight: 600; }
  button { min-height: 44px; border-radius: 999px; border: 1px solid var(--text-muted); font: inherit; font-weight: 600; cursor: pointer; background: transparent; color: var(--text); }
  button.primary { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

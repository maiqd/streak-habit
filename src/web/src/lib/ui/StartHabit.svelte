<script lang="ts">
  import { parseAmount } from '../domain/actions'
  import type { SubjectType } from '../domain/types'
  import FullScreen from './FullScreen.svelte'

  const TITLE = 'Start a habit'
  const ERR_NAME = 'Give the habit a name'
  const ERR_GOAL = 'Goal must be a number from 0 to 1,000,000'
  const TYPE_LOCK_HINT = "You can't change the type later."
  const AMOUNT_REVEAL_CLASS = 'amount-reveal'

  let { onStart, onClose }: {
    onStart: (input: { name: string; type: SubjectType; unit: string | null; goal: number | null }) => void
    onClose: () => void
  } = $props()

  let name = $state('')
  let type = $state<SubjectType>('check')
  let unit = $state('')
  let goal = $state('')
  let error = $state('')

  function selectType(next: SubjectType) {
    type = next
    error = ''
  }

  function start(e: Event, close: () => void) {
    e.preventDefault()
    if (!name.trim()) { error = ERR_NAME; return }
    const g = type === 'quantity' && goal.trim() !== '' ? parseAmount(goal) : null
    if (type === 'quantity' && goal.trim() !== '' && g === null) { error = ERR_GOAL; return }
    onStart({
      name: name.trim(),
      type,
      unit: type === 'quantity' && unit.trim() ? unit.trim() : null,
      goal: g,
    })
    close()
  }
</script>

<FullScreen title={TITLE} onclose={onClose}>
  {#snippet children({ close })}
    <form class="form" onsubmit={(e) => start(e, close)}>
      <label class="name">Name
        <input bind:value={name} maxlength="60" aria-label="Name" />
      </label>

      <div class="types" role="radiogroup" aria-label="Type">
        <button type="button" class="tile" class:on={type === 'check'} role="radio" aria-checked={type === 'check'} onclick={() => selectType('check')}>Check off</button>
        <button type="button" class="tile" class:on={type === 'quantity'} role="radio" aria-checked={type === 'quantity'} onclick={() => selectType('quantity')}>Amount</button>
      </div>
      <p class="hint">{TYPE_LOCK_HINT}</p>

      {#if type === 'quantity'}
        <div class={AMOUNT_REVEAL_CLASS}>
          <label>Unit <input bind:value={unit} maxlength="12" aria-label="Unit" /></label>
          <label>Daily goal (optional) <input inputmode="decimal" bind:value={goal} aria-label="Daily goal (optional)" /></label>
        </div>
      {/if}

      {#if error}<p role="alert">{error}</p>{/if}
      <button class="primary" type="submit">Start</button>
      <button type="button" onclick={close}>Cancel</button>
    </form>
  {/snippet}
</FullScreen>

<style>
  .form { display: flex; flex-direction: column; gap: 12px; flex: 1; }
  label { display: flex; flex-direction: column; gap: 4px; font-weight: 600; }
  .name input {
    min-height: 56px; font: inherit; font-family: var(--font-display); font-size: 1.75rem; font-weight: 600;
    padding: 0 14px; border-radius: 14px; border: 1px solid var(--text-muted);
    background: var(--panel); color: var(--text);
  }
  input {
    min-height: 44px; font: inherit; padding: 0 12px; border-radius: 12px;
    border: 1px solid var(--text-muted); background: var(--panel); color: var(--text);
  }
  .types { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .tile {
    min-height: 72px; border-radius: 16px; border: 2px solid var(--text-muted);
    background: var(--panel); color: var(--text); font: inherit; font-weight: 700; cursor: pointer;
  }
  .tile.on { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 18%, var(--panel)); }
  .hint { margin: 0; color: var(--text-muted); font-size: 0.875rem; font-weight: 500; }
  .amount-reveal { display: flex; flex-direction: column; gap: 12px; }
  p[role='alert'] { margin: 0; font-weight: 600; }
  button { min-height: 44px; border-radius: 999px; border: 1px solid var(--text-muted); font: inherit; font-weight: 600; cursor: pointer; background: transparent; color: var(--text); }
  button.primary { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }
  @media (prefers-reduced-motion: no-preference) {
    .amount-reveal { animation: reveal calc(var(--rise, 400) * 1ms) ease-out; }
  }
  @keyframes reveal { from { opacity: 0; transform: translateY(8px); } }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

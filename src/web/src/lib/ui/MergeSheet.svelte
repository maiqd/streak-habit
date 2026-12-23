<script lang="ts">
  import type { MergeQuestion } from '../sync.svelte'
  import Sheet from './Sheet.svelte'
  let { question, error = null, onAnswer, onExport }: {
    question: MergeQuestion
    error?: string | null
    onAnswer: (choice: 'merge' | 'account' | 'cancel') => void | Promise<void>
    onExport: () => void
  } = $props()
  let busy = $state(false)
  const habits = (n: number) => `${n} ${n === 1 ? 'habit' : 'habits'}`

  async function choose(choice: 'merge' | 'account' | 'cancel') {
    if (busy) return
    busy = true
    try { await onAnswer(choice) } finally { busy = false }
  }
</script>

<Sheet title="Add this device's habits?" onclose={() => void choose('cancel')}>
  <p>This device has {habits(question.deviceHabits)}. Your account has {question.accountHabits}.</p>
  <button class="primary" disabled={busy} onclick={() => choose('merge')}>Add them to my account</button>
  <button disabled={busy} onclick={() => choose('account')}>Use my account only</button>
  <button disabled={busy} onclick={onExport}>Export a copy</button>
  <button disabled={busy} onclick={() => choose('cancel')}>Cancel and sign out</button>
  <p class="hint">"Use my account only" removes this device's {habits(question.deviceHabits)}. Export a copy first if you want to keep {question.deviceHabits === 1 ? 'it' : 'them'}.</p>
  {#if error}<p role="alert">{error}</p>{/if}
</Sheet>

<style>
  p { margin: 0; }
  .hint { color: var(--text-muted); font-size: 14px; }
  [role='alert'] { font-weight: 600; }
  button { min-height: 44px; border-radius: 999px; border: 1px solid var(--text-muted); font: inherit; font-weight: 600; cursor: pointer; background: transparent; color: var(--text); }
  button.primary { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }
  button:disabled { opacity: 0.5; cursor: not-allowed; }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

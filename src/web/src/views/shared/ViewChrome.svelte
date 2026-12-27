<script lang="ts">
  import type { Snippet } from 'svelte'
  import Toast from '../../lib/ui/Toast.svelte'
  import PausedGroup from './PausedGroup.svelte'
  import type { ViewProps } from '../sun-list/SunListView.svelte'

  // Header (date, settings, add), the toast, and the empty state, shared by the alternative layouts.
  let { vm, actions, toast, layout, children }: Pick<ViewProps, 'vm' | 'actions' | 'toast'> & { layout: string; children: Snippet } = $props()
  let dismissed = $state<object | null>(null)
  const shown = $derived(toast && toast !== dismissed ? toast : null)
  const dateText = $derived(new Date(Number(vm.today.slice(0, 4)), Number(vm.today.slice(5, 7)) - 1, Number(vm.today.slice(8))).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }))
</script>

<main data-layout={layout}>
  <header>
    <span class="date">{dateText}</span>
    <span class="btns">
      <a class="icon" href="#/settings" aria-label="Settings">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" /></svg>
      </a>
      <button class="icon add" aria-label="Add a habit" onclick={actions.add}>+</button>
    </span>
  </header>
  {#if vm.habits.length === 0 && vm.paused.length > 0}
    <h1 class="rest">{vm.headline}</h1>
  {:else if vm.habits.length === 0}
    <div class="empty">
      <h1>{vm.headline}</h1>
      <p>Pick one small thing. Tap it once a day. Watch the fire grow.</p>
      <button class="cta" onclick={actions.add}>Add a habit</button>
    </div>
  {:else}
    {@render children()}
  {/if}
  <PausedGroup habits={vm.paused} onOpen={actions.edit} />
</main>

{#if shown}
  {#key shown}
    <Toast text={shown.text} canUndo={shown.canUndo} onUndo={() => { actions.undo(); dismissed = toast }} onDismiss={() => (dismissed = toast)} />
  {/key}
{/if}

<style>
  main { max-width: 480px; margin: 0 auto; padding: 0 24px 96px; color: var(--text); }
  header { display: flex; justify-content: space-between; align-items: center; padding-top: calc(env(safe-area-inset-top, 0px) + 16px); }
  .date { font-size: 15px; font-weight: 600; color: var(--text-muted); }
  .btns { display: flex; gap: 10px; }
  .icon { width: 44px; height: 44px; border-radius: 50%; border: 1.5px solid var(--ring); background: transparent; color: var(--text); display: grid; place-items: center; cursor: pointer; font-size: 24px; line-height: 1; text-decoration: none; box-sizing: border-box; }
  .icon svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; }
  .empty { display: flex; flex-direction: column; align-items: flex-start; gap: 12px; margin-top: 24px; }
  h1 { font-family: var(--font-display); font-size: 46px; line-height: 1; font-weight: 400; margin: 0; }
  .rest { margin: 24px 4px 0; }
  .empty p { margin: 0; color: var(--text-muted); font-size: 17px; }
  .cta { min-height: 52px; padding: 0 32px; border-radius: 999px; border: 0; background: var(--accent); color: var(--accent-text); font: inherit; font-size: 18px; font-weight: 700; cursor: pointer; }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

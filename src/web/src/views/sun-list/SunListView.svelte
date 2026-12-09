<script module lang="ts">
  import type { LocalDate } from '../../lib/domain/types'
  import type { ViewModel } from '../../lib/viewModel'
  import Toast from '../../lib/ui/Toast.svelte'
  import HabitRow from './HabitRow.svelte'
  import SunHero from './SunHero.svelte'

  export interface ViewProps {
    vm: ViewModel
    actions: {
      toggleToday(id: string): void; setAmount(id: string, value: number): void; undo(): void
      openHabit(id: string): void; spendFire(id: string, date: LocalDate): void; add(): void
    }
    openId: string | null
    toast: { text: string; canUndo: boolean } | null
  }
</script>

<script lang="ts">
  let { vm, actions, openId, toast }: ViewProps = $props()
  let local = $state<{ text: string; canUndo: boolean } | null>(null)
  let weeksShown = $state(3)
  let collapsed = $state(false)
  let sentinel = $state<HTMLElement>()
  const shown = $derived(local ?? toast)
  const dateText = $derived(new Date(Number(vm.today.slice(0, 4)), Number(vm.today.slice(5, 7)) - 1, Number(vm.today.slice(8))).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }))

  // The sentinel sits under the hero; once it scrolls out of view the hero shrinks.
  $effect(() => {
    if (!sentinel || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => { collapsed = !e.isIntersecting })
    io.observe(sentinel)
    return () => io.disconnect()
  })

  function toggle(h: ViewModel['habits'][number]) {
    const wasDone = h.state.todayDone
    actions.toggleToday(h.subject.id)
    local = { text: `${h.subject.name} ${wasDone ? 'cleared' : 'done'}`, canUndo: true }
  }
</script>

<main>
  <header>
    <span class="date">{dateText}</span>
    <button class="add" aria-label="Add a habit" onclick={actions.add}>+</button>
  </header>
  <div class="hero"><SunHero progress={vm.progress} {collapsed} /></div>
  <div bind:this={sentinel} aria-hidden="true"></div>
  {#if vm.habits.length === 0}
    <button class="headline link" onclick={actions.add}>{vm.headline}</button>
  {:else}
    <h1>{vm.headline}</h1>
  {/if}
  <ul>
    {#each vm.habits as h (h.subject.id)}
      <HabitRow habit={h} today={vm.today} open={h.subject.id === openId} {weeksShown}
        onToggle={() => toggle(h)} onOpen={() => actions.openHabit(h.subject.id)}
        onEarlier={() => (weeksShown = Math.min(20, weeksShown + 1))} onSpend={(d) => actions.spendFire(h.subject.id, d)} />
    {/each}
  </ul>
</main>

{#if shown}
  {#key shown}
    <Toast text={shown.text} canUndo={shown.canUndo} onUndo={() => { actions.undo(); local = null }} onDismiss={() => (local = null)} />
  {/key}
{/if}

<style>
  main { max-width: 480px; margin: 0 auto; padding: 0 16px 96px; }
  header { display: flex; justify-content: space-between; align-items: center; padding-top: 12px; }
  .date { color: var(--text-muted); }
  .add { width: 44px; height: 44px; border-radius: 50%; border: 2px solid var(--ring); background: transparent; color: var(--text); font-size: 24px; cursor: pointer; }
  .hero { position: sticky; top: 0; z-index: 1; background: var(--bg-0); }
  h1, .headline { font-family: var(--font-display); font-size: 40px; margin: 8px 0 16px; font-weight: 400; }
  .link { background: transparent; border: 0; color: var(--text); padding: 0; cursor: pointer; text-decoration: underline; }
  ul { padding: 0; margin: 0; display: flex; flex-direction: column; gap: 8px; }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

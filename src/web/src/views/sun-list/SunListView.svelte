<script module lang="ts">
  import type { LocalDate } from '../../lib/domain/types'
  import type { ViewModel } from '../../lib/viewModel'
  import Toast from '../../lib/ui/Toast.svelte'
  import HabitRow from './HabitRow.svelte'
  import LaptopLayout from './LaptopLayout.svelte'
  import SunHero from './SunHero.svelte'

  export interface ViewProps {
    vm: ViewModel
    actions: {
      toggleToday(id: string): void; openAmount(id: string): void; edit(id: string): void; legend(): void; undo(): void
      openHabit(id: string): void; spendFire(id: string, date: LocalDate): void; add(): void
    }
    openId: string | null
    toast: { text: string; canUndo: boolean } | null
  }
</script>

<script lang="ts">
  let { vm, actions, openId, toast }: ViewProps = $props()
  // The toast object is owned by the caller; a new object (a new tap) starts a new 5 s timer.
  let dismissed = $state<object | null>(null)
  let weeksShown = $state(3)
  let collapsed = $state(false)
  let sentinel = $state<HTMLElement>()
  const shown = $derived(toast && toast !== dismissed ? toast : null)
  const dateText = $derived(new Date(Number(vm.today.slice(0, 4)), Number(vm.today.slice(5, 7)) - 1, Number(vm.today.slice(8))).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }))

  // Two columns from 900 px wide; reactive so resizing (and tests) switch layouts.
  let wide = $state(false)
  $effect(() => {
    if (typeof matchMedia === 'undefined') return
    const mq = matchMedia('(min-width: 900px)')
    const sync = () => (wide = mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  })
  const openHabit = $derived(vm.habits.find((h) => h.subject.id === openId))
  // Phone only: which habit's calendar is collapsed. Keyed by id so another habit never inherits it; session-only.
  let calHiddenId = $state<string | null>(null)
  const hideCal = $derived(calHiddenId !== null && calHiddenId === openId && !wide)
  // Phone: tapping the open habit's name collapses its calendar; tapping another name opens that habit.
  function tapName(id: string) {
    if (id === openId && !wide) calHiddenId = calHiddenId === id ? null : id
    else { calHiddenId = null; actions.openHabit(id) }
  }

  // Laptop keys. The selection is the open habit; Up/Down clamp at the ends.
  function onKey(e: KeyboardEvent) {
    if (!wide || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
    const t = e.target as HTMLElement | null
    if (t?.closest('input, textarea, select, [contenteditable]') || document.querySelector('[role="dialog"]')) return
    const i = vm.habits.findIndex((h) => h.subject.id === openId)
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const next = vm.habits[Math.max(0, Math.min(vm.habits.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]
      if (!next) return
      e.preventDefault()
      if (next.subject.id !== openId) actions.openHabit(next.subject.id)
    } else if ((e.key === ' ' || e.key === 'Enter') && openId && !t?.closest('button, a')) {
      // Focused buttons keep their native click, so only handle the keys elsewhere (no double toggle).
      e.preventDefault()
      actions.toggleToday(openId)
    }
  }

  // The sentinel sits under the hero; once it scrolls out of view the hero shrinks.
  $effect(() => {
    if (!sentinel || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => { collapsed = !e.isIntersecting })
    io.observe(sentinel)
    return () => io.disconnect()
  })

</script>

<svelte:window onkeydown={onKey} />

<main class:wide>
  <div class="left">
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
  <ul aria-label="Habits">
    {#each vm.habits as h (h.subject.id)}
      <HabitRow habit={h} today={vm.today} open={h.subject.id === openId && !hideCal} calendar={!wide} {weeksShown}
        onToggle={() => actions.toggleToday(h.subject.id)} onOpen={() => tapName(h.subject.id)}
        onEarlier={() => (weeksShown = Math.min(20, weeksShown + 1))} onSpend={(d) => actions.spendFire(h.subject.id, d)}
        onAmount={() => actions.openAmount(h.subject.id)} onEdit={() => actions.edit(h.subject.id)} onLegend={actions.legend} />
    {/each}
  </ul>
  </div>
  {#if wide && openHabit}
    <LaptopLayout habit={openHabit} today={vm.today} onToggle={() => actions.toggleToday(openHabit.subject.id)} onSpend={(d) => actions.spendFire(openHabit.subject.id, d)} onLegend={actions.legend} />
  {/if}
</main>

{#if shown}
  {#key shown}
    <Toast text={shown.text} canUndo={shown.canUndo} onUndo={() => { actions.undo(); dismissed = toast }} onDismiss={() => (dismissed = toast)} />
  {/key}
{/if}

<style>
  main { max-width: 480px; margin: 0 auto; padding: 0 24px 96px; }
  main.wide { max-width: 1200px; display: grid; grid-template-columns: minmax(0, 480px) minmax(0, 1fr); gap: 72px; align-items: start; padding: 0 40px 96px; }
  main.wide :global(.detail) { position: sticky; top: 24px; margin-top: 46px; }
  header { display: flex; justify-content: space-between; align-items: center; padding-top: 16px; }
  .date { font-size: 15px; font-weight: 600; color: var(--text-muted); }
  .add { width: 44px; height: 44px; border-radius: 50%; border: 1.5px solid var(--ring); background: transparent; color: var(--text); font-size: 24px; line-height: 1; cursor: pointer; }
  /* Full-bleed on the phone; the sun is the hero, so it collapses to a slim band once the list scrolls under it. */
  .hero { position: sticky; top: 0; z-index: 1; background: var(--bg-0); margin: 0 -24px; }
  main.wide .hero { margin: 0; }
  h1, .headline { font-family: var(--font-display); font-size: 46px; line-height: 1; font-weight: 400; letter-spacing: -0.01em; margin: 2px 4px 16px; }
  main.wide h1, main.wide .headline { font-size: clamp(64px, 7.2vw, 104px); margin: 4px 0 28px; }
  .link { background: transparent; border: 0; color: var(--text); padding: 0; cursor: pointer; text-decoration: underline; }
  ul { padding: 0; margin: 0; display: flex; flex-direction: column; gap: 4px; }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

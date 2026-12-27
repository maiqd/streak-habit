<script module lang="ts">
  import type { LocalDate } from '../../lib/domain/types'
  import type { ViewModel } from '../../lib/viewModel'
  import Toast from '../../lib/ui/Toast.svelte'
  import HabitRow from './HabitRow.svelte'
  import LaptopLayout from './LaptopLayout.svelte'
  import SunHero from './SunHero.svelte'
  import PausedGroup from '../shared/PausedGroup.svelte'

  export interface ViewProps {
    vm: ViewModel
    actions: {
      toggleToday(id: string): void; openAmount(id: string): void; increment(id: string): void; fires(): void; edit(id: string): void; legend(): void; undo(): void
      openHabit(id: string): void; spendFire(id: string, date: LocalDate): void; add(): void
    }
    openId: string | null
    toast: { text: string; canUndo: boolean } | null
    // Evening streak warning; on unless the user turned it off. Only the Sun list reads it.
    warn?: boolean
  }
</script>

<script lang="ts">
  let { vm, actions, openId, toast, warn = true }: ViewProps = $props()
  const risk = $derived(warn && vm.evening ? vm.atRisk : [])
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
  // Phone only: which habit's calendar is expanded (none by default). Keyed by id so another habit never inherits it; session-only.
  let calShownId = $state<string | null>(null)
  const hideCal = $derived(!wide && calShownId !== openId)
  // Phone: tapping the open habit's name toggles its calendar; tapping another name selects that habit, calendar closed.
  function tapName(id: string) {
    if (id === openId && !wide) calShownId = calShownId === id ? null : id
    else { calShownId = null; actions.openHabit(id) }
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

<main class:wide data-layout="sun-list">
  <div class="left">
  <header>
    <span class="date">{dateText}</span>
    <span class="btns">
      <a class="icon" href="#/settings" aria-label="Settings">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" /></svg>
      </a>
      <button class="icon add" aria-label="Add a habit" onclick={actions.add}>+</button>
    </span>
  </header>
  <div class="hero"><SunHero progress={vm.habits.length ? vm.progress : 0.3} {collapsed} /></div>
  <div bind:this={sentinel} aria-hidden="true"></div>
  {#if vm.habits.length === 0 && vm.paused.length === 0}
    <div class="empty">
      <h1>{vm.headline}</h1>
      <p>Pick one small thing. Tap it once a day. Watch the sun rise.</p>
      <button class="cta" onclick={actions.add}>Add a habit</button>
      <ul class="tips" aria-label="How it works">
        <li><b>1</b> Tap the circle when it's done</li>
        <li><b>2</b> Keep the chain going to grow your streak</li>
        <li><b>3</b> Every 5 days banks a fire to cover a miss</li>
      </ul>
    </div>
  {:else}
    <h1>{vm.headline}</h1>
    {#if risk.length}<p class="risk-line" role="status">{risk.length} left tonight</p>{/if}
  {/if}
  <ul aria-label="Habits">
    {#each vm.habits as h (h.subject.id)}
      <HabitRow habit={h} today={vm.today} atRisk={risk.includes(h.subject.id)} open={h.subject.id === openId && !hideCal} calendar={!wide} {weeksShown}
        onToggle={() => actions.toggleToday(h.subject.id)} onOpen={() => tapName(h.subject.id)}
        onEarlier={() => (weeksShown = Math.min(20, weeksShown + 1))} onSpend={(d) => actions.spendFire(h.subject.id, d)}
        onAmount={() => actions.openAmount(h.subject.id)} onIncrement={() => actions.increment(h.subject.id)} onFires={actions.fires} onEdit={() => actions.edit(h.subject.id)} onLegend={actions.legend} />
    {/each}
  </ul>
  <PausedGroup habits={vm.paused} onOpen={actions.edit} />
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
  /* viewport-fit=cover lets the page sit under the iPhone status bar / Dynamic Island, so pad by the safe area. */
  header { display: flex; justify-content: space-between; align-items: center; padding-top: calc(env(safe-area-inset-top, 0px) + 16px); }
  .btns { display: flex; gap: 10px; }
  .icon { width: 44px; height: 44px; border-radius: 50%; border: 1.5px solid var(--ring); background: transparent; color: var(--text); display: grid; place-items: center; cursor: pointer; font-size: 24px; line-height: 1; text-decoration: none; box-sizing: border-box; transition: transform 150ms, background 150ms; }
  .icon:active { transform: scale(0.9); }
  .icon svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; }
  .empty { display: flex; flex-direction: column; align-items: flex-start; gap: 12px; animation: rise 600ms ease-out both; }
  .empty h1 { margin-bottom: 0; }
  .empty p { margin: 0 4px; color: var(--text-muted); font-size: 17px; }
  .cta { margin: 8px 4px; min-height: 52px; padding: 0 32px; border-radius: 999px; border: 0; background: var(--accent); color: var(--accent-text); font: inherit; font-size: 18px; font-weight: 700; cursor: pointer; box-shadow: 0 8px 24px color-mix(in srgb, var(--accent) 40%, transparent); animation: pulse 2.4s ease-in-out infinite; }
  .cta:active { transform: scale(0.96); }
  .tips { gap: 10px; margin: 16px 4px 0; padding: 18px; background: var(--panel); border-radius: var(--radius-panel); align-self: stretch; }
  .tips li { list-style: none; display: flex; align-items: center; gap: 12px; color: var(--text); animation: rise 500ms ease-out both; }
  .tips li:nth-child(2) { animation-delay: 120ms; }
  .tips li:nth-child(3) { animation-delay: 240ms; }
  .tips b { flex: none; width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; background: var(--accent); color: var(--accent-text); font-size: 14px; }
  @keyframes rise { from { opacity: 0; transform: translateY(16px); } }
  @keyframes pulse { 50% { transform: scale(1.04); } }
  .date { font-size: 15px; font-weight: 600; color: var(--text-muted); }
  /* Full-bleed on the phone; the sun is the hero, so it collapses to a slim band once the list scrolls under it. */
  .hero { position: sticky; top: 0; z-index: 1; background: var(--bg-0); margin: 0 -24px; }
  main.wide .hero { margin: 0; }
  .risk-line { margin: -8px 4px 14px; font-weight: 700; color: var(--risk); }
  h1 { font-family: var(--font-display); font-size: 46px; line-height: 1; font-weight: 400; letter-spacing: -0.01em; margin: 2px 4px 16px; }
  main.wide h1 { font-size: clamp(64px, 7.2vw, 104px); margin: 4px 0 28px; }
  ul { padding: 0; margin: 0; display: flex; flex-direction: column; gap: 4px; }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

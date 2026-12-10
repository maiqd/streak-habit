<script lang="ts">
  import Flame from '../sun-list/Flame.svelte'
  import TapCircle from '../sun-list/TapCircle.svelte'
  import AmountChip from '../shared/AmountChip.svelte'
  import ViewChrome from '../shared/ViewChrome.svelte'
  import type { ViewProps } from '../sun-list/SunListView.svelte'

  let { vm, actions, toast }: ViewProps = $props()
  const left = $derived(vm.habits.filter((h) => !h.state.todayDone).length)
  const risk = $derived(vm.evening ? vm.atRisk.length : 0)
  const state = $derived(vm.habits.length > 0 && left === 0 ? 'saved' : risk > 0 ? 'risk' : 'open')
  const plural = (n: number) => (n === 1 ? 'habit' : 'habits')
  const clock = $derived(`${Math.floor(vm.minutesLeft / 60)}h ${String(vm.minutesLeft % 60).padStart(2, '0')}m`)
</script>

<ViewChrome {vm} {actions} {toast} layout="fire-list">
  <section class="hero" data-state={state}>
    <div class="fire" aria-hidden="true"><span class="big"><Flame lit /></span><span class="inner"><Flame lit /></span></div>
    {#if state === 'risk'}
      <div class="num" role="img" aria-label="{risk} {plural(risk)} at risk">{risk}<small>at risk</small></div>
      <div class="banner"><b>{left} left. Don't let it go out</b><p>{clock} until midnight resets your streak.</p></div>
    {:else if state === 'saved'}
      <div class="num" aria-hidden="true">✓<small>all done</small></div>
      <div class="banner"><b>Streak saved</b><p>Back tomorrow. Every streak is safe.</p></div>
    {:else}
      <div class="num" aria-hidden="true">{left}<small>to go</small></div>
      <div class="banner"><b>{left} to go today</b><p>Finish them all to keep every streak going.</p></div>
    {/if}
  </section>
  <ul aria-label="Habits">
    {#each vm.habits as h (h.subject.id)}
      <li class="habit" class:risk={risk > 0 && vm.atRisk.includes(h.subject.id)}>
        <TapCircle kind={h.subject.type} done={h.state.todayDone} completion={h.completion} label="{h.subject.name}, mark {h.state.todayDone ? 'not done' : 'done'}" onTap={() => actions.toggleToday(h.subject.id)} />
        <div class="t"><button class="name" onclick={() => actions.edit(h.subject.id)}>{h.subject.name}</button><AmountChip habit={h} {actions} /></div>
        <span class="streak" role="img" aria-label="Streak {h.state.streak}"><Flame lit={h.state.streak > 0} />{h.state.streak}</span>
      </li>
    {/each}
  </ul>
</ViewChrome>

<style>
  .hero { text-align: center; padding: 14px 0 6px; }
  .fire { position: relative; height: 150px; font-size: 150px; color: var(--accent); }
  .fire :global(svg) { position: absolute; left: 50%; bottom: 0; transform-origin: 50% 90%; }
  .big { display: contents; }
  .inner { display: contents; font-size: 80px; color: var(--flame-2); }
  .inner :global(svg) { width: 80px; height: 80px; margin-left: -40px; bottom: 6px; }
  .fire :global(svg):first-child { width: 150px; height: 150px; margin-left: -75px; }
  .num { font: 400 76px/0.9 var(--font-display); margin-top: 4px; }
  .num small { display: block; font: 700 13px var(--font-body); letter-spacing: 0.14em; text-transform: uppercase; color: var(--text-muted); margin-top: 8px; }
  .banner { margin: 16px 0 4px; padding: 14px 16px; border-radius: var(--radius-panel); background: var(--panel); text-align: left; }
  .banner b { font: 400 22px var(--font-display); }
  .banner p { margin: 4px 0 0; color: var(--text-muted); font-size: 14px; }
  [data-state='risk'] .num, [data-state='risk'] .banner b { color: var(--risk); }
  [data-state='risk'] .fire { color: var(--risk); }
  [data-state='risk'] .banner { border: 1.5px solid var(--risk); }
  [data-state='saved'] .banner { background: var(--accent); color: var(--accent-text); }
  [data-state='saved'] .banner p { color: inherit; opacity: 0.85; }
  @media (prefers-reduced-motion: no-preference) {
    [data-state='risk'] .fire :global(svg) { animation: gutter 0.9s steps(1) infinite !important; }
    [data-state='saved'] .fire { transform: scale(1.12); transition: transform 500ms cubic-bezier(0.34, 1.56, 0.64, 1); }
    @keyframes gutter { 0% { opacity: 1; } 30% { opacity: 0.55; } 50% { opacity: 0.9; } 75% { opacity: 0.5; } }
  }
  ul { list-style: none; padding: 0; margin: 18px 0 0; display: flex; flex-direction: column; gap: 10px; }
  .habit { display: flex; align-items: center; gap: 14px; background: var(--panel); border-radius: var(--radius-panel); padding: 12px 16px 12px 12px; border: 1.5px solid transparent; }
  .habit.risk { border-color: var(--risk); }
  .t { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 2px; }
  .name { font: inherit; font-weight: 600; color: var(--text); background: none; border: 0; padding: 0; cursor: pointer; text-align: left; min-height: 32px; }
  .streak { display: inline-flex; align-items: center; gap: 4px; font: 400 26px var(--font-display); color: var(--accent); }
  .habit.risk .streak { color: var(--risk); }
  .streak :global(svg) { font-size: 20px; }
</style>

<script lang="ts">
  import Flame from '../sun-list/Flame.svelte'
  import TapCircle from '../sun-list/TapCircle.svelte'
  import AmountChip from '../shared/AmountChip.svelte'
  import RiskSummary from '../shared/RiskSummary.svelte'
  import ViewChrome from '../shared/ViewChrome.svelte'
  import type { ViewProps } from '../sun-list/SunListView.svelte'

  let { vm, actions, toast }: ViewProps = $props()
  // Start on the first habit still to do; arrows wrap. Reset to a valid index if habits are removed.
  let picked = $state<number | null>(null)
  const n = $derived(vm.habits.length)
  const index = $derived(picked !== null && picked < n ? picked : Math.max(0, vm.habits.findIndex((h) => !h.state.todayDone)))
  const h = $derived(vm.habits[index])
  const step = (d: number) => (picked = (index + d + n) % n)

  // After a tap that completes the shown habit, move to the next undone one once the tap animation has played.
  let timer: ReturnType<typeof setTimeout> | undefined
  $effect(() => () => clearTimeout(timer))
  function tap() {
    const wasDone = h.state.todayDone
    actions.toggleToday(h.subject.id)
    if (wasDone) return
    clearTimeout(timer)
    timer = setTimeout(() => {
      for (let i = 1; i < n; i++) {
        const j = (index + i) % n
        if (!vm.habits[j].state.todayDone) { picked = j; return }
      }
    }, 700)
  }
</script>

<ViewChrome {vm} {actions} {toast} layout="focus">
  <RiskSummary {vm} />
  {#if h}
    <section class="focus">
      <h2>{h.subject.name}</h2>
      <span class="streak" role="img" aria-label="Streak {h.state.streak}"><Flame lit={h.state.streak > 0} />{h.state.streak} day streak</span>
      <span class="big"><TapCircle kind={h.subject.type} done={h.state.todayDone} completion={h.completion} label="{h.subject.name}, mark {h.state.todayDone ? 'not done' : 'done'}" onTap={tap} /></span>
      <AmountChip habit={h} {actions} />
      <div class="dots" aria-hidden="true">{#each vm.habits as x, i (x.subject.id)}<i class:d={x.state.todayDone} class:c={i === index}></i>{/each}</div>
      <div class="nav">
        <button aria-label="Previous habit" onclick={() => step(-1)}>‹</button>
        <button aria-label="Next habit" onclick={() => step(1)}>›</button>
      </div>
    </section>
  {/if}
</ViewChrome>

<style>
  .focus { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 6px; padding-top: 10px; }
  h2 { font: 400 36px/1.1 var(--font-display); margin: 12px 0 0; }
  .streak { display: inline-flex; align-items: center; gap: 4px; color: var(--text-muted); font-size: 15px; }
  .big { --size: 150px; margin: 14px 0; }
  .dots { display: flex; gap: 8px; margin-top: 14px; }
  .dots i { width: 9px; height: 9px; border-radius: 50%; background: var(--track); }
  .dots .d { background: var(--accent); }
  .dots .c { outline: 2px solid var(--text); outline-offset: 2px; }
  .nav { display: flex; gap: 12px; margin-top: 18px; }
  .nav button { width: 44px; height: 44px; border-radius: 50%; border: 1.5px solid var(--ring); background: none; color: var(--text); font: inherit; font-size: 22px; cursor: pointer; }
</style>

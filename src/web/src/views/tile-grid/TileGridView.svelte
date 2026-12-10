<script lang="ts">
  import Flame from '../sun-list/Flame.svelte'
  import TapCircle from '../sun-list/TapCircle.svelte'
  import AmountChip from '../shared/AmountChip.svelte'
  import RiskSummary from '../shared/RiskSummary.svelte'
  import ViewChrome from '../shared/ViewChrome.svelte'
  import type { ViewProps } from '../sun-list/SunListView.svelte'

  let { vm, actions, toast }: ViewProps = $props()
  const risky = (id: string) => vm.evening && vm.atRisk.includes(id)
</script>

<ViewChrome {vm} {actions} {toast} layout="tile-grid">
  <RiskSummary {vm} />
  <ul aria-label="Habits" class="grid">
    {#each vm.habits as h (h.subject.id)}
      <li class="tile" class:risk={risky(h.subject.id)}>
        <span class="tn" role="img" aria-label="Streak {h.state.streak}"><Flame lit={h.state.streak > 0} />{h.state.streak}</span>
        <button class="nm" onclick={() => actions.edit(h.subject.id)}>{h.subject.name}</button>
        <AmountChip habit={h} {actions} />
        <span class="tap"><TapCircle kind={h.subject.type} done={h.state.todayDone} completion={h.completion} label="{h.subject.name}, mark {h.state.todayDone ? 'not done' : 'done'}" onTap={() => actions.toggleToday(h.subject.id)} /></span>
      </li>
    {/each}
  </ul>
</ViewChrome>

<style>
  .grid { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .tile { background: var(--panel); border-radius: var(--radius-panel); padding: 16px; display: flex; flex-direction: column; gap: 6px; min-height: 190px; border: 1.5px solid transparent; }
  .tile.risk { border-color: var(--risk); }
  .tn { display: inline-flex; align-items: center; gap: 4px; font: 400 54px/1 var(--font-display); color: var(--accent); }
  .tn :global(svg) { font-size: 28px; }
  .tile.risk .tn { color: var(--risk); }
  .nm { flex: 1; text-align: left; font: inherit; font-weight: 700; color: var(--text); background: none; border: 0; padding: 0; cursor: pointer; align-self: stretch; }
  .tap { align-self: flex-end; }
</style>

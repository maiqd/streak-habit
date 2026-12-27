<script lang="ts">
  import { addDays } from '../../lib/domain/dates'
  import TapCircle from '../sun-list/TapCircle.svelte'
  import AmountChip from '../shared/AmountChip.svelte'
  import RiskSummary from '../shared/RiskSummary.svelte'
  import ViewChrome from '../shared/ViewChrome.svelte'
  import type { ViewProps } from '../sun-list/SunListView.svelte'

  let { vm, actions, toast }: ViewProps = $props()
  const days = $derived(Array.from({ length: 28 }, (_, i) => addDays(vm.today, i - 27)))
</script>

<ViewChrome {vm} {actions} {toast} layout="heat-rows">
  <RiskSummary {vm} />
  <ul aria-label="Habits">
    {#each vm.habits as h (h.subject.id)}
      {@const done = days.filter((d) => h.state.status(d) === 'done').length}
      <li class="hrow" class:risk={vm.evening && vm.atRisk.includes(h.subject.id)}>
        <div class="top">
          <TapCircle kind={h.subject.type} done={h.state.todayDone} completion={h.completion} label="{h.subject.name}, mark {h.state.todayDone ? 'not done' : 'done'}" onTap={() => actions.toggleToday(h.subject.id)} />
          <button class="nm" onclick={() => actions.edit(h.subject.id)}>{h.subject.name}</button>
          <span class="sn" role="img" aria-label="Streak {h.state.streak}">{h.state.streak}</span>
        </div>
        <AmountChip habit={h} {actions} />
        <span class="heat" role="img" aria-label="Last 28 days: {done} done">{#each days as d (d)}<i class={h.state.status(d)}></i>{/each}</span>
      </li>
    {/each}
  </ul>
</ViewChrome>

<style>
  ul { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 10px; }
  .hrow { background: var(--panel); border-radius: calc(var(--radius-panel) * 0.6); padding: 12px; border: 1.5px solid transparent; }
  .hrow.risk { border-color: var(--risk); }
  .top { display: flex; align-items: center; gap: 12px; }
  .top :global(.tap) { --size: 38px; }
  .nm { flex: 1; text-align: left; font: inherit; font-weight: 700; color: var(--text); background: none; border: 0; padding: 0; cursor: pointer; min-height: 32px; }
  .sn { font: 400 24px var(--font-display); color: var(--accent); }
  .hrow.risk .sn { color: var(--risk); }
  .heat { display: grid; grid-template-columns: repeat(28, 1fr); gap: 2px; margin-top: 10px; }
  .heat i { aspect-ratio: 1; border-radius: 3px; background: var(--track); }
  .heat .done { background: var(--accent); }
  .heat .fire { background: color-mix(in srgb, var(--accent) 45%, var(--track)); }
  .heat .paused { background: linear-gradient(var(--text-muted), var(--text-muted)) center / 100% 2px no-repeat; }
  .heat .today-open { outline: 1.5px dashed var(--ring); outline-offset: -1.5px; }
</style>

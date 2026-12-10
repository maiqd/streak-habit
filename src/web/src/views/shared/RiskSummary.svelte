<script lang="ts">
  import type { ViewModel } from '../../lib/viewModel'
  import Flame from '../sun-list/Flame.svelte'

  // One line for the compact layouts: a flame and "N at risk" (evening), "N to go", or "Streak saved".
  let { vm }: { vm: ViewModel } = $props()
  const left = $derived(vm.habits.filter((h) => !h.state.todayDone).length)
  const risk = $derived(vm.evening ? vm.atRisk.length : 0)
  const text = $derived(vm.habits.length > 0 && left === 0 ? 'Streak saved' : risk > 0 ? `${risk} at risk` : `${left} to go`)
</script>

<div class="sum" class:risk={risk > 0}><Flame lit={left === 0 || risk > 0 || vm.habits.some((h) => h.state.streak > 0)} /><span>{text}</span></div>

<style>
  .sum { display: flex; align-items: center; gap: 10px; margin: 8px 4px 16px; font: 400 32px/1 var(--font-display); color: var(--accent); }
  .sum :global(svg) { font-size: 34px; }
  .sum.risk { color: var(--risk); }
  .sum span { color: var(--text); }
  .sum.risk span { color: var(--risk); }
</style>

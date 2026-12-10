<script lang="ts">
  import { getLayout, getWarn, LAYOUTS, setLayout, setWarn, type Layout } from '../theme/appearance'
  import { LAYOUT_HINTS, LAYOUT_NAMES } from './layoutNames'

  let { storage }: { storage: Storage } = $props()
  let rev = $state(0) // bumped after every storage change so the values are re-read
  const current = $derived.by(() => { void rev; return getLayout(storage) })
  const warn = $derived.by(() => { void rev; return getWarn(storage) })
  let error = $state('')

  function choose(l: Layout) {
    try { setLayout(storage, l); error = '' } catch { error = 'Could not save the layout choice.' }
    rev++
  }
  function toggleWarn(on: boolean) {
    try { setWarn(storage, on); error = '' } catch { error = 'Could not save the warning setting.' }
    rev++
  }
</script>

<div role="radiogroup" aria-label="Layout" class="group">
  {#each LAYOUTS as l (l)}
    <label class="opt"><input type="radio" name="layout" value={l} checked={current === l} onchange={() => choose(l)} />
      <span><b>{LAYOUT_NAMES[l]}</b><small>{LAYOUT_HINTS[l]}</small></span></label>
  {/each}
</div>
<label class="opt"><input type="checkbox" checked={warn} onchange={(e) => toggleWarn(e.currentTarget.checked)} />
  <span><b>Evening streak warning</b><small>Shows on the Sun list after 18:00 when a streak is at risk. The other layouts always show it.</small></span></label>
{#if error}<p role="alert">{error}</p>{/if}

<style>
  .group { display: flex; flex-direction: column; gap: 4px; }
  .opt { flex-direction: row; align-items: flex-start; gap: 10px; min-height: 44px; }
  input { width: 22px; height: 22px; margin-top: 2px; accent-color: var(--accent); }
  span { display: flex; flex-direction: column; }
  small { color: var(--text-muted); font-size: 14px; }
  [role='alert'] { border: 2px solid var(--accent); border-radius: 12px; padding: 8px; margin: 0; }
</style>

<script lang="ts">
  import { getLayout, getWarn, LAYOUTS, setLayout, setWarn, type Layout } from '../theme/appearance'
  import { LAYOUT_NAMES } from './layoutNames'
  import { LAYOUT_WIRE } from './layoutWire'
  import Switch from './Switch.svelte'

  let { storage, onchange }: { storage: Storage; onchange?: () => void } = $props()
  let rev = $state(0) // bumped after every storage change so the values are re-read
  const current = $derived.by(() => { void rev; return getLayout(storage) })
  const warn = $derived.by(() => { void rev; return getWarn(storage) })
  let error = $state('')

  function choose(l: Layout) {
    try { setLayout(storage, l); error = '' } catch { error = 'Could not save the layout choice.' }
    rev++
    onchange?.()
  }
  function toggleWarn(on: boolean) {
    try { setWarn(storage, on); error = '' } catch { error = 'Could not save the warning setting.' }
    rev++
    onchange?.()
  }
</script>

<div role="radiogroup" aria-label="Layout" class="layouts">
  {#each LAYOUTS as l (l)}
    <label class="lay">
      <input class="sr" type="radio" name="layout" value={l} checked={current === l} onchange={() => choose(l)} />
      <span class="card">{@html LAYOUT_WIRE[l]}<b>{LAYOUT_NAMES[l]}</b>{#if l === 'sun-list'}<small>Default</small>{/if}</span>
    </label>
  {/each}
</div>
<Switch checked={warn} label="Evening streak warning" hint="On the Sun list after 18:00 when a streak is at risk. Other layouts always show it." onchange={toggleWarn} />
{#if error}<p role="alert">{error}</p>{/if}

<style>
  .layouts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  .lay { display: block; cursor: pointer; }
  .sr { position: absolute; opacity: 0; width: 1px; height: 1px; }
  .card { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 8px 6px 10px; border: 1.5px solid var(--ring); border-radius: 16px; font-size: 12.5px; text-align: center; }
  .card :global(svg) { width: 100%; height: 74px; color: var(--accent); }
  small { margin-top: -4px; font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-muted); font-weight: 700; }
  .sr:checked + .card { border-color: var(--accent); outline: 2.5px solid var(--accent); outline-offset: -1px; background: color-mix(in srgb, var(--accent) 9%, transparent); }
  .sr:focus-visible + .card { outline: 3px solid var(--accent); outline-offset: 2px; }
  [role='alert'] { border: 2px solid var(--risk); color: var(--risk); border-radius: 12px; padding: 8px; margin: 0; }
</style>

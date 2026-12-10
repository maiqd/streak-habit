<script lang="ts">
  import { toLocalDate } from '../domain/dates'
  import { effectiveAppearance, effectiveLayout, getMix, paintAppearance, setMix, type Mix } from '../theme/appearance'
  import { LAYOUT_NAMES } from './layoutNames'
  import Switch from './Switch.svelte'

  let { storage, onchange }: { storage: Storage; onchange?: () => void } = $props()
  let rev = $state(0) // bumped after every storage change so mix is re-read
  const mix = $derived.by(() => { void rev; return getMix(storage) })
  let error = $state('')
  const scheme = () => (typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
  const today = () => toLocalDate(new Date())
  const todayLine = $derived.by(() => {
    void mix // re-read after every change
    const { pack, fx } = effectiveAppearance(storage, today())
    return `${pack.name} · ${fx.flame} flame · ${fx.tap} tap · ${LAYOUT_NAMES[effectiveLayout(storage, today())]}`
  })
  const OPTIONS = [['theme', 'Themes'], ['fx', 'Animations'], ['layout', 'Layouts']] as const

  function change(next: Mix) {
    error = ''
    try {
      setMix(storage, next)
      rev++
      paintAppearance(document.documentElement, storage, scheme(), today())
      onchange?.()
    } catch { error = 'Could not save the appearance setting.' }
  }
</script>

<Switch checked={mix.on} label="Surprise me each day" hint="A new look from the date, the same all day." onchange={(on) => change({ ...mix, on })} />
{#if mix.on}
  <div class="mixbox">
    <span class="lbl">Rotate</span>
    <div class="chips">
      {#each OPTIONS as [k, name] (k)}
        <label class="chip"><input class="sr" type="checkbox" checked={mix.rotate[k]} onchange={(e) => change({ ...mix, rotate: { ...mix.rotate, [k]: e.currentTarget.checked } })} /><span>{name}</span></label>
      {/each}
    </div>
    <p class="today">Today: {todayLine}</p>
  </div>
{/if}
{#if error}<p role="alert">{error}</p>{/if}

<style>
  .mixbox { display: flex; flex-direction: column; gap: 10px; padding: 12px; border-radius: 16px; background: color-mix(in srgb, var(--accent) 8%, transparent); }
  .lbl { font: 700 11px var(--font-body, inherit); letter-spacing: 0.14em; text-transform: uppercase; color: var(--text-muted); }
  .chips { display: flex; gap: 6px; flex-wrap: wrap; }
  .chip { position: relative; display: inline-block; cursor: pointer; }
  .sr { position: absolute; opacity: 0; width: 1px; height: 1px; }
  .chip span { display: inline-flex; align-items: center; min-height: 36px; padding: 0 14px; border-radius: 999px; border: 1.5px solid var(--ring); font-weight: 600; font-size: 13px; }
  .sr:checked + span { background: var(--accent); border-color: var(--accent); color: var(--accent-text); }
  .sr:focus-visible + span { outline: 3px solid var(--accent); outline-offset: 2px; }
  p { margin: 0; }
  .today { font-size: 13px; color: var(--text-muted); }
  [role='alert'] { border: 2px solid var(--risk); color: var(--risk); border-radius: 12px; padding: 8px; }
</style>

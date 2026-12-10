<script lang="ts">
  import { toLocalDate } from '../domain/dates'
  import { LAYOUT_NAMES } from './layoutNames'
  import { effectiveAppearance, effectiveLayout, getMix, paintAppearance, setMix, type Mix } from '../theme/appearance'

  let { storage }: { storage: Storage } = $props()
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

  function change(next: Mix) {
    error = ''
    try {
      setMix(storage, next)
      rev++
      paintAppearance(document.documentElement, storage, scheme(), today())
    } catch { error = 'Could not save the appearance setting.' }
  }
</script>

<label class="row"><input type="checkbox" checked={mix.on} onchange={(e) => change({ ...mix, on: e.currentTarget.checked })} /> Surprise me each day</label>
<p class="muted">A new look from the date, the same all day.</p>
{#if mix.on}
  <label class="row"><input type="checkbox" checked={mix.rotate.theme} onchange={(e) => change({ ...mix, rotate: { ...mix.rotate, theme: e.currentTarget.checked } })} /> Rotate themes</label>
  <label class="row"><input type="checkbox" checked={mix.rotate.fx} onchange={(e) => change({ ...mix, rotate: { ...mix.rotate, fx: e.currentTarget.checked } })} /> Rotate animations</label>
  <label class="row"><input type="checkbox" checked={mix.rotate.layout} onchange={(e) => change({ ...mix, rotate: { ...mix.rotate, layout: e.currentTarget.checked } })} /> Rotate layouts</label>
  <p class="muted">Today: {todayLine}</p>
{/if}
{#if error}<p role="alert">{error}</p>{/if}

<style>
  .row { flex-direction: row; align-items: center; gap: 10px; min-height: 44px; }
  input[type='checkbox'] { width: 22px; height: 22px; accent-color: var(--accent); }
  p { margin: 0; }
  .muted { color: var(--text-muted); font-size: 14px; }
  [role='alert'] { border: 2px solid var(--accent); border-radius: 12px; padding: 8px; }
</style>

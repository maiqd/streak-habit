<script lang="ts">
  import { toLocalDate } from '../domain/dates'
import { paintAppearance } from '../theme/appearance'
  import Sheet from './Sheet.svelte'
  import { builtInThemes } from '../theme/builtin'
  import { getActiveTheme, installTheme, listThemes, setActiveTheme, uninstallTheme } from '../theme/registry'

  let { storage, locked = false, onchange }: { storage: Storage; locked?: boolean; onchange?: () => void } = $props()
  const MAX = 200_000
  let rev = $state(0) // bumped after every storage change so the derived lists re-read
  const themes = $derived.by(() => { void rev; return listThemes(storage) })
  const activeId = $derived.by(() => { void rev; return getActiveTheme(storage).id })
  let errors = $state<string[]>([])
  let url = $state('')
  let adding = $state(false)
  let menuFor = $state<string | null>(null)

  const gradient = (t: (typeof themes)[number]) => { const b = t.tokens.light.bg; return `linear-gradient(150deg, ${b[0]}, ${b[1] ?? b[0]} 50%, ${b[2] ?? b[1] ?? b[0]})` }
  const BUILT_IN = builtInThemes.map((p) => p.id)

  const scheme = () => (typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')

  function select(id: string) {
    errors = []
    try {
      setActiveTheme(storage, id)
      paintAppearance(document.documentElement, storage, scheme(), toLocalDate(new Date()))
    } catch { errors = ['Could not save the theme choice.'] }
    rev++
    onchange?.()
  }
  function uninstall(id: string, name: string) {
    errors = []
    try {
      const wasActive = activeId === id
      uninstallTheme(storage, id)
      if (wasActive) paintAppearance(document.documentElement, storage, scheme(), toLocalDate(new Date()))
    } catch { errors = [`Could not uninstall ${name}.`] }
    menuFor = null
    rev++
    onchange?.()
  }
  function install(text: string) {
    const r = installTheme(storage, text)
    errors = r.ok ? [] : r.errors
    if (r.ok) { adding = false; url = '' }
    rev++
    onchange?.()
  }
  async function fromFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const f = input.files?.[0]
    input.value = ''
    if (!f) return
    if (f.size > MAX) { errors = ['Theme file is larger than 200 KB.']; return }
    install(await f.text())
  }
  async function readCapped(res: Response): Promise<string> {
    const reader = res.body!.getReader()
    const chunks: Uint8Array[] = []
    let total = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.length
      if (total > MAX) { await reader.cancel(); throw new Error('too large') }
      chunks.push(value)
    }
    return new TextDecoder().decode(await new Blob(chunks as BlobPart[]).arrayBuffer())
  }
  async function fromUrl() {
    let u: URL
    try { u = new URL(url.trim()) } catch { errors = ['Enter a valid https address.']; return }
    if (u.protocol !== 'https:') { errors = ['Only https addresses can be used.']; return }
    let text: string
    try {
      const res = await fetch(u.href, { credentials: 'omit' })
      if (!res.ok || !res.body) throw new Error('bad response')
      text = await readCapped(res)
    } catch { errors = ['Could not download the theme.']; return }
    install(text)
  }
</script>

<svelte:window onclick={(e) => { if (menuFor && !(e.target as HTMLElement).closest('.menu, .more')) menuFor = null }} />

<ul class="themes">
  {#each themes as t (t.id)}
    <li>
      <button class="th" aria-pressed={t.id === activeId} aria-label={`Use ${t.name}`} onclick={() => select(t.id)}>
        <span class="dot" style:background={gradient(t)}><i style:background={t.tokens.light.accent}></i></span>
        <span class="nm">{t.name}</span>
      </button>
      {#if !BUILT_IN.includes(t.id)}
        <button class="more" aria-label={`${t.name} options`} aria-expanded={menuFor === t.id} onclick={() => (menuFor = menuFor === t.id ? null : t.id)}>⋯</button>
        {#if menuFor === t.id}<div class="menu"><button class="danger" onclick={() => uninstall(t.id, t.name)} aria-label={`Uninstall ${t.name}`}>Uninstall</button></div>{/if}
      {/if}
    </li>
  {/each}
  <li><button class="th add" aria-label="Add theme" onclick={() => { adding = true; errors = [] }}><span class="dot">+</span><span class="nm">Add</span></button></li>
</ul>
{#if errors.length && !adding}
  <div role="alert"><ul class="errs">{#each errors as e, i (i)}<li>{e}</li>{/each}</ul></div>
{/if}

{#if adding}
  <Sheet title="Add a theme" onclose={() => { adding = false; errors = [] }}>
    {#if locked}<p class="locked">Themes can't be added while your saved data has a problem. Fix that on the home screen first.</p>{/if}
    <label class="drop" class:off={locked}><b>Install from file</b><span>.json, up to 200 KB</span><input type="file" aria-label="Install from file" accept="application/json,.json" disabled={locked} onchange={fromFile} /></label>
    <p class="or">or</p>
    <label class="url">Theme URL <input type="url" bind:value={url} placeholder="https://example.com/theme.json" /></label>
    {#if errors.length}
      <div role="alert"><ul class="errs">{#each errors as e, i (i)}<li>{e}</li>{/each}</ul></div>
    {/if}
    <div class="actions">
      <button onclick={() => { adding = false; errors = [] }}>Cancel</button>
      <button class="primary" disabled={locked} onclick={fromUrl}>Install from URL</button>
    </div>
  </Sheet>
{/if}

<style>
  .themes { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px 8px; }
  .themes > li { position: relative; display: flex; justify-content: center; }
  .th { background: none; border: 0; padding: 0; min-height: 44px; color: var(--text); font: 600 12px var(--font-body, inherit); cursor: pointer; display: flex; flex-direction: column; align-items: center; gap: 6px; }
  .dot { position: relative; width: 62px; height: 62px; border-radius: 50%; border: 2px solid color-mix(in srgb, var(--text) 14%, transparent); box-sizing: border-box; display: grid; place-items: center; font-size: 28px; color: var(--text-muted); }
  .dot i { position: absolute; right: 2px; bottom: 2px; width: 22px; height: 22px; border-radius: 50%; border: 2px solid var(--panel); }
  .th[aria-pressed='true'] .dot { outline: 3px solid var(--accent); outline-offset: 3px; }
  .th[aria-pressed='true'] .dot::before { content: '✓'; position: absolute; inset: 0; display: grid; place-items: center; font-size: 20px; font-weight: 800; color: #fff; text-shadow: 0 1px 3px #0008; }
  .add .dot { border: 2px dashed var(--ring); }
  .nm { text-align: center; line-height: 1.15; }
  @media (prefers-reduced-motion: no-preference) { .dot { transition: transform 250ms cubic-bezier(0.34, 1.56, 0.64, 1); } .th:active .dot { transform: scale(0.92); } }
  .more { position: absolute; top: -4px; right: 2px; width: 26px; height: 26px; border-radius: 50%; background: var(--panel); border: 1px solid var(--ring); color: var(--text); cursor: pointer; padding: 0; line-height: 1; }
  .menu { position: absolute; top: 24px; right: -4px; z-index: 4; background: var(--panel); border: 1px solid var(--ring); border-radius: 14px; padding: 4px; box-shadow: 0 10px 30px #0004; }
  .menu button { min-height: 44px; padding: 0 14px; border: 0; background: none; font: inherit; font-weight: 600; color: var(--text); border-radius: 10px; cursor: pointer; white-space: nowrap; }
  .menu .danger { color: var(--risk); }
  .errs { list-style: none; margin: 0; padding: 0; }
  [role='alert'] { border: 2px solid var(--risk); color: var(--risk); border-radius: 12px; padding: 8px 12px; font-size: 14px; }
  .drop { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-height: 96px; border: 2px dashed var(--ring); border-radius: 18px; color: var(--text-muted); cursor: pointer; text-align: center; }
  .drop b { color: var(--text); }
  .drop input { max-width: 100%; margin-top: 4px; font-size: 13px; }
  .drop.off, .actions button:disabled { opacity: 0.5; cursor: not-allowed; }
  .locked { margin: 0; }
  .or { margin: 0; text-align: center; color: var(--text-muted); font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; }
  .url { display: flex; flex-direction: column; gap: 4px; }
  .url input { font: inherit; min-height: 48px; padding: 0 16px; border-radius: 14px; border: 1.5px solid var(--ring); background: var(--bg-1); color: var(--text); width: 100%; box-sizing: border-box; }
  .actions { display: flex; gap: 8px; }
  .actions button { flex: 1; min-height: 44px; border-radius: 999px; border: 1px solid var(--ring); background: transparent; color: var(--text); font: inherit; font-weight: 600; cursor: pointer; }
  .actions .primary { background: var(--accent); border-color: var(--accent); color: var(--accent-text); }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

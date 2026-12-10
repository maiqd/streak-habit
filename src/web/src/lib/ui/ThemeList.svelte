<script lang="ts">
  import { toLocalDate } from '../domain/dates'
import { paintAppearance } from '../theme/appearance'
  import { getActiveTheme, installTheme, listThemes, setActiveTheme, uninstallTheme } from '../theme/registry'

  let { storage }: { storage: Storage } = $props()
  const MAX = 200_000
  let rev = $state(0) // bumped after every storage change so the derived lists re-read
  const themes = $derived.by(() => { void rev; return listThemes(storage) })
  const activeId = $derived.by(() => { void rev; return getActiveTheme(storage).id })
  let errors = $state<string[]>([])
  let url = $state('')

  const scheme = () => (typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')

  function select(id: string) {
    errors = []
    try {
      setActiveTheme(storage, id)
      paintAppearance(document.documentElement, storage, scheme(), toLocalDate(new Date()))
    } catch { errors = ['Could not save the theme choice.'] }
    rev++
  }
  function uninstall(id: string, name: string) {
    errors = []
    try {
      const wasActive = activeId === id
      uninstallTheme(storage, id)
      if (wasActive) paintAppearance(document.documentElement, storage, scheme(), toLocalDate(new Date()))
    } catch { errors = [`Could not uninstall ${name}.`] }
    rev++
  }
  function install(text: string) {
    const r = installTheme(storage, text)
    errors = r.ok ? [] : r.errors
    rev++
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

<ul>
  {#each themes as t (t.id)}
    <li>
      <span class="name">{t.name}{#if t.id === activeId} <strong class="badge">Active</strong>{/if}</span>
      {#if t.id !== activeId}<button onclick={() => select(t.id)} aria-label={`Use ${t.name}`}>Use</button>{/if}
      {#if !['dawn', 'high-contrast', 'sunrise'].includes(t.id)}<button onclick={() => uninstall(t.id, t.name)} aria-label={`Uninstall ${t.name}`}>Uninstall</button>{/if}
    </li>
  {/each}
</ul>

<label class="file">Install from file <input type="file" accept="application/json,.json" onchange={fromFile} /></label>
<div class="url">
  <label>Theme URL <input type="url" bind:value={url} placeholder="https://" /></label>
  <button onclick={fromUrl}>Install from URL</button>
</div>
{#if errors.length}
  <div role="alert"><ul>{#each errors as e, i (i)}<li>{e}</li>{/each}</ul></div>
{/if}

<style>
  ul { list-style: none; margin: 0; padding: 0; }
  li { display: flex; align-items: center; gap: 8px; min-height: 44px; }
  .name { flex: 1; }
  .badge { margin-left: 6px; padding: 2px 10px; border-radius: 999px; background: var(--accent); color: var(--accent-text); font-size: 12px; }
  li { border-bottom: 1px solid var(--track); }
  li:last-child { border-bottom: 0; }
  button { min-height: 44px; padding: 0 16px; border-radius: 999px; border: 1px solid var(--ring); background: transparent; color: var(--text); font: inherit; font-weight: 600; cursor: pointer; }
  label { display: flex; flex-direction: column; gap: 4px; margin-top: 8px; }
  input { font: inherit; color: var(--text); }
  input[type='url'] { min-height: 44px; box-sizing: border-box; padding: 0 14px; border-radius: 12px; border: 1px solid var(--ring); background: var(--track); }
  input[type='url']::placeholder { color: var(--text-muted); }
  .url { display: flex; gap: 8px; align-items: flex-end; }
  .url button { flex: none; }
  .url label { flex: 1; margin: 0; }
  [role='alert'] { margin-top: 8px; border: 2px solid var(--accent); border-radius: 12px; padding: 8px; }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

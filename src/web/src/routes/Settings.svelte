<script lang="ts">
  import { mergeDocs, parseImport, previewMerge, type MergePreview } from '../lib/domain/transfer'
  import type { StreakDoc } from '../lib/domain/types'
  import { downloadExport } from '../lib/exportDownload'
  import { router } from '../lib/router.svelte'
  import type { createStore } from '../lib/store.svelte'
  import Legend from '../lib/ui/Legend.svelte'
  import ThemeList from '../lib/ui/ThemeList.svelte'

  let { store, storage = localStorage }: { store: ReturnType<typeof createStore>; storage?: Storage } = $props()
  let error = $state('')
  let pending = $state<{ doc: StreakDoc; preview: MergePreview; now: Date } | null>(null)
  let legend = $state(false)

  async function pick(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const f = input.files?.[0]
    input.value = ''
    pending = null
    error = ''
    if (!f) return
    const r = parseImport(await f.text())
    if (!r.ok) { error = r.error; return }
    const now = store.now
    pending = { doc: r.doc, now, preview: previewMerge(store.doc, r.doc, now) }
  }
  function confirm() {
    if (!pending) return
    const { doc: incoming, now, preview } = pending
    pending = null
    // The doc may have changed since the file was picked; apply only what the user saw.
    if (JSON.stringify(previewMerge(store.doc, incoming, now)) !== JSON.stringify(preview)) {
      error = 'Your data changed since you picked the file. Pick it again.'
      return
    }
    store.dispatch((d) => mergeDocs(d, incoming, now))
  }
</script>

<main>
  <header>
    <button onclick={() => router.go('/')}>Back</button>
    <h1>Settings</h1>
    <button onclick={() => (legend = true)} aria-label="What the circles mean">?</button>
  </header>

  <section>
    <h2>Export</h2>
    <p>Save all your habits to a file.</p>
    <button class="primary" disabled={!!store.loadError} onclick={() => downloadExport(store)}>Export data</button>
  </section>

  <section>
    <h2>Import</h2>
    {#if store.loadError}
      <p>Import is unavailable while your saved data has a problem. Fix that on the home screen first.</p>
    {/if}
    <label>Import from file <input type="file" accept="application/json,.json" disabled={!!store.loadError} onchange={pick} /></label>
    {#if error}<p role="alert">{error}</p>{/if}
    {#if pending}
      {@const p = pending.preview}
      <p>{p.subjectsAdded} habit added, {p.subjectsReplaced} replaced; {p.entriesAdded} entries added, {p.entriesReplaced} replaced.</p>
      <button class="primary" onclick={confirm}>Confirm import</button>
      <button onclick={() => (pending = null)}>Cancel</button>
    {/if}
  </section>

  <section>
    <h2>Themes</h2>
    <ThemeList {storage} />
  </section>
</main>

{#if legend}<Legend onClose={() => (legend = false)} />{/if}

<style>
  main { max-width: 480px; margin: 0 auto; padding: 16px; color: var(--text); display: flex; flex-direction: column; gap: 16px; }
  header { display: flex; align-items: center; gap: 8px; }
  h1 { flex: 1; margin: 0; font-family: var(--font-display); }
  section { background: var(--panel); border-radius: var(--radius-panel); padding: 16px; display: flex; flex-direction: column; gap: 8px; }
  h2 { margin: 0; font-family: var(--font-display); }
  p { margin: 0; }
  label { display: flex; flex-direction: column; gap: 4px; }
  input { min-height: 44px; font: inherit; color: var(--text); }
  button { min-height: 44px; min-width: 44px; padding: 0 16px; border-radius: 999px; border: 1px solid var(--text-muted); background: transparent; color: var(--text); font: inherit; font-weight: 600; cursor: pointer; }
  button.primary { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }
  [role='alert'] { border: 2px solid var(--accent); border-radius: 12px; padding: 8px; }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

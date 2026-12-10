<script lang="ts">
  import { mergeDocs, parseImport, previewMerge, type MergePreview } from '../lib/domain/transfer'
  import type { StreakDoc } from '../lib/domain/types'
  import { downloadExport } from '../lib/exportDownload'
  import { router } from '../lib/router.svelte'
  import type { createStore } from '../lib/store.svelte'
  import Legend from '../lib/ui/Legend.svelte'
  import DailyMix from '../lib/ui/DailyMix.svelte'
  import LayoutPicker from '../lib/ui/LayoutPicker.svelte'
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
    <h2>Account</h2>
    <p class="muted">Your habits live on this device. Sign in to sync them across devices (coming soon).</p>
    <button class="primary" onclick={() => router.go('/login')}>Sign in</button>
  </section>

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

  <section>
    <h2>Layout</h2>
    <LayoutPicker {storage} />
  </section>

  <section>
    <h2>Daily mix</h2>
    <DailyMix {storage} />
  </section>
</main>

{#if legend}<Legend onClose={() => (legend = false)} />{/if}

<style>
  main { max-width: 480px; margin: 0 auto; padding: calc(env(safe-area-inset-top, 0px) + 16px) 16px calc(env(safe-area-inset-bottom, 0px) + 32px); color: var(--text); display: flex; flex-direction: column; gap: 16px; }
  header { display: flex; align-items: center; gap: 8px; }
  h1 { flex: 1; margin: 0; font-family: var(--font-display); font-size: 36px; font-weight: 400; }
  section { background: var(--panel); border-radius: var(--radius-panel); padding: 20px; display: flex; flex-direction: column; gap: 12px; animation: in 450ms ease-out both; }
  section:nth-of-type(2) { animation-delay: 60ms; } section:nth-of-type(3) { animation-delay: 120ms; } section:nth-of-type(4) { animation-delay: 180ms; } section:nth-of-type(5) { animation-delay: 240ms; } section:nth-of-type(6) { animation-delay: 300ms; }
  @keyframes in { from { opacity: 0; transform: translateY(12px); } }
  .muted { color: var(--text-muted); font-size: 14px; }
  h2 { margin: 0; font-family: var(--font-display); font-size: 26px; font-weight: 400; }
  p { margin: 0; }
  label { display: flex; flex-direction: column; gap: 4px; }
  input { font: inherit; color: var(--text); }
  button { min-height: 44px; min-width: 44px; padding: 0 20px; border-radius: 999px; border: 1px solid var(--ring); transition: transform 120ms; background: transparent; color: var(--text); font: inherit; font-weight: 600; cursor: pointer; }
  button:active:not(:disabled) { transform: scale(0.96); }
  button:disabled { opacity: 0.5; cursor: not-allowed; }
  button.primary { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }
  [role='alert'] { border: 2px solid var(--accent); border-radius: 12px; padding: 8px; }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

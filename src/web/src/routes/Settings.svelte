<script lang="ts">
  import { mergeDocs, parseImport, previewMerge, type MergePreview } from '../lib/domain/transfer'
  import type { StreakDoc } from '../lib/domain/types'
  import { downloadExport, EXPORT_FAILED } from '../lib/exportDownload'
  import { router } from '../lib/router.svelte'
  import type { createReminders } from '../lib/reminders.svelte'
  import type { createStore } from '../lib/store.svelte'
  import type { createSync } from '../lib/sync.svelte'
  import Legend from '../lib/ui/Legend.svelte'
  import DailyMix from '../lib/ui/DailyMix.svelte'
  import LayoutPicker from '../lib/ui/LayoutPicker.svelte'
  import LookStrip from '../lib/ui/LookStrip.svelte'
  import Reminders from '../lib/ui/Reminders.svelte'
  import SignOutSheet from '../lib/ui/SignOutSheet.svelte'
  import ThemeList from '../lib/ui/ThemeList.svelte'
  import { auth } from '../lib/auth.svelte'

  let { store, sync, reminders, storage = localStorage }: { store: ReturnType<typeof createStore>; sync: ReturnType<typeof createSync>; reminders: ReturnType<typeof createReminders>; storage?: Storage } = $props()
  const MAX_IMPORT = 20_000_000 // years of daily entries for many habits stay well below this
  let error = $state('')
  let pending = $state<{ doc: StreakDoc; preview: MergePreview; now: Date } | null>(null)
  let legend = $state(false)
  let signingOut = $state(false)
  let accountError = $state('')
  const email = $derived(store.doc.sync?.email ?? auth.email)
  // Still holding an account's habits, but no longer signed in to it.
  const expired = $derived(!!store.doc.sync && auth.status === 'signed-out')
  const syncLine = $derived.by(() => {
    if (sync.status === 'error') return sync.error
    if (expired) return 'Sign in again to keep syncing'
    if (sync.status === 'syncing') return 'Syncing'
    if (sync.status === 'offline') return 'Offline. Changes are saved on this device.'
    const n = sync.pendingCount
    if (store.doc.sync && n > 0) return `Waiting to upload ${n} ${n === 1 ? 'change' : 'changes'}`
    return store.doc.sync && sync.status === 'idle' ? 'Up to date' : ''
  })
  let rev = $state(0) // bumped when an appearance setting changes, so the look strip re-reads

  async function signOut(): Promise<string | null> {
    const r = await sync.signOut()
    if (!r.ok) return r.error
    signingOut = false
    return null
  }
  function remove() {
    accountError = sync.removeFromDevice() ? '' : 'Could not save your unsent changes, so nothing was removed. Free up some space and try again.'
  }

  async function pick(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const f = input.files?.[0]
    input.value = ''
    pending = null
    error = ''
    if (!f) return
    if (f.size > MAX_IMPORT) { error = 'File is larger than 20 MB.'; return }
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
    <h2>Appearance</h2>
    <LookStrip {storage} {rev} />
    <DailyMix {storage} onchange={() => rev++} />
    <h3>Theme</h3>
    <ThemeList {storage} locked={!!store.loadError} onchange={() => rev++} />
    <h3>Layout</h3>
    <LayoutPicker {storage} onchange={() => rev++} />
  </section>

  <section>
    <h2>Your data</h2>
    <p class="muted">{store.doc.sync ? 'Your habits are in your account and on this device. You can still save a copy.' : 'Everything lives on this device. Back it up whenever you like.'}</p>
    <div class="two">
      <button class="big primary" aria-label="Export data" disabled={!!store.loadError} onclick={() => (error = downloadExport(store) ? '' : EXPORT_FAILED)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M5 20h14" /></svg>Export data<small>Save a file</small>
      </button>
      <label class="big" class:off={!!store.loadError}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5M5 20h14" /></svg>Import<small>From a file</small>
        <input class="sr" type="file" aria-label="Import from file" accept="application/json,.json" disabled={!!store.loadError} onchange={pick} />
      </label>
    </div>
    {#if store.loadError}
      <p>Import is unavailable while your saved data has a problem. Fix that on the home screen first.</p>
    {/if}
    {#if error}<p role="alert">{error}</p>{/if}
    {#if pending}
      {@const p = pending.preview}
      <p>{p.subjectsAdded} habit added, {p.subjectsReplaced} replaced; {p.entriesAdded} entries added, {p.entriesReplaced} replaced.</p>
      <div class="two">
        <button class="primary" onclick={confirm}>Confirm import</button>
        <button onclick={() => (pending = null)}>Cancel</button>
      </div>
    {/if}
  </section>

  <section>
    <h2>Reminders</h2>
    <Reminders {reminders} />
  </section>

  <section class="account">
    {#if email}
      <div class="who">
        <p>{email}</p>
        {#if syncLine}<p class="muted" role="status">{syncLine}</p>{/if}
        {#if accountError}<p role="alert">{accountError}</p>{/if}
      </div>
      {#if expired}
        <button onclick={() => router.go('/login')}>Sign in again</button>
        <button onclick={remove}>Remove from this device</button>
      {:else}
        <button onclick={() => (signingOut = true)}>Sign out</button>
      {/if}
    {:else}
      <p class="muted">Your habits live on this device. Sign in to sync them across devices.</p>
      <button onclick={() => router.go('/login')}>Sign in</button>
    {/if}
  </section>
</main>

{#if signingOut}<SignOutSheet removes={!!store.doc.sync} onConfirm={signOut} onClose={() => (signingOut = false)} />{/if}
{#if legend}<Legend onClose={() => (legend = false)} />{/if}

<style>
  main { max-width: 480px; margin: 0 auto; padding: calc(env(safe-area-inset-top, 0px) + 16px) 16px calc(env(safe-area-inset-bottom, 0px) + 32px); color: var(--text); display: flex; flex-direction: column; gap: 16px; }
  header { display: flex; align-items: center; gap: 8px; }
  h1 { flex: 1; margin: 0; font-family: var(--font-display); font-size: 36px; font-weight: 400; }
  section { background: var(--panel); border-radius: var(--radius-panel); padding: 20px; display: flex; flex-direction: column; gap: 12px; animation: in 450ms ease-out both; }
  section:nth-of-type(2) { animation-delay: 60ms; } section:nth-of-type(3) { animation-delay: 120ms; } section:nth-of-type(4) { animation-delay: 180ms; }
  @keyframes in { from { opacity: 0; transform: translateY(12px); } }
  .muted { color: var(--text-muted); font-size: 14px; }
  h3 { margin: 4px 0 -4px; font: 700 11px var(--font-body); letter-spacing: 0.14em; text-transform: uppercase; color: var(--text-muted); }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .big { position: relative; min-height: 76px; border-radius: 18px; padding: 0 8px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; border: 1.5px solid var(--ring); background: transparent; color: var(--text); font: 700 15px var(--font-body); cursor: pointer; }
  .big.primary { background: var(--accent); border-color: var(--accent); color: var(--accent-text); }
  .big svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .big small { font-weight: 400; font-size: 12px; opacity: 0.8; }
  .big.off { opacity: 0.5; cursor: not-allowed; }
  .sr { position: absolute; inset: 0; opacity: 0; cursor: inherit; }
  .big:has(.sr:focus-visible) { outline: 3px solid var(--accent); outline-offset: 2px; }
  .account { flex-direction: row; flex-wrap: wrap; align-items: center; padding: 14px 18px; }
  .who { flex: 1 1 200px; min-width: 0; display: flex; flex-direction: column; gap: 2px; overflow-wrap: anywhere; }
  .account > p { flex: 1; font-size: 13.5px; }
  .account button { min-height: 40px; padding: 0 16px; }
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

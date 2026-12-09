<script lang="ts">
  import { addSubject, dismissNudge, deleteSubject, editSubject, markSeen, moveSubject, setAmount, spendFire, toggleToday } from '../lib/domain/actions'
  import { shouldShowNudge } from '../lib/domain/transfer'
  import type { LocalDate } from '../lib/domain/types'
  import { downloadExport } from '../lib/exportDownload'
  import { router } from '../lib/router.svelte'
  import type { createStore } from '../lib/store.svelte'
  import AmountSheet from '../lib/ui/AmountSheet.svelte'
  import ExportNudge from '../lib/ui/ExportNudge.svelte'
  import FireExplainer from '../lib/ui/FireExplainer.svelte'
  import FireSheet from '../lib/ui/FireSheet.svelte'
  import HabitSheet from '../lib/ui/HabitSheet.svelte'
  import Legend from '../lib/ui/Legend.svelte'
  import Welcome from '../lib/ui/Welcome.svelte'
  import SunListView from '../views/sun-list/SunListView.svelte'

  let { store }: { store: ReturnType<typeof createStore> } = $props()
  const errorText = {
    corrupt: 'Your saved data could not be read. It is kept as a backup and nothing was deleted.',
    'newer-version': 'Your saved data comes from a newer version of Streak. Nothing was changed or saved.',
    unavailable: 'Storage is unavailable, so changes will not be saved.',
  }
  const OPEN_KEY = 'streak.openHabit'
  const read = () => { try { return localStorage.getItem(OPEN_KEY) } catch { return null } }
  let stored = $state(read())
  // Fall back to the first habit when the remembered one is gone.
  const openId = $derived(store.vm.habits.find((h) => h.subject.id === stored)?.subject.id ?? store.vm.habits[0]?.subject.id ?? null)

  type Sheet =
    | { kind: 'amount' | 'edit'; id: string }
    | { kind: 'fire'; id: string; date: LocalDate }
    | { kind: 'add' | 'legend' | 'explainer' }
  let sheet = $state<Sheet | null>(null)
  const sheetId = $derived(sheet && 'id' in sheet ? sheet.id : undefined)
  const fireDate = $derived(sheet?.kind === 'fire' ? sheet.date : '')
  const target = $derived(store.vm.habits.find((h) => h.subject.id === sheetId))

  let toast = $state<{ text: string; canUndo: boolean } | null>(null)
  // Runs a write, then compares banked fires before and after (via the view model) to detect an earned fire.
  function write(id: string, text: string, update: Parameters<typeof store.dispatch>[0]) {
    const before = store.vm.habits.find((x) => x.subject.id === id)?.state.fires ?? 0
    const token = store.dispatch(update)
    const earned = (store.vm.habits.find((x) => x.subject.id === id)?.state.fires ?? 0) > before
    const explain = earned && !store.doc.fireExplainerSeen
    if (explain) sheet = { kind: 'explainer' }
    toast = { text: earned ? 'Fire earned' : text, canUndo: token !== undefined } // a fresh object per tap restarts the timer
  }
  const closeSheet = () => (sheet = null)
  const actions = {
    toggleToday: (id: string) => {
      const h = store.vm.habits.find((x) => x.subject.id === id)
      if (h) write(id, `${h.subject.name} ${h.state.todayDone ? 'cleared' : 'done'}`, (d, n) => toggleToday(d, id, n))
    },
    openAmount: (id: string) => (sheet = { kind: 'amount', id }),
    edit: (id: string) => (sheet = { kind: 'edit', id }),
    legend: () => (sheet = { kind: 'legend' }),
    undo: () => { store.undo() },
    openHabit: (id: string) => {
      stored = id
      try { localStorage.setItem(OPEN_KEY, id) } catch { /* storage unavailable */ }
    },
    spendFire: (id: string, date: LocalDate) => (sheet = { kind: 'fire', id, date }),
    add: () => (sheet = { kind: 'add' }),
  }
  function submitAmount(id: string, name: string, value: number) {
    write(id, `${name} updated`, (d, n) => setAmount(d, id, value, n))
    if (sheet?.kind === 'amount') closeSheet()
  }
  function dismissExplainer() {
    store.dispatch((d, n) => markSeen(d, 'fireExplainer', n))
    closeSheet()
  }
</script>

{#if store.loadError}
  <div class="banner" role="alert">
    {#if store.loadError === 'corrupt' && store.backupFailed}
      <p>Your saved data could not be read, and a backup copy could not be made. Nothing was deleted or changed.</p>
    {:else}
      <p>{errorText[store.loadError]}</p>
      {#if store.loadError === 'corrupt'}<button onclick={() => store.startFresh()}>Start fresh</button>{/if}
    {/if}
  </div>
{/if}
{#if !store.loadError && shouldShowNudge(store.doc, store.now)}
  <ExportNudge onExport={() => downloadExport(store)} onDismiss={() => store.dispatch((d, n) => dismissNudge(d, n))} />
{/if}
<SunListView vm={store.vm} {actions} {openId} {toast} />

<a class="settings" href="#/settings">Settings</a>

{#if !store.doc.onboardingSeen}
  <Welcome onAddHabit={actions.add} onDismiss={() => store.dispatch((d, n) => markSeen(d, 'onboarding', n))} />
{/if}

{#if sheet?.kind === 'amount' && target}
  <AmountSheet habit={target} onSubmit={(v) => submitAmount(target.subject.id, target.subject.name, v)} onClose={closeSheet} />
{:else if sheet?.kind === 'add'}
  <HabitSheet mode="add" onClose={closeSheet} onSave={(input) => { store.dispatch((d, n) => addSubject(d, input, n)); closeSheet() }} />
{:else if sheet?.kind === 'edit' && target}
  <HabitSheet mode="edit" habit={target} today={store.vm.today} onClose={closeSheet}
    onSave={(input) => { store.dispatch((d, n) => editSubject(d, target.subject.id, { name: input.name, unit: input.unit, goal: input.goal }, n)); closeSheet() }}
    onDelete={() => { store.dispatch((d, n) => deleteSubject(d, target.subject.id, n)); closeSheet() }}
    onMove={(dir) => void store.dispatch((d, n) => moveSubject(d, target.subject.id, dir, n))} />
{:else if sheet?.kind === 'fire' && target}
  <FireSheet date={fireDate} onClose={closeSheet} onConfirm={() => { store.dispatch((d, n) => spendFire(d, target.subject.id, fireDate, n)); closeSheet() }} />
{:else if sheet?.kind === 'legend'}
  <Legend onClose={closeSheet} />
{:else if sheet?.kind === 'explainer'}
  <FireExplainer onDismiss={dismissExplainer} />
{/if}

<style>
  .settings { display: flex; align-items: center; justify-content: center; min-height: 44px; margin: 16px auto; color: var(--text); font-weight: 600; }
  .banner { max-width: 480px; margin: 16px auto; border: 2px solid var(--accent); background: var(--panel); border-radius: 12px; padding: 12px; box-sizing: border-box; }
  .banner button { min-height: 44px; margin-top: 8px; padding: 0 16px; border-radius: 999px; border: 1px solid var(--text-muted); background: transparent; color: var(--text); font: inherit; font-weight: 600; cursor: pointer; }
</style>

<script lang="ts">
  import { markSeen, spendFire, toggleToday } from '../lib/domain/actions'
  import type { createStore } from '../lib/store.svelte'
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

  let toast = $state<{ text: string; canUndo: boolean } | null>(null)
  const actions = {
    toggleToday: (id: string) => {
      const h = store.vm.habits.find((x) => x.subject.id === id)
      if (!h) return
      const text = `${h.subject.name} ${h.state.todayDone ? 'cleared' : 'done'}`
      const token = store.dispatch((d, n) => toggleToday(d, id, n))
      toast = { text, canUndo: token !== undefined } // a fresh object per tap restarts the timer
    },
    setAmount: () => {}, // amount entry arrives with the sheets (Task 12)
    undo: () => { store.undo() },
    openHabit: (id: string) => {
      stored = id
      try { localStorage.setItem(OPEN_KEY, id) } catch { /* storage unavailable */ }
    },
    spendFire: (id: string, date: string) => void store.dispatch((d, n) => spendFire(d, id, date, n)),
    add: () => {}, // add-habit sheet arrives in Task 12
  }
</script>

{#if store.loadError}
  <div class="banner" role="alert">
    <p>{errorText[store.loadError]}</p>
    {#if store.loadError === 'corrupt'}<button onclick={() => store.startFresh()}>Start fresh</button>{/if}
  </div>
{/if}
<SunListView vm={store.vm} {actions} {openId} {toast} />

{#if !store.doc.onboardingSeen}
  <Welcome onAddHabit={() => {}} onDismiss={() => store.dispatch((d, n) => markSeen(d, 'onboarding', n))} />
{/if}

<style>
  .banner { max-width: 480px; margin: 16px auto; border: 2px solid var(--accent); background: var(--panel); border-radius: 12px; padding: 12px; box-sizing: border-box; }
  .banner button { min-height: 44px; margin-top: 8px; padding: 0 16px; border-radius: 999px; border: 1px solid var(--text-muted); background: transparent; color: var(--text); font: inherit; font-weight: 600; cursor: pointer; }
</style>

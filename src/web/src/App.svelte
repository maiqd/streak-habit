<script lang="ts">
  import { downloadExport, EXPORT_FAILED } from './lib/exportDownload'
  import { router } from './lib/router.svelte'
  import type { createReminders } from './lib/reminders.svelte'
  import type { createStore } from './lib/store.svelte'
  import type { createSync } from './lib/sync.svelte'
  import MergeSheet from './lib/ui/MergeSheet.svelte'
  import Home from './routes/Home.svelte'
  import Settings from './routes/Settings.svelte'
  import Login from './routes/Login.svelte'
  import UpdatePrompt from './lib/ui/UpdatePrompt.svelte'

  let exportError = $state('')
  let { store, sync, reminders }: { store: ReturnType<typeof createStore>; sync: ReturnType<typeof createSync>; reminders: ReturnType<typeof createReminders> } = $props()
</script>

{#if router.path === '/login'}<Login />{:else if router.path === '/settings'}<Settings {store} {sync} {reminders} />{:else}<Home {store} />{/if}
{#if sync.question}
  <MergeSheet question={sync.question} error={exportError || sync.error} onAnswer={(choice) => { exportError = ''; return sync.answer(choice) }} onExport={() => (exportError = downloadExport(store) ? '' : EXPORT_FAILED)} />
{/if}
<UpdatePrompt />

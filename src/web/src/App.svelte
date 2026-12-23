<script lang="ts">
  import { downloadExport } from './lib/exportDownload'
  import { router } from './lib/router.svelte'
  import type { createStore } from './lib/store.svelte'
  import type { createSync } from './lib/sync.svelte'
  import MergeSheet from './lib/ui/MergeSheet.svelte'
  import Home from './routes/Home.svelte'
  import Settings from './routes/Settings.svelte'
  import Login from './routes/Login.svelte'
  import UpdatePrompt from './lib/ui/UpdatePrompt.svelte'

  let { store, sync }: { store: ReturnType<typeof createStore>; sync: ReturnType<typeof createSync> } = $props()
</script>

{#if router.path === '/login'}<Login />{:else if router.path === '/settings'}<Settings {store} {sync} />{:else}<Home {store} />{/if}
{#if sync.question}
  <MergeSheet question={sync.question} error={sync.error} onAnswer={sync.answer} onExport={() => downloadExport(store)} />
{/if}
<UpdatePrompt />

<script lang="ts">
  import { router } from './lib/router.svelte'
  import type { createStore } from './lib/store.svelte'
  import Home from './routes/Home.svelte'
  import Settings from './routes/Settings.svelte'
  import Login from './routes/Login.svelte'
  import UpdatePrompt from './lib/ui/UpdatePrompt.svelte'

  let { store }: { store: ReturnType<typeof createStore> } = $props()
</script>

{#if router.path === '/login'}<Login />{:else if router.path === '/settings'}<Settings {store} />{:else}<Home {store} />{/if}
<UpdatePrompt />

<script lang="ts">
  import { router } from './lib/router.svelte'
  import type { createStore } from './lib/store.svelte'
  import Home from './routes/Home.svelte'
  import Login from './routes/Login.svelte'

  let { store }: { store: ReturnType<typeof createStore> } = $props()
</script>

{#if router.path === '/login'}<Login />{:else}<Home {store} />{/if}

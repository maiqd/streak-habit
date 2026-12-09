<script lang="ts">
  import { markSeen } from '../lib/domain/actions'
  import type { createStore } from '../lib/store.svelte'
  import Welcome from '../lib/ui/Welcome.svelte'

  let { store }: { store: ReturnType<typeof createStore> } = $props()
  const errorText = {
    corrupt: 'Your saved data could not be read. It is kept as a backup and nothing was deleted.',
    'newer-version': 'Your saved data comes from a newer version of Streak. Nothing was changed or saved.',
    unavailable: 'Storage is unavailable, so changes will not be saved.',
  }
</script>

<main>
  {#if store.loadError}
    <div class="banner" role="alert">
      <p>{errorText[store.loadError]}</p>
      {#if store.loadError === 'corrupt'}<button onclick={() => store.startFresh()}>Start fresh</button>{/if}
    </div>
  {/if}
  <h1>{store.vm.headline}</h1>
  <ul>
    {#each store.vm.habits as h (h.subject.id)}
      <li>{h.subject.name}{#if h.amountLabel} <span class="muted">{h.amountLabel}</span>{/if}</li>
    {/each}
  </ul>
</main>

{#if !store.doc.onboardingSeen}
  <Welcome onAddHabit={() => {}} onDismiss={() => store.dispatch((d, n) => markSeen(d, 'onboarding', n))} />
{/if}

<style>
  main { padding: 24px; max-width: 480px; margin: 0 auto; }
  h1 { font-family: var(--font-display); font-size: 40px; margin: 0 0 16px; }
  ul { list-style: none; padding: 0; display: flex; flex-direction: column; gap: 8px; }
  li { background: var(--panel); border-radius: var(--radius-panel); padding: 16px; min-height: 44px; box-sizing: border-box; }
  .muted { color: var(--text-muted); }
  .banner { border: 2px solid var(--accent); background: var(--panel); border-radius: 12px; padding: 12px; margin-bottom: 16px; }
  .banner button { min-height: 44px; margin-top: 8px; padding: 0 16px; border-radius: 999px; border: 1px solid var(--text-muted); background: transparent; color: var(--text); font: inherit; font-weight: 600; cursor: pointer; }
</style>

<script lang="ts">
  import type { HabitVM } from '../../lib/viewModel'
  import { shortDate } from '../sun-list/labels'

  // Paused habits sit below the others in every layout. No tick circle: a tap opens the story, where Resume is.
  let { habits, onOpen }: { habits: HabitVM[]; onOpen: (id: string) => void } = $props()
</script>

{#if habits.length}
  <section>
    <h2 id="paused-title">Paused</h2>
    <ul aria-labelledby="paused-title">
      {#each habits as h (h.subject.id)}
        {@const since = shortDate(h.pausedSince!)}
        <li>
          <button aria-label="{h.subject.name}, paused since {since}" onclick={() => onOpen(h.subject.id)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7v10M15 7v10" /></svg>
            <span class="nm">{h.subject.name}<small>since {since}</small></span>
            <span class="n">{h.state.streak}</span>
          </button>
        </li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  section { margin-top: 28px; }
  h2 { margin: 0 4px 6px; font: 700 12px var(--font-body); letter-spacing: 0.14em; text-transform: uppercase; color: var(--text-muted); }
  ul { list-style: none; margin: 0; padding: 0; }
  button { width: 100%; min-height: 56px; padding: 6px 4px; display: flex; align-items: center; gap: 16px; text-align: left; background: none; border: 0; color: var(--text); font: inherit; cursor: pointer; }
  svg { flex: none; width: 36px; height: 36px; box-sizing: border-box; padding: 6px; border: 1.5px solid var(--text-muted); border-radius: var(--radius-circle, 50%); fill: none; stroke: var(--text-muted); stroke-width: 2.5; stroke-linecap: round; }
  .nm { flex: 1; min-width: 0; font-size: 17px; font-weight: 600; overflow-wrap: anywhere; }
  small { display: block; font-size: 13px; font-weight: 400; color: var(--text-muted); }
  .n { font-size: 20px; font-weight: 600; color: var(--text-muted); }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

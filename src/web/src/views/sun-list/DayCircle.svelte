<script lang="ts">
  import type { DayStatus } from '../../lib/domain/streak'
  import { longPress } from '../../lib/ui/longPress'
  let { status, intensity, label, onTap, onLongPress = () => {} }: { status: DayStatus; intensity: number; label: string; onTap?: () => void; onLongPress?: () => void } = $props()
</script>

{#snippet body()}
  {#if status === 'fire'}
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4-1-6 1-10z" fill="currentColor" /></svg>
  {/if}
{/snippet}

{#if status === 'before-start'}
  <span class="dc blank" aria-label={label} role="img"></span>
{:else if onTap}
  <button class="dc {status}" use:longPress={onLongPress} style:--i={status === 'done' ? Math.max(0.35, intensity) : 1} aria-label={label} onclick={onTap}>{@render body()}</button>
{:else}
  <span class="dc {status}" use:longPress={onLongPress} style:--i={status === 'done' ? Math.max(0.35, intensity) : 1} role="img" aria-label={label}>{@render body()}</span>
{/if}

<style>
  .dc { -webkit-touch-callout: none; user-select: none; width: 32px; height: 32px; border-radius: var(--radius-circle, 50%); box-sizing: border-box; display: grid; place-items: center; padding: 0; border: 0; background: transparent; color: var(--accent); }
  /* Visual circle stays 32px; the transparent pseudo-element extends the hit area to 48x48. */
  button.dc { cursor: pointer; position: relative; }
  button.dc::after { content: ''; position: absolute; inset: -8px; }
  .done { background: color-mix(in srgb, var(--accent) calc(var(--i) * 100%), transparent); }
  .fire { border: 3px solid var(--ring); }
  .today-open { border: 3px dashed var(--ring); }
  .missed { background: var(--track); }
  .future { background: var(--track); opacity: 0.45; }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

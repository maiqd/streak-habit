<script lang="ts">
  import type { DayStatus } from '../../lib/domain/streak'
  import { longPress } from '../../lib/ui/longPress'
  import Flame from './Flame.svelte'
  let { status, intensity, label, onTap, onLongPress = () => {} }: { status: DayStatus; intensity: number; label: string; onTap?: () => void; onLongPress?: () => void } = $props()
</script>

{#snippet body()}
  {#if status === 'fire'}<Flame />{/if}
{/snippet}

<!-- --dot sets the circle size and --pitch the tap cell; parents set them. The button's ::after widens the hit area to the pitch. -->
{#if status === 'before-start'}
  <span class="dc blank" aria-label={label} role="img"></span>
{:else if onTap}
  <button class="dc {status}" use:longPress={onLongPress} style:--i={status === 'done' ? Math.max(0.35, intensity) : 1} aria-label={label} onclick={onTap}>{@render body()}</button>
{:else}
  <span class="dc {status}" use:longPress={onLongPress} style:--i={status === 'done' ? Math.max(0.35, intensity) : 1} role="img" aria-label={label}>{@render body()}</span>
{/if}

<style>
  .dc { -webkit-touch-callout: none; user-select: none; width: var(--dot, 28px); height: var(--dot, 28px); font-size: calc(var(--dot, 28px) / 2); border-radius: var(--radius-circle, 50%); box-sizing: border-box; display: grid; place-items: center; padding: 0; border: 0; background: transparent; color: var(--accent); flex: none; }
  button.dc { cursor: pointer; position: relative; }
  button.dc::after { content: ''; position: absolute; inset: calc((var(--pitch, 44px) - var(--dot, 28px)) / -2); }
  .done { background: color-mix(in srgb, var(--accent) calc(var(--i) * 100%), transparent); }
  .fire { border: 2px solid var(--accent); }
  .today-open { border: 2px dashed var(--accent); }
  /* An outline with a short bar, so it differs from a missed day by shape too. */
  .paused { border: 1.5px solid var(--text-muted); background: linear-gradient(var(--text-muted), var(--text-muted)) center / 40% 2px no-repeat; }
  .missed { background: var(--track); }
  .future { background: var(--track); opacity: 0.5; }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

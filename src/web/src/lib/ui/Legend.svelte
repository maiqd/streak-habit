<script lang="ts">
  import DayCircle from '../../views/sun-list/DayCircle.svelte'
  import type { DayStatus } from '../domain/streak'
  import Sheet from './Sheet.svelte'
  let { onClose }: { onClose: () => void } = $props()
  const rows: { status: DayStatus; text: string }[] = [
    { status: 'done', text: 'Done' },
    { status: 'fire', text: 'Covered by a fire' },
    { status: 'today-open', text: 'Today, not done yet' },
    { status: 'missed', text: 'Missed (tap it to spend a fire, if you have one)' },
    { status: 'paused', text: 'Paused (your streak waits)' },
    { status: 'future', text: 'Upcoming' },
  ]
</script>

<Sheet title="What the circles mean" onclose={onClose}>
  <ul>
    {#each rows as r (r.status)}
      <li><span aria-hidden="true"><DayCircle status={r.status} intensity={1} label="" /></span><span>{r.text}</span></li>
    {/each}
  </ul>
</Sheet>

<style>
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
  li { display: flex; align-items: center; gap: 12px; min-height: 44px; }
</style>

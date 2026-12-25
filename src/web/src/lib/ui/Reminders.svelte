<script lang="ts">
  import type { createReminders } from '../reminders.svelte'
  import { router } from '../router.svelte'
  import Switch from './Switch.svelte'

  let { reminders }: { reminders: ReturnType<typeof createReminders> } = $props()

  const EXPLAIN = {
    install: 'To get reminders, add Streak to your Home Screen: tap Share, then Add to Home Screen. Open it from there and sign in again.',
    unsupported: "This browser can't show reminders.",
    blocked: "Notifications are blocked for Streak. Allow them in your device's settings, then come back.",
    unavailable: "Reminders aren't available right now.",
  }
  const HINT = 'You get one notification if habits are still unfinished.'
  // While it works, the switch shows where it is going.
  const checked = $derived(reminders.busy ? reminders.busy === 'on' : reminders.state === 'on')

  async function changeTime(e: Event & { currentTarget: HTMLInputElement }) {
    const input = e.currentTarget
    await reminders.setTime(input.value)
    input.value = reminders.time // the old one if saving failed
  }
</script>

{#if reminders.state === 'guest'}
  <p class="muted">Sign in to get reminders.</p>
  <button onclick={() => router.go('/login')}>Sign in</button>
{:else if reminders.state === 'stopped'}
  <p>Reminders stopped on this device.</p>
  <button disabled={!!reminders.busy} onclick={() => void reminders.turnOn()}>Turn on again</button>
{:else if reminders.state === 'on' || reminders.state === 'off'}
  <Switch {checked} disabled={!!reminders.busy} label="Daily reminder" hint={HINT} onchange={(on) => void (on ? reminders.turnOn() : reminders.turnOff())} />
  {#if reminders.state === 'on'}
    <label class="time"><b>Remind me at</b><input type="time" value={reminders.time} required onchange={changeTime} /></label>
    <p class="muted">The time applies to all your devices.</p>
  {/if}
{:else}
  <p class="muted">{EXPLAIN[reminders.state]}</p>
{/if}
{#if reminders.message}<p class="muted" role="status">{reminders.message}</p>{/if}
{#if reminders.error}<p role="alert">{reminders.error}</p>{/if}

<style>
  p { margin: 0; }
  .muted { color: var(--text-muted); font-size: 14px; }
  .time { display: flex; align-items: center; justify-content: space-between; gap: 14px; min-height: 48px; }
  input { min-height: 44px; padding: 0 14px; border-radius: 14px; border: 1.5px solid var(--ring); background: transparent; color: var(--text); color-scheme: inherit; font: 600 17px var(--font-body); }
  input:focus-visible, button:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
  button { align-self: flex-start; min-height: 44px; padding: 0 20px; border-radius: 999px; border: 1px solid var(--ring); background: transparent; color: var(--text); font: 600 15px var(--font-body); cursor: pointer; }
  button:active:not(:disabled) { transform: scale(0.96); }
  button:disabled { opacity: 0.5; cursor: not-allowed; }
  [role='alert'] { border: 2px solid var(--risk); color: var(--risk); border-radius: 12px; padding: 8px; }
</style>

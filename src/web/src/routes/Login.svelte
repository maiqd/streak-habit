<script lang="ts">
  import { router } from '../lib/router.svelte'
</script>

<main class="login">
  <h1>Streak</h1>
  <p class="tag">One tap a day. Don't break the chain.</p>
  <div class="card">
    <button class="alt" disabled>Continue with Google</button>
    <label>Email or username <input type="text" disabled autocomplete="username" /></label>
    <label>Password <input type="password" disabled autocomplete="current-password" /></label>
    <button class="alt" disabled>Sign in with a passkey</button>
    <p class="note">Accounts coming soon</p>
    <button class="primary" onclick={() => router.go('/')}>Use without login</button>
  </div>
</main>

<style>
  .login { min-height: 100svh; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: calc(env(safe-area-inset-top, 0px) + 24px) 24px 24px; box-sizing: border-box; }
  h1 { font-family: var(--font-display); font-size: 56px; margin: 0; }
  .tag { color: var(--text-muted); margin-bottom: 16px; }
  .card { width: min(360px, 100%); display: flex; flex-direction: column; gap: 12px; background: var(--panel); border-radius: var(--radius-panel); padding: 24px; box-sizing: border-box; }
  label { display: flex; flex-direction: column; gap: 4px; font-size: 14px; color: var(--text-muted); text-align: left; }
  input { min-height: 44px; border-radius: 12px; border: 1px solid var(--ring); background: var(--track); color: var(--text); padding: 0 12px; font: inherit; }
  button { min-height: 44px; border-radius: 999px; border: 1px solid var(--text-muted); font: inherit; font-weight: 600; cursor: pointer; background: transparent; color: var(--text); }
  button.primary { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }
  button:disabled, input:disabled { opacity: 0.55; cursor: not-allowed; }
  .note { text-align: center; font-size: 14px; color: var(--text-muted); }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

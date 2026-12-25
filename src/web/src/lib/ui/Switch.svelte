<script lang="ts">
  // A labelled on/off row. A real checkbox with role=switch, so keyboard and screen readers get the native behaviour.
  let { checked, label, hint = '', disabled = false, onchange }: { checked: boolean; label: string; hint?: string; disabled?: boolean; onchange: (on: boolean) => void } = $props()
</script>

<label class="srow">
  <span class="m"><b>{label}</b>{#if hint}<small>{hint}</small>{/if}</span>
  <input type="checkbox" role="switch" {checked} {disabled} onchange={(e) => onchange(e.currentTarget.checked)} />
</label>

<style>
  .srow { display: flex; flex-direction: row; align-items: center; gap: 14px; min-height: 48px; cursor: pointer; }
  .m { flex: 1; display: flex; flex-direction: column; }
  small { color: var(--text-muted); font-size: 13.5px; line-height: 1.35; font-weight: 400; }
  input { appearance: none; flex: none; width: 52px; height: 30px; margin: 0; border-radius: 999px; background: var(--track); position: relative; cursor: pointer; border: 0; }
  input::after { content: ''; position: absolute; top: 3px; left: 3px; width: 24px; height: 24px; border-radius: 50%; background: var(--panel); box-shadow: 0 1px 4px #0004; }
  input:checked { background: var(--accent); }
  input:checked::after { transform: translateX(22px); }
  @media (prefers-reduced-motion: no-preference) { input { transition: background 200ms; } input::after { transition: transform 250ms cubic-bezier(0.34, 1.56, 0.64, 1); } }
  input:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>

<script lang="ts">
  import { toLocalDate } from '../domain/dates'
  import { effectiveAppearance, effectiveLayout, getMix } from '../theme/appearance'
  import { LAYOUT_NAMES } from './layoutNames'

  // What the app looks like right now. `rev` changes whenever a setting above changes, so this re-reads storage.
  let { storage, rev }: { storage: Storage; rev: number } = $props()
  const look = $derived.by(() => {
    void rev
    const today = toLocalDate(new Date())
    const { pack, fx } = effectiveAppearance(storage, today)
    const mix = getMix(storage)
    const c = pack.tokens[typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light']
    return {
      name: pack.name, text: c.text, muted: c.textMuted, accent: c.accent, flame2: c.flame2 ?? c.accent,
      bg: `linear-gradient(135deg, ${c.bg[0]}, ${c.bg[1] ?? c.bg[0]} 55%, ${c.bg[2] ?? c.bg[1] ?? c.bg[0]})`,
      sub: `${LAYOUT_NAMES[effectiveLayout(storage, today)]}${mix.on && mix.rotate.fx ? ` · ${fx.flame} flame · ${fx.tap} tap` : ''}`,
    }
  })
</script>

<section class="look" aria-label="Current look" style:background={look.bg} style:--lt={look.text} style:--lm={look.muted}>
  <span class="sun" style:background="radial-gradient(circle at 35% 30%, {look.flame2}, {look.accent})" style:--glow={look.accent}></span>
  <div><b>{look.name}</b><small>{look.sub}</small></div>
</section>

<style>
  .look { display: flex; align-items: center; gap: 14px; padding: 14px 16px; border-radius: calc(var(--radius-panel) * 0.7); border: 1px solid color-mix(in srgb, var(--text) 12%, transparent); }
  .sun { flex: none; width: 46px; height: 46px; border-radius: 50%; box-shadow: 0 0 0 8px color-mix(in srgb, var(--glow) 18%, transparent); }
  b { display: block; font: 400 24px/1.1 var(--font-display); color: var(--lt); }
  small { color: var(--lm); font-size: 13px; }
</style>

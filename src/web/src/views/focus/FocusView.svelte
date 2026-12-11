<script lang="ts">
  import Flame from '../sun-list/Flame.svelte'
  import TapCircle from '../sun-list/TapCircle.svelte'
  import AmountChip from '../shared/AmountChip.svelte'
  import RiskSummary from '../shared/RiskSummary.svelte'
  import ViewChrome from '../shared/ViewChrome.svelte'
  import type { ViewProps } from '../sun-list/SunListView.svelte'
  import type { HabitVM } from '../../lib/viewModel'

  const LOCK = 10
  const COMMIT = 72
  const FLY_MS = 220

  let { vm, actions, toast }: ViewProps = $props()
  // Start on the first habit still to do. Reset to a valid index if habits are removed.
  let picked = $state<number | null>(null)
  const n = $derived(vm.habits.length)
  const index = $derived(picked !== null && picked < n ? picked : Math.max(0, vm.habits.findIndex((h) => !h.state.todayDone)))
  const h = $derived(vm.habits[index])
  const next = $derived(n > 1 ? vm.habits[(index + 1) % n] : undefined)
  const risky = (habit: HabitVM) => vm.evening && vm.atRisk.includes(habit.subject.id)

  let dx = $state(0)
  let dragging = $state(false)
  let flying = $state(false)
  let startX = 0
  let startY = 0
  let tracking = false
  let locked = false
  let suppressClick = false

  const rot = $derived(Math.max(-12, Math.min(12, dx / 18)))
  const behind = $derived(0.94 + Math.min(1, Math.abs(dx) / 160) * 0.06)
  const doneStamp = $derived(Math.min(1, Math.max(0, dx) / COMMIT))
  const skipStamp = $derived(Math.min(1, Math.max(0, -dx) / COMMIT))

  let timer: ReturnType<typeof setTimeout> | undefined
  let flyTimer: ReturnType<typeof setTimeout> | undefined
  $effect(() => () => { clearTimeout(timer); clearTimeout(flyTimer) })

  function clearAdvance() { clearTimeout(timer) }

  function advance() {
    if (n < 2) return
    picked = (index + 1) % n
  }

  function settle() {
    dx = 0
    dragging = false
    flying = false
    tracking = false
    locked = false
  }

  function markDone() {
    clearAdvance()
    if (!h.state.todayDone) actions.toggleToday(h.subject.id)
    advance()
    settle()
  }

  function skip() {
    clearAdvance()
    advance()
    settle()
  }

  function rewind() {
    clearAdvance()
    if (n < 1) return
    picked = (index - 1 + n) % n
    settle()
  }

  function reduced() {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  }

  function finish(dir: number) {
    if (dir > 0) markDone()
    else skip()
  }

  function throwCard(dir: number) {
    if (n < 2 || reduced()) {
      finish(dir)
      return
    }
    flying = true
    dragging = false
    dx = dir * Math.max(320, typeof window === 'undefined' ? 320 : window.innerWidth)
    clearTimeout(flyTimer)
    flyTimer = setTimeout(() => finish(dir), FLY_MS)
  }

  // After a tap that completes the shown habit, move to the next undone one once the tap animation has played.
  function tap() {
    const wasDone = h.state.todayDone
    actions.toggleToday(h.subject.id)
    if (wasDone) return
    clearTimeout(timer)
    timer = setTimeout(() => {
      for (let i = 1; i < n; i++) {
        const j = (index + i) % n
        if (!vm.habits[j].state.todayDone) { picked = j; return }
      }
    }, 700)
  }

  function onDown(e: PointerEvent) {
    if (flying || e.button !== 0) return
    suppressClick = false
    tracking = true
    locked = false
    startX = e.clientX
    startY = e.clientY
    dx = 0
  }

  function onMove(e: PointerEvent) {
    if (!tracking || flying) return
    const x = e.clientX - startX
    const y = e.clientY - startY
    if (!locked) {
      if (Math.abs(x) < LOCK && Math.abs(y) < LOCK) return
      if (Math.abs(x) < LOCK || Math.abs(x) <= Math.abs(y)) {
        tracking = false
        return
      }
      locked = true
      dragging = true
      suppressClick = true
      const node = e.currentTarget as HTMLElement
      try { node.setPointerCapture?.(e.pointerId) } catch { /* capture is unavailable for this pointer */ }
    }
    dx = x
  }

  function onUp(e: PointerEvent) {
    if (!tracking) {
      if (locked) dragging = false
      return
    }
    tracking = false
    if (!locked) {
      dx = 0
      dragging = false
      return
    }
    const x = e.clientX - startX
    dragging = false
    locked = false
    if (Math.abs(x) < COMMIT) {
      dx = 0
      return
    }
    throwCard(x > 0 ? 1 : -1)
  }

  function onCancel() {
    tracking = false
    locked = false
    dragging = false
    if (!flying) dx = 0
  }

  function onClickCapture(e: MouseEvent) {
    if (!suppressClick) return
    suppressClick = false
    e.preventDefault()
    e.stopPropagation()
  }

  function onKey(e: KeyboardEvent) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
    const t = e.target
    if (t instanceof Element && t.closest('input, textarea, select, [contenteditable]')) return
    if (document.querySelector('[role="dialog"]')) return
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    if (!h || flying) return
    e.preventDefault()
    if (e.key === 'ArrowRight') markDone()
    else skip()
  }
</script>

<svelte:window onkeydown={onKey} />

<ViewChrome {vm} {actions} {toast} layout="focus">
  <RiskSummary {vm} />
  {#if h}
    <section class="focus">
      <div
        class="stack"
        data-testid="focus-stack"
        role="group"
        aria-label={h.subject.name}
        onpointerdown={onDown}
        onpointermove={onMove}
        onpointerup={onUp}
        onpointercancel={onCancel}
        onclickcapture={onClickCapture}
      >
        {#if next}
          <article class="card back" class:risk={risky(next)} aria-hidden="true" style:transform="scale({behind})">
            <p class="name">{next.subject.name}</p>
            <span class="streak"><Flame lit={next.state.streak > 0} />{next.state.streak} day streak</span>
          </article>
        {/if}
        <article
          class="card top"
          class:risk={risky(h)}
          class:snap={!dragging}
          style:transform="translateX({dx}px) rotate({rot}deg)"
        >
          <span class="stamp done" aria-hidden="true" style:opacity={doneStamp}>Done</span>
          <span class="stamp skip" aria-hidden="true" style:opacity={skipStamp}>Skip</span>
          <h2>{h.subject.name}</h2>
          <span class="streak" role="img" aria-label="Streak {h.state.streak}"><Flame lit={h.state.streak > 0} />{h.state.streak} day streak</span>
          <span class="big"><TapCircle kind={h.subject.type} done={h.state.todayDone} completion={h.completion} label="{h.subject.name}, mark {h.state.todayDone ? 'not done' : 'done'}" onTap={tap} /></span>
          <AmountChip habit={h} {actions} />
        </article>
      </div>
      <div class="nav">
        <button class="rewind" aria-label="Previous habit" onclick={rewind}>‹</button>
        <button class="skip" aria-label="Skip habit" onclick={skip}>✕</button>
        <button class="go" aria-label="Mark done and continue" onclick={markDone}>✓</button>
      </div>
      <div class="dots" aria-hidden="true">{#each vm.habits as x, i (x.subject.id)}<i class:d={x.state.todayDone} class:c={i === index}></i>{/each}</div>
    </section>
  {/if}
</ViewChrome>

<style>
  .focus { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 6px; padding-top: 10px; width: 100%; }
  .stack { position: relative; width: 100%; touch-action: pan-y; user-select: none; }
  .card { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 6px; width: 100%; box-sizing: border-box; padding: 18px 16px 22px; background: var(--panel); border-radius: var(--radius-panel); border: 1.5px solid transparent; box-shadow: 0 12px 28px color-mix(in srgb, var(--text) 16%, transparent); }
  .card.risk { border-color: var(--risk); }
  .back { position: absolute; inset: 0; pointer-events: none; transform-origin: center bottom; }
  .top { position: relative; z-index: 1; transform-origin: center bottom; }
  .top.snap { transition: transform 220ms ease; }
  @media (prefers-reduced-motion: reduce) { .top.snap { transition: none; } }
  .name, h2 { font: 400 36px/1.1 var(--font-display); margin: 12px 0 0; }
  .name { min-height: 2.2em; }
  .streak { display: inline-flex; align-items: center; gap: 4px; color: var(--text-muted); font-size: 15px; }
  .card.risk .streak { color: var(--risk); }
  .big { --size: 150px; margin: 14px 0; }
  .stamp { position: absolute; top: 16px; font-size: 13px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; border: 2px solid currentColor; border-radius: 8px; padding: 2px 8px; pointer-events: none; }
  .stamp.done { right: 14px; color: var(--accent); transform: rotate(12deg); }
  .stamp.skip { left: 14px; color: var(--text-muted); transform: rotate(-12deg); }
  .dots { display: flex; gap: 8px; margin-top: 14px; }
  .dots i { width: 9px; height: 9px; border-radius: 50%; background: var(--track); }
  .dots .d { background: var(--accent); }
  .dots .c { outline: 2px solid var(--text); outline-offset: 2px; }
  .nav { display: flex; gap: 14px; align-items: center; margin-top: 18px; }
  .nav button { width: 52px; height: 52px; border-radius: 50%; border: 1.5px solid var(--ring); background: none; color: var(--text); font: inherit; font-size: 22px; cursor: pointer; }
  .nav button:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
  .nav .rewind { width: 44px; height: 44px; font-size: 22px; }
  .nav .go { border-color: var(--accent); color: var(--accent); }
</style>

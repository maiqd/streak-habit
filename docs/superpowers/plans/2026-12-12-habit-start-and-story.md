# Habit Start and Habit Story Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the dual-mode HabitSheet with a full-screen Start a habit ritual and a history-first Habit story sheet, without changing domain rules or auto-logging today on create.

**Architecture:** Add `FullScreen.svelte` (modal shell with the same focus/Escape contract as `Sheet`). Build `StartHabit.svelte` on that shell and `HabitStory.svelte` on `Sheet`. Wire them from `Home.svelte` in place of `HabitSheet`, then delete `HabitSheet.svelte`. Domain actions (`addSubject`, `editSubject`, `moveSubject`, `deleteSubject`) stay unchanged.

**Tech Stack:** Svelte 5, TypeScript (strict), vitest + @testing-library/svelte (jsdom). Commands from `src/web`: `npm test`, `npm run check`.

**Spec:** `docs/superpowers/specs/2026-12-12-habit-start-and-story-design.md`

## Global Constraints

- No `StreakDoc` / schema / sync changes; no new subject fields (no icons/colours).
- Type is chosen only on create; Habit story shows type as read-only text.
- Create does not write today’s entry; today’s circle stays empty after Start.
- Goal validation uses existing `parseAmount` (0…1_000_000); empty name → `Give the habit a name`; bad goal → `Goal must be a number from 0 to 1,000_000`.
- Goal edits still apply from today forward via existing `editSubject`.
- Delete keeps two-step confirm; Move up/down apply immediately.
- Modals: `role="dialog"`, `aria-modal="true"`, focus trap, Escape closes, restore focus to opener.
- Type tiles are a radiogroup; selected state is not colour-only (also `aria-checked` / checked).
- All motion under `@media (prefers-reduced-motion: no-preference)`.
- Tap targets ≥ 44px; use theme CSS variables (`--panel`, `--accent`, `--font-display`, etc.).
- Magic UI strings as named constants in the component files (or a tiny `habitUi.ts` constants module if shared).

## File map

| File | Responsibility |
|---|---|
| `src/web/src/lib/ui/FullScreen.svelte` | Full-viewport modal shell (scrim + panel, focus trap, Escape) |
| `src/web/src/lib/ui/StartHabit.svelte` | Start ritual UI + validation + `onStart` |
| `src/web/src/lib/ui/HabitStory.svelte` | Story block + Adjust form on `Sheet` |
| `src/web/src/routes/Home.svelte` | Mount Start / Story; sheet kind `story` |
| `src/web/src/lib/ui/sheets.test.ts` | Unit + Home flow tests for the new surfaces |
| Delete: `src/web/src/lib/ui/HabitSheet.svelte` | Replaced |

List entrance: keep HabitRow’s existing `rowIn` animation. Home already keys habits by id in views; a newly added habit mounts once and animates. No new entrance system unless a view remounts the whole list (then fix that view’s `{#each}` key — do not add a separate animation framework).

## Review Focus

- Start dialog name is `Start a habit`; primary button is `Start` (not Save).
- After Start, habit exists and `store.doc.entries` for that subject today is empty.
- Story dialog name is `Habit story`; type is not an editable control.
- Cancel / Escape on either surface writes nothing for field creates/edits.
- Old HabitSheet import/path is gone; `npm test` and `npm run check` pass.

---

### Task 1: FullScreen modal shell

**Files:**
- Create: `src/web/src/lib/ui/FullScreen.svelte`
- Test: `src/web/src/lib/ui/sheets.test.ts` (add a `describe('FullScreen')` block; keep existing Sheet tests)

**Interfaces:**
- Consumes: Svelte 5 `Snippet`
- Produces: `FullScreen` props `{ title: string; onclose: () => void; children: Snippet }` — same contract as `Sheet`, different layout (full viewport, not bottom sheet)

- [ ] **Step 1: Write the failing test** in `sheets.test.ts`:

```ts
import FullScreen from './FullScreen.svelte'

describe('FullScreen', () => {
  it('renders a labelled full-screen dialog, closes on Escape, restores focus', async () => {
    const opener = document.createElement('button')
    document.body.append(opener)
    opener.focus()
    const onClose = vi.fn()
    const { unmount } = render(FullScreen, { title: 'Start a habit', onclose: onClose, children: (() => {}) as never })
    const dialog = screen.getByRole('dialog', { name: 'Start a habit' })
    expect(dialog).toHaveFocus()
    await fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
    unmount()
    expect(opener).toHaveFocus()
    opener.remove()
  })
})
```

- [ ] **Step 2: Run** (from `src/web`):

```bash
npm test -- sheets.test.ts -t FullScreen
```

Expected: FAIL (cannot resolve `./FullScreen.svelte` or component missing).

- [ ] **Step 3: Implement** `FullScreen.svelte` by copying `Sheet.svelte`’s script (focus effect + `trap` + Escape) and replacing the markup/styles:

```svelte
<script lang="ts">
  import type { Snippet } from 'svelte'
  let { title, onclose, children }: { title: string; onclose: () => void; children: Snippet } = $props()
  let dialog = $state<HTMLElement>()
  const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'

  $effect(() => {
    const opener = document.activeElement as HTMLElement | null
    dialog?.focus()
    return () => opener?.focus?.()
  })

  function trap(e: KeyboardEvent) {
    if (e.key !== 'Tab' || !dialog) return
    const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)]
    const first = items[0], last = items[items.length - 1]
    const active = document.activeElement
    if (!first || (e.shiftKey && (active === first || active === dialog))) { e.preventDefault(); last?.focus() }
    else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus() }
  }
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && onclose()} />
<div class="scrim" role="presentation" onclick={onclose}>
  <div
    class="panel"
    bind:this={dialog}
    role="dialog"
    aria-modal="true"
    aria-label={title}
    tabindex="-1"
    onclick={(e) => e.stopPropagation()}
    onkeydown={trap}
  >
    <div class="top">
      <h2>{title}</h2>
      <button type="button" class="close" onclick={onclose}>Close</button>
    </div>
    {@render children()}
  </div>
</div>

<style>
  .scrim {
    position: fixed; inset: 0; z-index: 10;
    background: color-mix(in srgb, var(--bg-0, #000) 88%, transparent);
    display: flex; align-items: stretch; justify-content: center;
  }
  .panel {
    width: min(480px, 100%); min-height: 100%; box-sizing: border-box;
    padding: 24px; display: flex; flex-direction: column; gap: 16px;
    background: linear-gradient(180deg, var(--bg-0) 0%, var(--bg-1, var(--bg-0)) 40%, var(--bg-2, var(--bg-1, var(--bg-0))) 100%);
    color: var(--text);
  }
  .panel:focus { outline: none; }
  .top { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  h2 { font-family: var(--font-display); margin: 0; font-size: 1.25rem; }
  .close {
    min-height: 44px; padding: 0 16px; border-radius: 999px;
    border: 1px solid var(--text-muted); background: transparent; color: var(--text);
    font: inherit; font-weight: 600; cursor: pointer;
  }
  @media (prefers-reduced-motion: no-preference) {
    .panel { animation: rise calc(var(--rise, 400) * 1ms) ease-out; }
  }
  @keyframes rise { from { opacity: 0; transform: translateY(12px); } }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>
```

Do not refactor `Sheet.svelte` in this task (YAGNI). Shared focus-trap extract is out of scope unless duplication becomes a third copy later.

- [ ] **Step 4: Run** `npm test -- sheets.test.ts -t FullScreen` → PASS. Then `npm run check` → clean for this file.

- [ ] **Step 5: Commit**

```bash
git add src/web/src/lib/ui/FullScreen.svelte src/web/src/lib/ui/sheets.test.ts
git commit -m "feat(web): add FullScreen modal shell for Start habit"
```

---

### Task 2: StartHabit component

**Files:**
- Create: `src/web/src/lib/ui/StartHabit.svelte`
- Modify: `src/web/src/lib/ui/sheets.test.ts`

**Interfaces:**
- Consumes: `FullScreen`; `parseAmount` from `../domain/actions`; `SubjectType` from `../domain/types`
- Produces: `StartHabit` props:

```ts
{
  onStart: (input: { name: string; type: SubjectType; unit: string | null; goal: number | null }) => void
  onClose: () => void
}
```

Constants inside the file:

```ts
const TITLE = 'Start a habit'
const ERR_NAME = 'Give the habit a name'
const ERR_GOAL = 'Goal must be a number from 0 to 1,000,000'
const TYPE_LOCK_HINT = "You can't change the type later."
```

- [ ] **Step 1: Write failing tests** — replace the old `describe('HabitSheet')` add-mode cases with:

```ts
import StartHabit from './StartHabit.svelte'

describe('StartHabit', () => {
  it('defaults to Check off; Amount reveals unit and goal; Start saves a parsed goal', async () => {
    const onStart = vi.fn()
    render(StartHabit, { onStart, onClose: () => {} })
    expect(screen.getByRole('dialog', { name: 'Start a habit' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Check off' })).toBeChecked()
    expect(screen.queryByLabelText('Unit')).toBeNull()
    await fireEvent.click(screen.getByRole('radio', { name: 'Amount' }))
    expect(screen.getByLabelText('Unit')).toBeInTheDocument()
    await fireEvent.input(screen.getByLabelText('Name'), { target: { value: ' Run ' } })
    await fireEvent.input(screen.getByLabelText('Daily goal (optional)'), { target: { value: '-4' } })
    await fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    expect(onStart).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Goal must be a number from 0 to 1,000,000')
    await fireEvent.input(screen.getByLabelText('Daily goal (optional)'), { target: { value: '5' } })
    await fireEvent.input(screen.getByLabelText('Unit'), { target: { value: 'km' } })
    await fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    expect(onStart).toHaveBeenCalledWith({ name: 'Run', type: 'quantity', unit: 'km', goal: 5 })
  })

  it('blocks an empty name and does not call onStart', async () => {
    const onStart = vi.fn()
    render(StartHabit, { onStart, onClose: () => {} })
    await fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Give the habit a name')
    expect(onStart).not.toHaveBeenCalled()
  })

  it('Cancel calls onClose without onStart', async () => {
    const onStart = vi.fn(), onClose = vi.fn()
    render(StartHabit, { onStart, onClose })
    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalled()
    expect(onStart).not.toHaveBeenCalled()
  })
})
```

Also update the Sheet focus Tab-wrap test that currently mounts `HabitSheet` mode add: mount `StartHabit` instead and keep the wrap assertions (first focusable may be Close or Name — assert wrap between first and last focusable in the dialog).

```ts
it('Tab wraps from last to first and Shift+Tab from first to last', async () => {
  render(StartHabit, { onStart: () => {}, onClose: () => {} })
  const dialog = screen.getByRole('dialog', { name: 'Start a habit' })
  const items = within(dialog).getAllByRole('button').concat(
    // include textbox: Name is the main field
  )
  // Prefer querying all focusables via the dialog:
  const name = screen.getByLabelText('Name')
  const buttons = within(dialog).getAllByRole('button')
  const last = buttons[buttons.length - 1]
  last.focus()
  await fireEvent.keyDown(last, { key: 'Tab' })
  // first focusable is Close (in the top bar) per FullScreen markup
  expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus()
  await fireEvent.keyDown(screen.getByRole('button', { name: 'Close' }), { key: 'Tab', shiftKey: true })
  expect(last).toHaveFocus()
})
```

- [ ] **Step 2: Run** `npm test -- sheets.test.ts -t StartHabit` → FAIL (module missing).

- [ ] **Step 3: Implement** `StartHabit.svelte`:

```svelte
<script lang="ts">
  import { parseAmount } from '../domain/actions'
  import type { SubjectType } from '../domain/types'
  import FullScreen from './FullScreen.svelte'

  const TITLE = 'Start a habit'
  const ERR_NAME = 'Give the habit a name'
  const ERR_GOAL = 'Goal must be a number from 0 to 1,000,000'
  const TYPE_LOCK_HINT = "You can't change the type later."

  let { onStart, onClose }: {
    onStart: (input: { name: string; type: SubjectType; unit: string | null; goal: number | null }) => void
    onClose: () => void
  } = $props()

  let name = $state('')
  let type = $state<SubjectType>('check')
  let unit = $state('')
  let goal = $state('')
  let error = $state('')

  function selectType(next: SubjectType) {
    type = next
    error = ''
  }

  function start(e: Event) {
    e.preventDefault()
    if (!name.trim()) { error = ERR_NAME; return }
    const g = type === 'quantity' && goal.trim() !== '' ? parseAmount(goal) : null
    if (type === 'quantity' && goal.trim() !== '' && g === null) { error = ERR_GOAL; return }
    onStart({
      name: name.trim(),
      type,
      unit: type === 'quantity' && unit.trim() ? unit.trim() : null,
      goal: g,
    })
  }
</script>

<FullScreen title={TITLE} onclose={onClose}>
  <form class="form" onsubmit={start}>
    <label class="name">Name
      <input bind:value={name} maxlength="60" aria-label="Name" />
    </label>

    <div class="types" role="radiogroup" aria-label="Type">
      <button type="button" class="tile" class:on={type === 'check'} role="radio" aria-checked={type === 'check'} onclick={() => selectType('check')}>Check off</button>
      <button type="button" class="tile" class:on={type === 'quantity'} role="radio" aria-checked={type === 'quantity'} onclick={() => selectType('quantity')}>Amount</button>
    </div>
    <p class="hint">{TYPE_LOCK_HINT}</p>

    {#if type === 'quantity'}
      <label>Unit <input bind:value={unit} maxlength="12" aria-label="Unit" /></label>
      <label>Daily goal (optional) <input inputmode="decimal" bind:value={goal} aria-label="Daily goal (optional)" /></label>
    {/if}

    {#if error}<p role="alert">{error}</p>{/if}
    <button class="primary" type="submit">Start</button>
    <button type="button" onclick={onClose}>Cancel</button>
  </form>
</FullScreen>

<style>
  .form { display: flex; flex-direction: column; gap: 12px; flex: 1; }
  label { display: flex; flex-direction: column; gap: 4px; font-weight: 600; }
  .name input {
    min-height: 56px; font: inherit; font-family: var(--font-display); font-size: 1.75rem; font-weight: 600;
    padding: 0 14px; border-radius: 14px; border: 1px solid var(--text-muted);
    background: var(--panel); color: var(--text);
  }
  input {
    min-height: 44px; font: inherit; padding: 0 12px; border-radius: 12px;
    border: 1px solid var(--text-muted); background: var(--panel); color: var(--text);
  }
  .types { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .tile {
    min-height: 72px; border-radius: 16px; border: 2px solid var(--text-muted);
    background: var(--panel); color: var(--text); font: inherit; font-weight: 700; cursor: pointer;
  }
  .tile.on { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 18%, var(--panel)); }
  .hint { margin: 0; color: var(--text-muted); font-size: 0.875rem; font-weight: 500; }
  p[role='alert'] { margin: 0; font-weight: 600; }
  button { min-height: 44px; border-radius: 999px; border: 1px solid var(--text-muted); font: inherit; font-weight: 600; cursor: pointer; background: transparent; color: var(--text); }
  button.primary { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>
```

Note: `getByRole('radio', { name: 'Check off' })` requires accessible name from button text; `toBeChecked()` maps to `aria-checked="true"` for role=radio in testing-library. If `toBeChecked` fails on aria-checked-only, assert `expect(...).toHaveAttribute('aria-checked', 'true')` instead — prefer that if the suite’s jest-dom version is picky.

- [ ] **Step 4: Run** `npm test -- sheets.test.ts -t 'StartHabit|Tab wraps'` → PASS. `npm run check` → clean.

- [ ] **Step 5: Commit**

```bash
git add src/web/src/lib/ui/StartHabit.svelte src/web/src/lib/ui/sheets.test.ts
git commit -m "feat(web): StartHabit full-screen create ritual"
```

---

### Task 3: HabitStory component

**Files:**
- Create: `src/web/src/lib/ui/HabitStory.svelte`
- Modify: `src/web/src/lib/ui/sheets.test.ts`

**Interfaces:**
- Consumes: `Sheet`; `parseAmount`; `goalOn` from `../domain/streak`; `addDays` from `../domain/dates`; `HabitVM`; `Flame.svelte` (optional visual for fires — reuse or show numeric fires; prefer Flame for consistency with HabitRow)
- Produces:

```ts
{
  habit: HabitVM
  today: string // LocalDate
  onSave: (input: { name: string; unit: string | null; goal: number | null }) => void
  onDelete: () => void
  onMove: (direction: 'up' | 'down') => void
  onClose: () => void
}
```

No `type` in `onSave` (type is immutable).

Constants:

```ts
const TITLE = 'Habit story'
const ADJUST = 'Adjust'
const ERR_NAME = 'Give the habit a name'
const ERR_GOAL = 'Goal must be a number from 0 to 1,000,000'
```

- [ ] **Step 1: Write failing tests** (replace remaining HabitSheet edit cases):

```ts
import HabitStory from './HabitStory.svelte'

describe('HabitStory', () => {
  it('shows story stats; type is read-only text; delete needs a second click; Move up calls onMove', async () => {
    const onDelete = vi.fn(), onMove = vi.fn()
    render(HabitStory, {
      habit: habitOf('check'), today: '2026-12-09',
      onSave: () => {}, onDelete, onMove, onClose: () => {},
    })
    expect(screen.getByRole('dialog', { name: 'Habit story' })).toBeInTheDocument()
    expect(screen.getByText('Read')).toBeInTheDocument()
    expect(screen.getByText(/Streak/i)).toBeInTheDocument()
    expect(screen.getByText(/Best/i)).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Type' })).toBeNull()
    expect(screen.getByText('Check off')).toBeInTheDocument()
    await fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(onDelete).not.toHaveBeenCalled()
    await fireEvent.click(screen.getByRole('button', { name: 'Confirm delete' }))
    expect(onDelete).toHaveBeenCalledTimes(1)
    await fireEvent.click(screen.getByRole('button', { name: 'Move up' }))
    expect(onMove).toHaveBeenCalledWith('up')
  })

  it('Save updates name; Cancel does not call onSave', async () => {
    const onSave = vi.fn(), onClose = vi.fn()
    render(HabitStory, {
      habit: habitOf('quantity'), today: '2026-12-09',
      onSave, onDelete: () => {}, onMove: () => {}, onClose,
    })
    await fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Walk' } })
    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onSave).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
    // remount to save
    cleanup()
    render(HabitStory, {
      habit: habitOf('quantity'), today: '2026-12-09',
      onSave, onDelete: () => {}, onMove: () => {}, onClose: () => {},
    })
    await fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Walk' } })
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave).toHaveBeenCalledWith({ name: 'Walk', unit: 'km', goal: 3 })
  })
})
```

- [ ] **Step 2: Run** `npm test -- sheets.test.ts -t HabitStory` → FAIL.

- [ ] **Step 3: Implement** `HabitStory.svelte`:

```svelte
<script lang="ts">
  import { addDays } from '../domain/dates'
  import { parseAmount } from '../domain/actions'
  import { goalOn } from '../domain/streak'
  import type { HabitVM } from '../viewModel'
  import Flame from '../../views/sun-list/Flame.svelte'
  import Sheet from './Sheet.svelte'

  const TITLE = 'Habit story'
  const ADJUST = 'Adjust'
  const ERR_NAME = 'Give the habit a name'
  const ERR_GOAL = 'Goal must be a number from 0 to 1,000,000'

  let { habit, today, onSave, onDelete, onMove, onClose }: {
    habit: HabitVM; today: string
    onSave: (input: { name: string; unit: string | null; goal: number | null }) => void
    onDelete: () => void; onMove: (direction: 'up' | 'down') => void; onClose: () => void
  } = $props()

  /* svelte-ignore state_referenced_locally */
  const s = habit.subject
  let name = $state(s.name)
  let unit = $state(s.unit ?? '')
  /* svelte-ignore state_referenced_locally */
  let goal = $state(String(goalOn(s, today) ?? ''))
  let error = $state('')
  let confirming = $state(false)

  const strip = $derived(Array.from({ length: 14 }, (_, i) => addDays(today, i - 13)))
  const typeLabel = $derived(s.type === 'check' ? 'Check off' : 'Amount')

  function save(e: Event) {
    e.preventDefault()
    if (!name.trim()) { error = ERR_NAME; return }
    const g = s.type === 'quantity' && goal.trim() !== '' ? parseAmount(goal) : null
    if (s.type === 'quantity' && goal.trim() !== '' && g === null) { error = ERR_GOAL; return }
    onSave({
      name: name.trim(),
      unit: s.type === 'quantity' && unit.trim() ? unit.trim() : null,
      goal: s.type === 'quantity' ? g : null,
    })
  }
</script>

<Sheet title={TITLE} onclose={onClose}>
  <section class="story" aria-label="Story">
    <h3 class="habit-name">{s.name}</h3>
    <dl class="stats">
      <div><dt>Streak</dt><dd>{habit.state.streak}</dd></div>
      <div><dt>Best</dt><dd>{habit.state.best}</dd></div>
      <div>
        <dt>Fires</dt>
        <dd class="fires" aria-label="{habit.state.fires} fires banked">
          {#each [0, 1, 2] as i (i)}<Flame lit={i < habit.state.fires} />{/each}
        </dd>
      </div>
    </dl>
    <span class="strip" role="img" aria-label="Last 14 days">
      {#each strip as d (d)}<i class={habit.state.status(d)}></i>{/each}
    </span>
  </section>

  <form class="adjust" onsubmit={save}>
    <h3>{ADJUST}</h3>
    <p class="type">Type <span>{typeLabel}</span></p>
    <label>Name <input bind:value={name} maxlength="60" aria-label="Name" /></label>
    {#if s.type === 'quantity'}
      <label>Unit <input bind:value={unit} maxlength="12" aria-label="Unit" /></label>
      <label>Daily goal (optional) <input inputmode="decimal" bind:value={goal} aria-label="Daily goal (optional)" /></label>
    {/if}
    {#if error}<p role="alert">{error}</p>{/if}
    <button class="primary" type="submit">Save</button>
    <div class="pair">
      <button type="button" onclick={() => onMove('up')}>Move up</button>
      <button type="button" onclick={() => onMove('down')}>Move down</button>
    </div>
    {#if confirming}
      <button type="button" class="danger" onclick={() => onDelete()}>Confirm delete</button>
    {:else}
      <button type="button" class="danger" onclick={() => (confirming = true)}>Delete</button>
    {/if}
    <button type="button" onclick={onClose}>Cancel</button>
  </form>
</Sheet>

<style>
  .story { display: flex; flex-direction: column; gap: 10px; }
  .habit-name { margin: 0; font-family: var(--font-display); font-size: 1.5rem; }
  .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 0; }
  .stats div { display: flex; flex-direction: column; gap: 2px; }
  .stats dt { margin: 0; color: var(--text-muted); font-size: 0.75rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; }
  .stats dd { margin: 0; font-size: 1.25rem; font-weight: 700; }
  .fires { display: inline-flex; gap: 2px; color: var(--accent); }
  .strip { display: flex; gap: 3px; min-height: 10px; }
  .strip i { flex: 1; height: 8px; border-radius: 2px; background: var(--ring, var(--text-muted)); opacity: 0.35; }
  .strip i.done, .strip i.fire { background: var(--accent); opacity: 1; }
  .strip i.today-open { opacity: 0.55; }
  .adjust { display: flex; flex-direction: column; gap: 12px; margin-top: 8px; }
  .adjust h3 { margin: 0; font-size: 1rem; }
  .type { margin: 0; color: var(--text-muted); }
  .type span { color: var(--text); font-weight: 600; }
  label { display: flex; flex-direction: column; gap: 4px; }
  input {
    min-height: 44px; font: inherit; padding: 0 12px; border-radius: 12px;
    border: 1px solid var(--text-muted); background: var(--bg-0); color: var(--text);
  }
  p[role='alert'] { margin: 0; font-weight: 600; }
  .pair { display: flex; gap: 8px; }
  .pair button { flex: 1; }
  button {
    min-height: 44px; border-radius: 999px; border: 1px solid var(--text-muted);
    font: inherit; font-weight: 600; cursor: pointer; background: transparent; color: var(--text);
  }
  button.primary { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }
  button.danger { border-color: var(--text); text-decoration: underline; }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
</style>
```

If importing `Flame` from `views/` into `lib/ui` feels wrong for layering, show `{habit.state.fires}/3` text instead and skip the Flame import — same tests still pass with the fires `aria-label`. Prefer text if `npm run check` or project conventions complain about ui→views imports.

- [ ] **Step 4: Run** `npm test -- sheets.test.ts -t HabitStory` → PASS. `npm run check` → clean.

- [ ] **Step 5: Commit**

```bash
git add src/web/src/lib/ui/HabitStory.svelte src/web/src/lib/ui/sheets.test.ts
git commit -m "feat(web): HabitStory history-first edit sheet"
```

---

### Task 4: Wire Home, remove HabitSheet, update flows

**Files:**
- Modify: `src/web/src/routes/Home.svelte`
- Modify: `src/web/src/lib/ui/sheets.test.ts` (Home flows + remove HabitSheet imports)
- Delete: `src/web/src/lib/ui/HabitSheet.svelte`

**Interfaces:**
- Consumes: `StartHabit`, `HabitStory` (Task 2–3); existing domain actions
- Produces: Home sheet union uses `kind: 'story'` instead of `kind: 'edit'`; `actions.edit` sets `{ kind: 'story', id }`; `actions.add` still `{ kind: 'add' }`

- [ ] **Step 1: Update failing Home-flow expectations first** in `sheets.test.ts`:

```ts
it('+ opens Start and saving adds a habit without logging today', async () => {
  const store = seeded()
  render(Home, { store })
  await fireEvent.click(screen.getByRole('button', { name: 'Add a habit' }))
  expect(screen.getByRole('dialog', { name: 'Start a habit' })).toBeInTheDocument()
  await fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Stretch' } })
  await fireEvent.click(screen.getByRole('button', { name: 'Start' }))
  expect(store.vm.habits.map((h) => h.subject.name)).toEqual(['Read', 'Stretch'])
  const stretch = store.vm.habits.find((h) => h.subject.name === 'Stretch')!
  expect(store.doc.entries.filter((e) => e.subjectId === stretch.subject.id && e.deletedAt == null)).toHaveLength(0)
  expect(stretch.state.todayDone).toBe(false)
  expect(screen.queryByRole('dialog', { name: 'Start a habit' })).toBeNull()
  store.dispose()
})

it('Welcome "Add a habit" opens Start', async () => {
  const store = createStore(mem(), () => NOW)
  render(Home, { store })
  await fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add a habit' }))
  expect(screen.getByRole('dialog', { name: 'Start a habit' })).toBeInTheDocument()
  store.dispose()
})

it('the "⋯" button opens Habit story; deleting needs confirmation', async () => {
  const store = seeded()
  render(Home, { store })
  await fireEvent.click(screen.getByRole('button', { name: 'Read, edit' }))
  expect(screen.getByRole('dialog', { name: 'Habit story' })).toBeInTheDocument()
  expect(screen.getByText('Check off')).toBeInTheDocument()
  await fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  expect(store.vm.habits).toHaveLength(1)
  await fireEvent.click(screen.getByRole('button', { name: 'Confirm delete' }))
  expect(store.vm.habits).toHaveLength(0)
  store.dispose()
})
```

Remove all `import HabitSheet` and `describe('HabitSheet')` leftovers.

- [ ] **Step 2: Run** `npm test -- sheets.test.ts -t 'opens Start|Welcome|Habit story'` → FAIL on old HabitSheet wiring / Save button / Add a habit dialog name.

- [ ] **Step 3: Wire Home**

Replace import:

```ts
import StartHabit from '../lib/ui/StartHabit.svelte'
import HabitStory from '../lib/ui/HabitStory.svelte'
// remove HabitSheet import
```

Update sheet type and edit action:

```ts
type Sheet =
  | { kind: 'amount' | 'story'; id: string }
  | { kind: 'fire'; id: string; date: LocalDate }
  | { kind: 'add' | 'legend' | 'explainer' }

// in actions:
edit: (id: string) => (sheet = { kind: 'story', id }),
```

Replace the add/edit mount block:

```svelte
{:else if sheet?.kind === 'add'}
  <StartHabit
    onClose={closeSheet}
    onStart={(input) => { store.dispatch((d, n) => addSubject(d, input, n)); closeSheet() }}
  />
{:else if sheet?.kind === 'story' && target}
  <HabitStory
    habit={target}
    today={store.vm.today}
    onClose={closeSheet}
    onSave={(input) => {
      store.dispatch((d, n) => editSubject(d, target.subject.id, { name: input.name, unit: input.unit, goal: input.goal }, n))
      closeSheet()
    }}
    onDelete={() => { store.dispatch((d, n) => deleteSubject(d, target.subject.id, n)); closeSheet() }}
    onMove={(dir) => void store.dispatch((d, n) => moveSubject(d, target.subject.id, dir, n))}
  />
```

Delete `src/web/src/lib/ui/HabitSheet.svelte`.

Confirm list `{#each}` in sun-list / other layouts keys by `h.subject.id` so the new row’s `rowIn` animation runs once (SunListView already does — verify; if a layout uses index keys, switch to id).

- [ ] **Step 4: Run**

```bash
npm test
npm run check
```

Expected: all PASS; no references to `HabitSheet`.

Grep guard:

```bash
rg HabitSheet src/web
```

Expected: no matches.

- [ ] **Step 5: Commit**

```bash
git add src/web/src/routes/Home.svelte src/web/src/lib/ui/sheets.test.ts
git rm src/web/src/lib/ui/HabitSheet.svelte
git commit -m "feat(web): wire StartHabit and HabitStory; remove HabitSheet"
```

- [ ] **Step 6: Manual smoke** (from `src/web`): `npm run dev`

1. Tap `+` → full-screen Start → create Check habit → lands in list, today empty.
2. Create Amount with unit/goal → fields appear only for Amount.
3. Open `⋯` → story shows streak/best/fires/strip → Save rename → Move → Delete confirm.
4. Welcome path still opens Start.
5. Toggle reduced motion (OS) → no slide/entrance; still usable.

- [ ] **Step 7: Session docs** — append one line to `docs/cli/README.md` session log noting Start/Story shipped; commit if this branch already owns docs updates:

```bash
git add docs/cli/README.md
git commit -m "docs(cli): note StartHabit and HabitStory session"
```

---

## Spec coverage check

| Spec requirement | Task |
|---|---|
| Full-screen Start over Home | 1–2, 4 |
| Check/Amount tiles, name headline, conditional unit/goal, Start CTA | 2 |
| Today unmarked after create | 4 test |
| List entrance via existing row animation | 4 verify |
| Habit story sheet, history first, Adjust secondary | 3 |
| Type read-only; Save / move / two-step delete | 3–4 |
| No schema change; existing actions | 2–4 |
| a11y focus trap / Escape / radiogroup / reduced motion | 1–3 |
| Replace HabitSheet; reshape sheets tests | 2–4 |
| Out of scope (icons, auto-log, templates) | not scheduled |

## Placeholder / consistency notes

- Button label on create is always `Start`; story field submit is `Save`.
- Sheet kind string is `story` everywhere (not `edit`).
- `onStart` / `onSave` payload shapes match Home wiring above.

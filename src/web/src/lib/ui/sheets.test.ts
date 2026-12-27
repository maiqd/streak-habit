import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { addSubject, newDoc } from '../domain/actions'
import { saveDoc } from '../domain/persistence'
import type { Entry, StreakDoc } from '../domain/types'
import { createStore } from '../store.svelte'
import { buildViewModel } from '../viewModel'
import DayCircle from '../../views/sun-list/DayCircle.svelte'
import Home from '../../routes/Home.svelte'
import AmountSheet from './AmountSheet.svelte'
import FireSheet from './FireSheet.svelte'
import HabitStory from './HabitStory.svelte'
import StartHabit from './StartHabit.svelte'
import Legend from './Legend.svelte'
import FullScreen from './FullScreen.svelte'
import Sheet from './Sheet.svelte'

const NOW = new Date(2026, 11, 9, 12) // Wed 9 Dec 2026
const CREATED = new Date(2026, 10, 20)
const mem = (): Storage => {
  const m = new Map<string, string>()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k), clear: () => m.clear(), key: () => null, get length() { return m.size } }
}
const entry = (subjectId: string, date: string): Entry => ({ id: `${subjectId}-${date}`, subjectId, date, value: 1, isFireFilled: false, createdAt: CREATED.toISOString(), updatedAt: CREATED.toISOString(), deletedAt: null })
function seeded(opts: { done?: string[]; seen?: boolean; type?: 'check' | 'quantity' } = {}) {
  let doc: StreakDoc = newDoc(CREATED)
  doc = addSubject(doc, { name: 'Read', type: opts.type ?? 'check', unit: opts.type === 'quantity' ? 'km' : null, goal: opts.type === 'quantity' ? 3 : null }, CREATED)
  doc = { ...doc, onboardingSeen: true, fireExplainerSeen: opts.seen ?? false, entries: (opts.done ?? []).map((d) => entry(doc.subjects[0].id, d)) }
  const storage = mem()
  saveDoc(storage, doc)
  return createStore(storage, () => NOW)
}
const habitOf = (type: 'check' | 'quantity') => {
  const doc = addSubject(newDoc(CREATED), { name: 'Read', type, unit: 'km', goal: 3 }, CREATED)
  return buildViewModel(doc, NOW).habits[0]
}
const noop = { onSpend: () => {}, onLegend: () => {} }
// A 5-day run banks a fire; Fri 27 Nov is then an empty day that a fire can cover.
const habitWithFire = (banked = true) => {
  const base = addSubject(newDoc(CREATED), { name: 'Read', type: 'check', unit: null, goal: null }, CREATED)
  const run = banked ? ['2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26'] : ['2026-11-22']
  return buildViewModel({ ...base, entries: run.map((d) => entry(base.subjects[0].id, d)) }, NOW).habits[0]
}
const realMatchMedia = window.matchMedia
afterEach(() => { cleanup(); vi.useRealTimers(); window.matchMedia = realMatchMedia })

describe('AmountSheet', () => {
  it.each([['3000', 3000], ['0', 0]])('submits %s as %s', async (text, expected) => {
    const onSubmit = vi.fn()
    render(AmountSheet, { habit: habitOf('quantity'), onSubmit, onClose: () => {} })
    await fireEvent.input(screen.getByLabelText(/Amount today/), { target: { value: text } })
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSubmit).toHaveBeenCalledWith(expected)
  })
  it('the + button adds 1 to the amount', async () => {
    const onSubmit = vi.fn()
    render(AmountSheet, { habit: habitOf('quantity'), onSubmit, onClose: () => {} })
    await fireEvent.click(screen.getByRole('button', { name: 'Add 1' }))
    await fireEvent.click(screen.getByRole('button', { name: 'Add 1' }))
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSubmit).toHaveBeenCalledWith(2)
  })
  it.each(['', 'abc', '-1', '1e9'])('rejects %j with an error and no submit', async (text) => {
    const onSubmit = vi.fn()
    render(AmountSheet, { habit: habitOf('quantity'), onSubmit, onClose: () => {} })
    await fireEvent.input(screen.getByLabelText(/Amount today/), { target: { value: text } })
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a number from 0 to 1,000,000')
    expect(onSubmit).not.toHaveBeenCalled()
  })
})

describe('HabitStory', () => {
  it('shows story stats; type is read-only text; delete needs a second click; Move up calls onMove', async () => {
    const onDelete = vi.fn(), onMove = vi.fn()
    render(HabitStory, {
      habit: habitOf('check'), today: '2026-12-09',
      onSave: () => {}, onDelete, onMove, onPause: () => {}, onResume: () => {}, onClose: () => {}, ...noop,
    })
    expect(screen.getByRole('dialog', { name: 'Habit story' })).toBeInTheDocument()
    expect(screen.getByText('Read')).toBeInTheDocument()
    expect(screen.getByText('day streak')).toBeInTheDocument()
    expect(screen.getByText(/Best/i)).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Type' })).toBeNull()
    expect(screen.getByText('Check off')).toBeInTheDocument()
    const deleteBtn = screen.getByRole('button', { name: 'Delete' })
    const moveUp = screen.getByRole('button', { name: 'Move up' })
    expect(deleteBtn.compareDocumentPosition(moveUp) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await fireEvent.click(deleteBtn)
    expect(onDelete).not.toHaveBeenCalled()
    await fireEvent.click(screen.getByRole('button', { name: 'Confirm delete' }))
    expect(onDelete).toHaveBeenCalledTimes(1)
    await fireEvent.click(moveUp)
    expect(onMove).toHaveBeenCalledWith('up')
  })

  it('header Close dismisses without scrolling to a bottom Cancel', async () => {
    const onClose = vi.fn(), onSave = vi.fn()
    render(HabitStory, {
      habit: habitOf('check'), today: '2026-12-09',
      onSave, onDelete: () => {}, onMove: () => {}, onPause: () => {}, onResume: () => {}, onClose, ...noop,
    })
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull()
    await fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onSave).not.toHaveBeenCalled()
  })

  it('a missed day a fire can cover is tappable and calls onSpend', async () => {
    const onSpend = vi.fn()
    render(HabitStory, { habit: habitWithFire(), today: '2026-12-09', onSave: () => {}, onDelete: () => {}, onMove: () => {}, onPause: () => {}, onResume: () => {}, onClose: () => {}, onSpend, onLegend: () => {} })
    await fireEvent.click(screen.getByRole('button', { name: 'Fri 27 Nov, missed, cover with a fire' }))
    expect(onSpend).toHaveBeenCalledWith('2026-11-27')
    expect(screen.getByText('Tap a pale day to cover it with a fire.')).toBeInTheDocument()
  })

  it('with no fire banked no day is tappable and there is no hint', () => {
    render(HabitStory, { habit: habitWithFire(false), today: '2026-12-09', onSave: () => {}, onDelete: () => {}, onMove: () => {}, onPause: () => {}, onResume: () => {}, onClose: () => {}, ...noop })
    expect(screen.queryByRole('button', { name: /cover with a fire/ })).toBeNull()
    expect(screen.queryByText(/Tap a pale day/)).toBeNull()
  })

  it('Earlier shows another week of history', async () => {
    render(HabitStory, { habit: habitWithFire(), today: '2026-12-09', onSave: () => {}, onDelete: () => {}, onMove: () => {}, onPause: () => {}, onResume: () => {}, onClose: () => {}, ...noop })
    expect(screen.queryByLabelText(/^Mon 16 Nov,/)).toBeNull()
    await fireEvent.click(screen.getByRole('button', { name: 'Earlier' }))
    expect(screen.getByLabelText(/^Mon 16 Nov,/)).toBeInTheDocument()
  })

  it('Save updates name; Close does not call onSave', async () => {
    const onSave = vi.fn(), onClose = vi.fn()
    render(HabitStory, {
      habit: habitOf('quantity'), today: '2026-12-09',
      onSave, onDelete: () => {}, onMove: () => {}, onPause: () => {}, onResume: () => {}, onClose, ...noop,
    })
    await fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Walk' } })
    await fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onSave).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
    // remount to save
    cleanup()
    render(HabitStory, {
      habit: habitOf('quantity'), today: '2026-12-09',
      onSave, onDelete: () => {}, onMove: () => {}, onPause: () => {}, onResume: () => {}, onClose: () => {}, ...noop,
    })
    await fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'Walk' } })
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave).toHaveBeenCalledWith({ name: 'Walk', unit: 'km', goal: 3 })
  })

  it('blocks an empty name and does not call onSave', async () => {
    const onSave = vi.fn()
    render(HabitStory, {
      habit: habitOf('check'), today: '2026-12-09',
      onSave, onDelete: () => {}, onMove: () => {}, onPause: () => {}, onResume: () => {}, onClose: () => {}, ...noop,
    })
    await fireEvent.input(screen.getByLabelText('Name'), { target: { value: '' } })
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Give the habit a name')
    expect(onSave).not.toHaveBeenCalled()
  })

  it('rejects a bad goal on quantity habits and does not call onSave', async () => {
    const onSave = vi.fn()
    render(HabitStory, {
      habit: habitOf('quantity'), today: '2026-12-09',
      onSave, onDelete: () => {}, onMove: () => {}, onPause: () => {}, onResume: () => {}, onClose: () => {}, ...noop,
    })
    await fireEvent.input(screen.getByLabelText('Daily goal (optional)'), { target: { value: '-4' } })
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Goal must be a number from 0 to 1,000,000')
    expect(onSave).not.toHaveBeenCalled()
  })
})

describe('StartHabit', () => {
  it('defaults to Check off; Amount reveals unit and goal; Start saves a parsed goal', async () => {
    const onStart = vi.fn()
    render(StartHabit, { onStart, onClose: () => {} })
    expect(screen.getByRole('dialog', { name: 'Start a habit' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Check off' })).toBeChecked()
    expect(screen.queryByLabelText('Unit')).toBeNull()
    expect(document.querySelector('.amount-reveal')).toBeNull()
    await fireEvent.click(screen.getByRole('radio', { name: 'Amount' }))
    expect(screen.getByLabelText('Unit')).toBeInTheDocument()
    expect(document.querySelector('.amount-reveal')).toBeInTheDocument()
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
    // Instant close under reduced motion so Cancel does not wait on exit animation.
    window.matchMedia = ((q: string) => ({
      matches: q.includes('prefers-reduced-motion: reduce'),
      media: q, addEventListener() {}, removeEventListener() {},
    })) as unknown as typeof window.matchMedia
    render(StartHabit, { onStart, onClose })
    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalled()
    expect(onStart).not.toHaveBeenCalled()
  })
})

describe('FireSheet', () => {
  it('confirms only on the confirm button', async () => {
    const onConfirm = vi.fn(), onClose = vi.fn()
    render(FireSheet, { date: '2026-11-27', onConfirm, onClose })
    expect(screen.getByRole('dialog', { name: 'Cover this day with a fire?' })).toBeInTheDocument()
    expect(screen.getByText("Spending a fire can't be undone.")).toBeInTheDocument()
    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await fireEvent.keyDown(window, { key: 'Escape' })
    expect(onConfirm).not.toHaveBeenCalled()
    await fireEvent.click(screen.getByRole('button', { name: 'Spend a fire' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })
})

describe('FullScreen', () => {
  function stubMotion(reduce: boolean) {
    window.matchMedia = ((q: string) => ({
      matches: reduce && q.includes('prefers-reduced-motion: reduce'),
      media: q, addEventListener() {}, removeEventListener() {},
    })) as unknown as typeof window.matchMedia
  }

  it('renders a labelled full-screen dialog, closes on Escape, restores focus', async () => {
    stubMotion(true)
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

  it('marks the panel closing and delays onclose until the exit animation ends', async () => {
    stubMotion(false)
    const onClose = vi.fn()
    render(FullScreen, { title: 'Start a habit', onclose: onClose, children: (() => {}) as never })
    const dialog = screen.getByRole('dialog', { name: 'Start a habit' })
    await fireEvent.keyDown(window, { key: 'Escape' })
    expect(dialog).toHaveClass('closing')
    expect(onClose).not.toHaveBeenCalled()
    await fireEvent.animationEnd(dialog, { animationName: 'sink' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('closes immediately under prefers-reduced-motion without a closing class', async () => {
    stubMotion(true)
    const onClose = vi.fn()
    render(FullScreen, { title: 'Start a habit', onclose: onClose, children: (() => {}) as never })
    const dialog = screen.getByRole('dialog', { name: 'Start a habit' })
    await fireEvent.keyDown(window, { key: 'Escape' })
    expect(dialog).not.toHaveClass('closing')
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('Sheet focus', () => {
  it('moves focus in, traps Tab, closes on Escape, and returns focus on unmount', async () => {
    const opener = document.createElement('button')
    document.body.append(opener)
    opener.focus()
    const onClose = vi.fn()
    const { unmount } = render(Legend, { onClose })
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveFocus()
    const close = within(dialog).getByRole('button', { name: 'Close' })
    close.focus()
    await fireEvent.keyDown(close, { key: 'Tab' })
    expect(close).toHaveFocus() // header Close is the only focusable control: Tab wraps
    await fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
    unmount()
    expect(opener).toHaveFocus()
    opener.remove()
  })
  it('Sheet header Close is sticky and dismisses', async () => {
    const onClose = vi.fn()
    render(Sheet, { title: 'T', onclose: onClose, children: (() => {}) as never })
    const close = screen.getByRole('button', { name: 'Close' })
    expect(close.classList.contains('close')).toBe(true)
    await fireEvent.click(close)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
  it('Tab wraps from last to first and Shift+Tab from first to last', async () => {
    render(StartHabit, { onStart: () => {}, onClose: () => {} })
    const dialog = screen.getByRole('dialog', { name: 'Start a habit' })
    const buttons = within(dialog).getAllByRole('button')
    const last = buttons[buttons.length - 1]
    last.focus()
    await fireEvent.keyDown(last, { key: 'Tab' })
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus()
    await fireEvent.keyDown(screen.getByRole('button', { name: 'Close' }), { key: 'Tab', shiftKey: true })
    expect(last).toHaveFocus()
  })
  it('renders children inside a labelled dialog', () => {
    render(Sheet, { title: 'T', onclose: () => {}, children: (() => {}) as never })
    expect(screen.getByRole('dialog', { name: 'T' })).toBeInTheDocument()
  })
})

describe('DayCircle long-press', () => {
  it('long-press opens the legend and does not also fire the tap', async () => {
    vi.useFakeTimers()
    const onTap = vi.fn(), onLongPress = vi.fn()
    render(DayCircle, { status: 'missed', intensity: 1, label: 'Fri 27 Nov', onTap, onLongPress })
    const c = screen.getByRole('button', { name: 'Fri 27 Nov' })
    await fireEvent.pointerDown(c)
    vi.advanceTimersByTime(500)
    await fireEvent.pointerUp(c)
    await fireEvent.click(c)
    expect(onLongPress).toHaveBeenCalledTimes(1)
    expect(onTap).not.toHaveBeenCalled()
    await fireEvent.click(c) // a later plain tap still works
    expect(onTap).toHaveBeenCalledTimes(1)
  })
  it('long press then pointerleave: a later keyboard activation is a normal tap', async () => {
    vi.useFakeTimers()
    const onTap = vi.fn()
    render(DayCircle, { status: 'missed', intensity: 1, label: 'k', onTap, onLongPress: () => {} })
    const c = screen.getByRole('button', { name: 'k' })
    await fireEvent.pointerDown(c)
    vi.advanceTimersByTime(500)
    await fireEvent.pointerLeave(c)
    await fireEvent.click(c, { detail: 0 })
    expect(onTap).toHaveBeenCalledTimes(1)
  })
  it('contextmenu on the target is default-prevented', async () => {
    render(DayCircle, { status: 'missed', intensity: 1, label: 'm', onTap: () => {}, onLongPress: () => {} })
    expect(await fireEvent.contextMenu(screen.getByRole('button', { name: 'm' }))).toBe(false)
  })
  it('a short press is just a tap', async () => {
    vi.useFakeTimers()
    const onTap = vi.fn(), onLongPress = vi.fn()
    render(DayCircle, { status: 'missed', intensity: 1, label: 'x', onTap, onLongPress })
    const c = screen.getByRole('button', { name: 'x' })
    await fireEvent.pointerDown(c)
    vi.advanceTimersByTime(200)
    await fireEvent.pointerUp(c)
    vi.advanceTimersByTime(1000)
    await fireEvent.click(c)
    expect(onLongPress).not.toHaveBeenCalled()
    expect(onTap).toHaveBeenCalledTimes(1)
  })
  it('works on a non-tappable day too', async () => {
    vi.useFakeTimers()
    const onLongPress = vi.fn()
    render(DayCircle, { status: 'done', intensity: 1, label: 'Mon', onLongPress })
    await fireEvent.pointerDown(screen.getByLabelText('Mon'))
    vi.advanceTimersByTime(500)
    expect(onLongPress).toHaveBeenCalledTimes(1)
  })
})

describe('Home flows', () => {
  it('the first earned fire shows the explainer once; dismissing marks it seen; later earns toast', async () => {
    const store = seeded({ done: ['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08'] })
    render(Home, { store })
    await fireEvent.click(screen.getByRole('button', { name: 'Read, mark done' }))
    expect(screen.getByRole('dialog', { name: 'You earned a fire' })).toBeInTheDocument()
    await fireEvent.click(screen.getByRole('button', { name: 'Got it' }))
    expect(store.doc.fireExplainerSeen).toBe(true)
    expect(screen.queryByRole('dialog')).toBeNull()
    store.dispose()
  })
  it('does not show the explainer when already seen; shows the "Fire earned" toast', async () => {
    const store = seeded({ done: ['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08'], seen: true })
    render(Home, { store })
    await fireEvent.click(screen.getByRole('button', { name: 'Read, mark done' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent('Fire earned')
    store.dispose()
  })
  it('a plain tap that earns no fire shows no toast and no explainer', async () => {
    const store = seeded()
    render(Home, { store })
    await fireEvent.click(screen.getByRole('button', { name: 'Read, mark done' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
    store.dispose()
  })
  it('+ opens Start and saving adds a habit without logging today', async () => {
    // Instant dismiss so the sheet unmounts without waiting on exit animation.
    window.matchMedia = ((q: string) => ({
      matches: q.includes('prefers-reduced-motion: reduce'),
      media: q, addEventListener() {}, removeEventListener() {},
    })) as unknown as typeof window.matchMedia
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
  it('tapping the amount opens entry; values are parsed; 0 clears; bad input is not written', async () => {
    const store = seeded({ type: 'quantity' })
    render(Home, { store })
    await fireEvent.click(screen.getByRole('button', { name: /0\.0 of 3 km/ }))
    await fireEvent.input(screen.getByLabelText(/Amount today/), { target: { value: '1e9' } })
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(store.doc.entries).toHaveLength(0)
    await fireEvent.input(screen.getByLabelText(/Amount today/), { target: { value: '2.5' } })
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(store.doc.entries[0].value).toBe(2.5)
    expect(screen.queryByRole('dialog')).toBeNull()
    await fireEvent.click(screen.getByRole('button', { name: /2\.5 of 3 km/ }))
    await fireEvent.input(screen.getByLabelText(/Amount today/), { target: { value: '0' } })
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(store.doc.entries.filter((e) => e.deletedAt == null)).toHaveLength(0)
    store.dispose()
  })
  it('tapping an empty past day opens FireSheet; confirm spends a fire, cancel does not', async () => {
    const store = seeded({ done: ['2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26'], seen: true })
    render(Home, { store })
    await fireEvent.click(screen.getByRole('button', { name: 'Read' })) // the calendar starts collapsed
    const day = screen.getByRole('button', { name: 'Fri 27 Nov, missed, cover with a fire' })
    await fireEvent.click(day)
    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(store.doc.entries.some((e) => e.isFireFilled)).toBe(false)
    await fireEvent.click(day)
    await fireEvent.click(screen.getByRole('button', { name: 'Spend a fire' }))
    expect(store.doc.entries.some((e) => e.isFireFilled && e.date === '2026-11-27')).toBe(true)
    expect(screen.queryByRole('dialog')).toBeNull()
    store.dispose()
  })
  it('long-press on a day circle opens the legend', async () => {
    vi.useFakeTimers()
    const store = seeded({ done: ['2026-12-08'] })
    render(Home, { store })
    await fireEvent.click(screen.getByRole('button', { name: 'Read' }))
    const c = screen.getByLabelText('Tue 8 Dec, done')
    await fireEvent.pointerDown(c)
    vi.advanceTimersByTime(500)
    expect(await screen.findByRole('dialog', { name: 'What the circles mean' })).toBeInTheDocument()
    store.dispose()
  })
})

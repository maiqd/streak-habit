import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { addSubject, newDoc } from '../../lib/domain/actions'
import { buildViewModel } from '../../lib/viewModel'
import Toast from '../../lib/ui/Toast.svelte'
import DayCircle from './DayCircle.svelte'
import HistoryCalendar from './HistoryCalendar.svelte'
import SunHero from './SunHero.svelte'
import SunListView from './SunListView.svelte'
import TapCircle from './TapCircle.svelte'

const NOW = new Date(2026, 11, 9, 12) // Wed 9 Dec 2026
function makeVm() {
  let doc = newDoc(new Date(2026, 10, 25))
  doc = addSubject(doc, { name: 'Guitar practice', type: 'check' }, new Date(2026, 10, 25))
  doc = addSubject(doc, { name: 'Read', type: 'check' }, new Date(2026, 10, 25))
  doc = addSubject(doc, { name: 'Run', type: 'quantity', unit: 'km', goal: 3 }, new Date(2026, 10, 25))
  return buildViewModel(doc, NOW)
}
const mkActions = () => ({ toggleToday: vi.fn(), setAmount: vi.fn(), undo: vi.fn(), openHabit: vi.fn(), spendFire: vi.fn(), add: vi.fn() })
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('SunListView', () => {
  it('shows a circle button per habit', () => {
    render(SunListView, { vm: makeVm(), actions: mkActions(), openId: null, toast: null })
    for (const n of ['Guitar practice, mark done', 'Read, mark done', 'Run, mark done']) expect(screen.getByRole('button', { name: n })).toBeInTheDocument()
  })
  it('tap toggles once, shows toast with Undo, Undo calls undo', async () => {
    const actions = mkActions()
    render(SunListView, { vm: makeVm(), actions, openId: null, toast: null })
    await fireEvent.click(screen.getByRole('button', { name: 'Guitar practice, mark done' }))
    expect(actions.toggleToday).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Guitar practice done')).toBeInTheDocument()
    await fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(actions.undo).toHaveBeenCalledTimes(1)
  })
  it('renders the open habit with 3 weeks and Earlier adds one', async () => {
    const vm = makeVm()
    render(SunListView, { vm, actions: mkActions(), openId: vm.habits[0].subject.id, toast: null })
    expect(document.querySelectorAll('.cal .day-slot')).toHaveLength(21)
    await fireEvent.click(screen.getByRole('button', { name: 'Earlier' }))
    expect(document.querySelectorAll('.cal .day-slot')).toHaveLength(28)
  })
})

describe('TapCircle', () => {
  it('is pressed when done and sized by class', () => {
    render(TapCircle, { kind: 'check', done: true, completion: 1, label: 'Read, mark not done', onTap: () => {} })
    const b = screen.getByRole('button', { name: 'Read, mark not done' })
    expect(b).toHaveAttribute('aria-pressed', 'true')
    expect(b).toHaveClass('tap')
  })
})

describe('DayCircle', () => {
  it('labels and shapes', () => {
    const { unmount } = render(DayCircle, { status: 'done', intensity: 1, label: 'Mon 7 Dec, done' })
    expect(screen.getByLabelText('Mon 7 Dec, done')).toHaveClass('done')
    unmount()
    render(DayCircle, { status: 'fire', intensity: 0, label: 'Mon 7 Dec, covered by a fire' })
    expect(screen.getByLabelText('Mon 7 Dec, covered by a fire')).toHaveClass('fire')
  })
  it('before-start has no circle', () => {
    const { container } = render(DayCircle, { status: 'before-start', intensity: 0, label: 'x' })
    expect(container.querySelector('.missed, .future, .done, .fire, .today-open')).toBeNull()
  })
})

describe('SunHero', () => {
  it('exposes progress as --rise', () => {
    const { container } = render(SunHero, { progress: 0.5 })
    expect((container.querySelector('.sun-hero') as HTMLElement).style.getPropertyValue('--rise')).toBe('0.5')
  })
})

describe('HistoryCalendar', () => {
  it('whole Monday-start weeks', () => {
    const vm = makeVm()
    render(HistoryCalendar, { habit: vm.habits[0], today: vm.today, weeksShown: 3, onEarlier: () => {}, onSpend: () => {} })
    expect(document.querySelectorAll('.cal .day-slot')).toHaveLength(21)
    expect(screen.getByLabelText('Mon 23 Nov, before this habit started')).toBeInTheDocument()
  })
})

describe('Toast', () => {
  it('auto-dismisses after 5000 ms', () => {
    vi.useFakeTimers()
    const onDismiss = vi.fn()
    render(Toast, { text: 'Read done', canUndo: true, onUndo: () => {}, onDismiss })
    vi.advanceTimersByTime(4999)
    expect(onDismiss).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })
})

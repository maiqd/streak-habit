import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { addSubject, newDoc } from '../../lib/domain/actions'
import { buildViewModel } from '../../lib/viewModel'
import HistoryGrid from './HistoryGrid.svelte'
import SunListView from './SunListView.svelte'

const NOW = new Date(2026, 11, 9, 12) // Wed 9 Dec 2026
function makeVm() {
  let doc = newDoc(new Date(2026, 10, 25))
  doc = addSubject(doc, { name: 'Guitar practice', type: 'check' }, new Date(2026, 10, 25))
  doc = addSubject(doc, { name: 'Read', type: 'check' }, new Date(2026, 10, 25))
  return buildViewModel(doc, NOW)
}
const mkActions = () => ({ toggleToday: vi.fn(), openAmount: vi.fn(), increment: vi.fn(), fires: vi.fn(), edit: vi.fn(), legend: vi.fn(), undo: vi.fn(), openHabit: vi.fn(), spendFire: vi.fn(), add: vi.fn() })

const realMatchMedia = window.matchMedia
function wide(on: boolean) {
  window.matchMedia = ((q: string) => ({ matches: on, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
}
afterEach(() => { cleanup(); window.matchMedia = realMatchMedia })

describe('HistoryGrid', () => {
  it('draws 20 weeks of 7 days and labels today', () => {
    const vm = makeVm()
    render(HistoryGrid, { habit: vm.habits[0], today: vm.today, onSpend: () => {}, onLegend: () => {} })
    expect(document.querySelectorAll('.day-slot')).toHaveLength(140)
    expect(screen.getByLabelText('Wed 9 Dec, today, not done yet')).toBeInTheDocument()
  })
})

describe('laptop keyboard', () => {
  it('ArrowDown moves the open habit; Space toggles it once', async () => {
    wide(true)
    const vm = makeVm()
    const [a, b] = vm.habits.map((h) => h.subject.id)
    const actions = mkActions()
    render(SunListView, { vm, actions, openId: a, toast: null })
    const list = screen.getByRole('list', { name: 'Habits' })
    await fireEvent.keyDown(list, { key: 'ArrowDown' })
    expect(actions.openHabit).toHaveBeenCalledWith(b)
    await fireEvent.keyDown(list, { key: ' ' })
    expect(actions.toggleToday).toHaveBeenCalledTimes(1)
    expect(actions.toggleToday).toHaveBeenCalledWith(a) // openId prop has not changed in this test
  })
  it('does nothing while an input is focused', async () => {
    wide(true)
    const vm = makeVm()
    const actions = mkActions()
    render(SunListView, { vm, actions, openId: vm.habits[0].subject.id, toast: null })
    const input = document.createElement('input')
    document.body.append(input)
    input.focus()
    await fireEvent.keyDown(input, { key: ' ' })
    await fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(actions.toggleToday).not.toHaveBeenCalled()
    expect(actions.openHabit).not.toHaveBeenCalled()
    input.remove()
  })
  it('does nothing while a dialog is open', async () => {
    wide(true)
    const vm = makeVm()
    const actions = mkActions()
    render(SunListView, { vm, actions, openId: vm.habits[0].subject.id, toast: null })
    const d = document.createElement('div')
    d.setAttribute('role', 'dialog')
    document.body.append(d)
    await fireEvent.keyDown(document.body, { key: 'ArrowDown' })
    expect(actions.openHabit).not.toHaveBeenCalled()
    d.remove()
  })
  it('a focused circle toggles exactly once for Space, and for Enter', async () => {
    wide(true)
    const vm = makeVm()
    const [a] = vm.habits.map((h) => h.subject.id)
    const actions = mkActions()
    render(SunListView, { vm, actions, openId: a, toast: null })
    const circle = screen.getByRole('button', { name: 'Guitar practice, mark done' })
    circle.focus()
    for (const key of [' ', 'Enter']) {
      actions.toggleToday.mockClear()
      // The browser fires the native click after keydown; our handler must not add a second toggle.
      const notPrevented = await fireEvent.keyDown(circle, { key })
      await fireEvent.click(circle)
      expect(notPrevented).toBe(true)
      expect(actions.toggleToday).toHaveBeenCalledTimes(1)
      expect(actions.toggleToday).toHaveBeenCalledWith(a)
    }
  })
  it('Space on the + button does not toggle a habit', async () => {
    wide(true)
    const vm = makeVm()
    const actions = mkActions()
    render(SunListView, { vm, actions, openId: vm.habits[0].subject.id, toast: null })
    const add = screen.getByRole('button', { name: 'Add a habit' })
    add.focus()
    await fireEvent.keyDown(add, { key: ' ' })
    expect(actions.toggleToday).not.toHaveBeenCalled()
  })
  it('ArrowUp moves back; both arrows clamp at the ends', async () => {
    wide(true)
    const vm = makeVm()
    const [a, b] = vm.habits.map((h) => h.subject.id)
    const actions = mkActions()
    const view = render(SunListView, { vm, actions, openId: b, toast: null })
    await fireEvent.keyDown(document.body, { key: 'ArrowUp' })
    expect(actions.openHabit).toHaveBeenCalledWith(a)
    actions.openHabit.mockClear()
    await fireEvent.keyDown(document.body, { key: 'ArrowDown' }) // last stays put
    expect(actions.openHabit).not.toHaveBeenCalled()
    await view.rerender({ openId: a })
    await fireEvent.keyDown(document.body, { key: 'ArrowUp' }) // first stays put
    expect(actions.openHabit).not.toHaveBeenCalled()
  })
  it('with no habits the keys do nothing and are not prevented', async () => {
    wide(true)
    const vm = buildViewModel(newDoc(new Date(2026, 10, 25)), NOW)
    const actions = mkActions()
    render(SunListView, { vm, actions, openId: null, toast: null })
    expect(await fireEvent.keyDown(document.body, { key: 'ArrowDown' })).toBe(true)
    expect(await fireEvent.keyDown(document.body, { key: ' ' })).toBe(true)
    expect(actions.openHabit).not.toHaveBeenCalled()
    expect(actions.toggleToday).not.toHaveBeenCalled()
  })
  it('phone layout ignores the keys', async () => {
    wide(false)
    const vm = makeVm()
    const actions = mkActions()
    render(SunListView, { vm, actions, openId: vm.habits[0].subject.id, toast: null })
    await fireEvent.keyDown(document.body, { key: 'ArrowDown' })
    expect(actions.openHabit).not.toHaveBeenCalled()
  })
})

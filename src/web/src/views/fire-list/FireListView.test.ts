import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { addSubject, newDoc, toggleToday } from '../../lib/domain/actions'
import { buildViewModel } from '../../lib/viewModel'
import FireListView from './FireListView.svelte'

const YESTERDAY = new Date(2026, 11, 8, 10), MORNING = new Date(2026, 11, 9, 10), EVENING = new Date(2026, 11, 9, 19)
const mkActions = () => ({ toggleToday: vi.fn(), openAmount: vi.fn(), increment: vi.fn(), fires: vi.fn(), edit: vi.fn(), legend: vi.fn(), undo: vi.fn(), openHabit: vi.fn(), spendFire: vi.fn(), add: vi.fn() })
function docWithStreaks() {
  let doc = newDoc(YESTERDAY)
  for (const name of ['Read', 'Walk']) doc = addSubject(doc, { name, type: 'check' }, YESTERDAY)
  for (const s of doc.subjects) doc = toggleToday(doc, s.id, YESTERDAY).doc
  return doc
}
const show = (doc: ReturnType<typeof docWithStreaks>, now: Date, actions = mkActions()) =>
  render(FireListView, { vm: buildViewModel(doc, now), actions, openId: null, toast: null })
afterEach(cleanup)

describe('FireListView', () => {
  it('in the evening with undone streaks, the number is the count at risk and the banner warns', () => {
    show(docWithStreaks(), EVENING)
    expect(screen.getByRole('img', { name: '2 habits at risk' })).toBeInTheDocument()
    expect(screen.getByText(/5h 00m until midnight/)).toBeInTheDocument()
    expect(document.querySelector('[data-state="risk"]')).not.toBeNull()
  })
  it('counts down as habits are done', () => {
    const doc = docWithStreaks()
    const done = toggleToday(doc, doc.subjects[0].id, EVENING).doc
    show(done, EVENING)
    expect(screen.getByRole('img', { name: '1 habit at risk' })).toBeInTheDocument()
  })
  it('in the morning nothing is at risk: it counts habits to go', () => {
    show(docWithStreaks(), MORNING)
    expect(screen.queryByText(/at risk/i)).toBeNull()
    expect(screen.getByText('2 to go today')).toBeInTheDocument()
    expect(document.querySelector('[data-state="open"]')).not.toBeNull()
  })
  it('with everything done it says the streak is saved', () => {
    let doc = docWithStreaks()
    for (const s of doc.subjects) doc = toggleToday(doc, s.id, EVENING).doc
    show(doc, EVENING)
    expect(screen.getByText('Streak saved')).toBeInTheDocument()
    expect(document.querySelector('[data-state="saved"]')).not.toBeNull()
  })
  it('tapping a circle toggles that habit', async () => {
    const actions = mkActions(), doc = docWithStreaks()
    show(doc, EVENING, actions)
    await fireEvent.click(screen.getByRole('button', { name: /Read, mark/ }))
    expect(actions.toggleToday).toHaveBeenCalledWith(doc.subjects[0].id)
  })
  it('an empty list offers to add a habit', async () => {
    const actions = mkActions()
    render(FireListView, { vm: buildViewModel(newDoc(MORNING), MORNING), actions, openId: null, toast: null })
    await fireEvent.click(screen.getAllByRole('button', { name: 'Add a habit' }).at(-1)!)
    expect(actions.add).toHaveBeenCalled()
  })
})

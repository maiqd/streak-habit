import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { toggleToday } from '../../lib/domain/actions'
import { buildViewModel } from '../../lib/viewModel'
import { docWithStreaks, EVENING, mkActions } from '../shared/riskTestHelpers'
import FocusView from './FocusView.svelte'

const show = (doc: ReturnType<typeof docWithStreaks>, now: Date, actions = mkActions()) => render(FocusView, { vm: buildViewModel(doc, now), actions, openId: null, toast: null })
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('FocusView', () => {
  it('starts on the first undone habit', () => {
    const doc = docWithStreaks()
    show(toggleToday(doc, doc.subjects[0].id, EVENING).doc, EVENING)
    expect(screen.getByRole('heading', { name: 'Walk' })).toBeInTheDocument()
  })
  it('the arrows move between habits and wrap', async () => {
    show(docWithStreaks(), EVENING)
    expect(screen.getByRole('heading', { name: 'Read' })).toBeInTheDocument()
    await fireEvent.click(screen.getByRole('button', { name: 'Next habit' }))
    expect(screen.getByRole('heading', { name: 'Walk' })).toBeInTheDocument()
    await fireEvent.click(screen.getByRole('button', { name: 'Previous habit' }))
    await fireEvent.click(screen.getByRole('button', { name: 'Previous habit' }))
    expect(screen.getByRole('heading', { name: 'Stretch' })).toBeInTheDocument()
  })
  it('tapping toggles the shown habit, then moves on to the next undone one', async () => {
    vi.useFakeTimers()
    const actions = mkActions(), doc = docWithStreaks()
    show(doc, EVENING, actions)
    await fireEvent.click(screen.getByRole('button', { name: /Read, mark/ }))
    expect(actions.toggleToday).toHaveBeenCalledWith(doc.subjects[0].id)
    await vi.advanceTimersByTimeAsync(800)
    expect(screen.getByRole('heading', { name: 'Walk' })).toBeInTheDocument()
  })
  it('shows how many streaks are at risk', () => {
    show(docWithStreaks(), EVENING)
    expect(screen.getByText('3 at risk')).toBeInTheDocument()
  })
})

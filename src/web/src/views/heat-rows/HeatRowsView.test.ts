import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { afterEach, describe, expect, it } from 'vitest'
import { toggleToday } from '../../lib/domain/actions'
import { buildViewModel } from '../../lib/viewModel'
import { docWithStreaks, EVENING, mkActions } from '../shared/riskTestHelpers'
import HeatRowsView from './HeatRowsView.svelte'

const show = (doc: ReturnType<typeof docWithStreaks>, now: Date, actions = mkActions()) => render(HeatRowsView, { vm: buildViewModel(doc, now), actions, openId: null, toast: null })
afterEach(cleanup)

describe('HeatRowsView', () => {
  it('shows 28 heat cells per habit, with yesterday done', () => {
    show(docWithStreaks(['Read']), EVENING)
    const cells = document.querySelectorAll('.heat i')
    expect(cells.length).toBe(28)
    expect(cells[26].classList.contains('done')).toBe(true) // yesterday
    expect(cells[27].classList.contains('done')).toBe(false) // today, not done yet
  })
  it('the heat strip has a text summary for screen readers', () => {
    show(docWithStreaks(['Read']), EVENING)
    expect(screen.getByRole('img', { name: 'Last 28 days: 1 done' })).toBeInTheDocument()
  })
  it('flags the undone habits at risk in the evening and clears a done one', () => {
    const doc = docWithStreaks(['Read', 'Walk'])
    show(toggleToday(doc, doc.subjects[0].id, EVENING).doc, EVENING)
    expect(document.querySelectorAll('.hrow.risk').length).toBe(1)
  })
  it('tapping a row circle toggles that habit', async () => {
    const actions = mkActions(), doc = docWithStreaks(['Read'])
    show(doc, EVENING, actions)
    await fireEvent.click(screen.getByRole('button', { name: /Read, mark/ }))
    expect(actions.toggleToday).toHaveBeenCalledWith(doc.subjects[0].id)
  })
})

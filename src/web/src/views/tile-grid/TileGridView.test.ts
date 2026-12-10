import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { afterEach, describe, expect, it } from 'vitest'
import { toggleToday } from '../../lib/domain/actions'
import { buildViewModel } from '../../lib/viewModel'
import { docWithStreaks, EVENING, MORNING, mkActions } from '../shared/riskTestHelpers'
import TileGridView from './TileGridView.svelte'

const show = (doc: ReturnType<typeof docWithStreaks>, now: Date, actions = mkActions()) => render(TileGridView, { vm: buildViewModel(doc, now), actions, openId: null, toast: null })
afterEach(cleanup)

describe('TileGridView', () => {
  it('shows one tile per habit and marks the undone ones at risk in the evening', () => {
    show(docWithStreaks(), EVENING)
    expect(document.querySelectorAll('.tile').length).toBe(3)
    expect(document.querySelectorAll('.tile.risk').length).toBe(3)
    expect(screen.getByText('3 at risk')).toBeInTheDocument()
  })
  it('a done tile is no longer at risk', () => {
    const doc = docWithStreaks()
    show(toggleToday(doc, doc.subjects[0].id, EVENING).doc, EVENING)
    expect(document.querySelectorAll('.tile.risk').length).toBe(2)
    expect(screen.getByText('2 at risk')).toBeInTheDocument()
  })
  it('nothing is at risk in the morning', () => {
    show(docWithStreaks(), MORNING)
    expect(document.querySelectorAll('.tile.risk').length).toBe(0)
    expect(screen.getByText('3 to go')).toBeInTheDocument()
  })
  it('tapping a tile circle toggles that habit', async () => {
    const actions = mkActions(), doc = docWithStreaks()
    show(doc, EVENING, actions)
    await fireEvent.click(screen.getByRole('button', { name: /Walk, mark/ }))
    expect(actions.toggleToday).toHaveBeenCalledWith(doc.subjects[1].id)
  })
})

import { cleanup, render, screen } from '@testing-library/svelte'
import { afterEach, describe, expect, it } from 'vitest'
import { toggleToday } from '../../lib/domain/actions'
import { buildViewModel } from '../../lib/viewModel'
import { docWithStreaks, EVENING, MORNING, mkActions } from '../shared/riskTestHelpers'
import SunListView from './SunListView.svelte'

const show = (doc: ReturnType<typeof docWithStreaks>, now: Date, warn?: boolean) =>
  render(SunListView, { vm: buildViewModel(doc, now), actions: mkActions(), openId: null, toast: null, ...(warn === undefined ? {} : { warn }) })
afterEach(cleanup)

describe('Sun list evening streak warning', () => {
  it('after 18:00 with undone streaks it says how many are left tonight and tints their streak numbers', () => {
    show(docWithStreaks(), EVENING)
    expect(screen.getByText('3 left tonight')).toBeInTheDocument()
    expect(document.querySelectorAll('.streak.risk').length).toBe(3)
  })
  it('a habit that is done is no longer counted or tinted', () => {
    const doc = docWithStreaks()
    show(toggleToday(doc, doc.subjects[0].id, EVENING).doc, EVENING)
    expect(screen.getByText('2 left tonight')).toBeInTheDocument()
    expect(document.querySelectorAll('.streak.risk').length).toBe(2)
  })
  it('is absent before the evening, so the daytime look is unchanged', () => {
    show(docWithStreaks(), MORNING)
    expect(screen.queryByText(/left tonight/)).toBeNull()
    expect(document.querySelectorAll('.streak.risk').length).toBe(0)
  })
  it('is absent when the user turned the warning off', () => {
    show(docWithStreaks(), EVENING, false)
    expect(screen.queryByText(/left tonight/)).toBeNull()
    expect(document.querySelectorAll('.streak.risk').length).toBe(0)
  })
})

import { cleanup, fireEvent, render } from '@testing-library/svelte'
import { afterEach, describe, expect, it } from 'vitest'
import { addSubject, newDoc, toggleToday } from '../../lib/domain/actions'
import { buildViewModel } from '../../lib/viewModel'
import LaptopLayout from './LaptopLayout.svelte'

const NOW = new Date(2026, 11, 9, 12)
afterEach(cleanup)

describe('LaptopLayout tap effect', () => {
  it('does not fire particles for a different, already-done habit when the open habit changes', async () => {
    let doc = newDoc(NOW)
    doc = addSubject(doc, { name: 'A', type: 'check' }, NOW)
    doc = addSubject(doc, { name: 'B', type: 'check' }, NOW)
    const idB = doc.subjects[1].id
    doc = toggleToday(doc, idB, NOW).doc // B is already done
    const [a, b] = buildViewModel(doc, NOW).habits
    const today = buildViewModel(doc, NOW).today
    const props = (habit: typeof a) => ({ habit, today, onToggle: () => {}, onSpend: () => {}, onLegend: () => {} })

    const view = render(LaptopLayout, props(a))
    await fireEvent.click(view.getByRole('button', { name: /A, today, done/ }))
    await view.rerender(props({ ...a, state: { ...a.state, todayDone: true }, completion: 1 }))
    expect(view.container.querySelectorAll('.p').length).toBe(18) // A was tapped here, so it fires
    await view.rerender(props(b))
    expect(view.container.querySelectorAll('.p').length).toBe(0)
  })
})

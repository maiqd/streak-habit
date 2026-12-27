import { cleanup, render } from '@testing-library/svelte'
import { afterEach, expect, it, vi } from 'vitest'
import { addSubject, newDoc } from '../../lib/domain/actions'
import { buildViewModel } from '../../lib/viewModel'
import HistoryGrid from './HistoryGrid.svelte'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

it('scrolls to the newest week again when the day changes', async () => {
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(520)
  const now = new Date(2026, 11, 13, 23)
  const vm = buildViewModel(addSubject(newDoc(now), { name: 'Read', type: 'check' }, now), now)
  const props = { habit: vm.habits[0], today: vm.today, onSpend: () => {}, onLegend: () => {} }
  const view = render(HistoryGrid, props)
  const scroller = view.container.querySelector<HTMLElement>('.scroll')!
  expect(scroller.scrollLeft).toBe(520)
  scroller.scrollLeft = 0
  await view.rerender({ ...props, today: '2026-12-14' })
  expect(scroller.scrollLeft).toBe(520)
})

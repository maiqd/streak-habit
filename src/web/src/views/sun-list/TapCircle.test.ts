import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { afterEach, describe, expect, it, vi } from 'vitest'
import TapCircle from './TapCircle.svelte'

const props = (over: Record<string, unknown> = {}) => ({ kind: 'check' as const, done: false, completion: 0, label: 'Read', onTap: () => {}, ...over })
const particles = (c: HTMLElement) => c.querySelectorAll('.p')
afterEach(cleanup)

describe('TapCircle particles', () => {
  it('renders no particles for a circle that is already done on mount', () => {
    const { container } = render(TapCircle, props({ done: true, completion: 1 }))
    expect(particles(container).length).toBe(0)
  })
  it('renders 18 particles after an undone circle is tapped and becomes done', async () => {
    const onTap = vi.fn()
    const view = render(TapCircle, props({ onTap }))
    await fireEvent.click(screen.getByRole('button'))
    await view.rerender(props({ onTap, done: true, completion: 1 }))
    expect(onTap).toHaveBeenCalledTimes(1)
    expect(particles(view.container).length).toBe(18)
  })
  it('renders particles when celebrate turns on as the circle becomes done', async () => {
    const view = render(TapCircle, props())
    await view.rerender(props({ done: true, completion: 1, celebrate: true }))
    expect(particles(view.container).length).toBe(18)
  })
  it('does not add particles when a done circle is tapped to undo', async () => {
    const view = render(TapCircle, props({ done: true, completion: 1 }))
    await fireEvent.click(screen.getByRole('button'))
    await view.rerender(props({ done: false }))
    await view.rerender(props({ done: true, completion: 1 }))
    expect(particles(view.container).length).toBe(0)
  })
})

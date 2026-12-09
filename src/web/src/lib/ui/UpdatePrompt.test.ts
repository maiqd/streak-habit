import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { afterEach, describe, expect, it, vi } from 'vitest'

const updateSW = vi.fn()
let opts: { onNeedRefresh?: () => void } = {}
vi.mock('virtual:pwa-register', () => ({
  registerSW: (o: { onNeedRefresh?: () => void }) => {
    opts = o
    return updateSW
  },
}))

import UpdatePrompt from './UpdatePrompt.svelte'

afterEach(() => {
  cleanup()
  updateSW.mockClear()
})

describe('UpdatePrompt', () => {
  it('is hidden until onNeedRefresh fires, then shows the prompt', async () => {
    render(UpdatePrompt)
    expect(screen.queryByText('New version available')).toBeNull()
    opts.onNeedRefresh!()
    expect(await screen.findByText('New version available')).toBeInTheDocument()
  })

  it('Reload calls the update function returned by registerSW', async () => {
    render(UpdatePrompt)
    opts.onNeedRefresh!()
    await fireEvent.click(await screen.findByRole('button', { name: 'Reload' }))
    expect(updateSW).toHaveBeenCalledWith(true)
  })
})

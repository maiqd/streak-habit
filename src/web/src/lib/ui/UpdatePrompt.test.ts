import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { afterEach, describe, expect, it, vi } from 'vitest'

const updateSW = vi.fn()
type Options = { onNeedRefresh?: () => void; onRegisteredSW?: (url: string, r?: ServiceWorkerRegistration) => void }
let opts: Options = {}
vi.mock('virtual:pwa-register', () => ({
  registerSW: (o: Options) => {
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

  it('looks for a new version every hour while the app stays open', async () => {
    vi.useFakeTimers()
    try {
      const update = vi.fn().mockRejectedValueOnce(new TypeError('offline')).mockResolvedValue(undefined)
      const { unmount } = render(UpdatePrompt)
      opts.onRegisteredSW!('/sw.js', { update } as unknown as ServiceWorkerRegistration)
      expect(update).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(2 * 60 * 60_000)
      expect(update).toHaveBeenCalledTimes(2)
      unmount()
      await vi.advanceTimersByTimeAsync(60 * 60_000)
      expect(update).toHaveBeenCalledTimes(2)
    } finally { vi.useRealTimers() }
  })
})

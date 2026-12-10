import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { afterEach, describe, expect, it } from 'vitest'
import { getMix } from '../theme/appearance'
import DailyMix from './DailyMix.svelte'

const mem = (): Storage => {
  const m = new Map<string, string>()
  return { get length() { return m.size }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, getItem: (k) => m.get(k) ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, String(v)) }
}
afterEach(cleanup)

describe('DailyMix', () => {
  it('is off by default and hides the rotate options and today line', () => {
    render(DailyMix, { storage: mem() })
    expect(screen.getByRole('checkbox', { name: /surprise me each day/i })).not.toBeChecked()
    expect(screen.queryByRole('checkbox', { name: /themes/i })).toBeNull()
    expect(screen.queryByText(/today:/i)).toBeNull()
  })
  it('turning it on stores the setting, shows the options and paints a themed day', async () => {
    const storage = mem()
    render(DailyMix, { storage })
    await fireEvent.click(screen.getByRole('checkbox', { name: /surprise me each day/i }))
    expect(getMix(storage).on).toBe(true)
    expect(screen.getByRole('checkbox', { name: /themes/i })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /animations/i })).toBeChecked()
    expect(screen.getByText(/today:/i)).toBeInTheDocument()
    expect(document.documentElement.dataset.flame).toBeTruthy()
  })
  it('has a Rotate layouts option that is off until ticked', async () => {
    const storage = mem()
    render(DailyMix, { storage })
    await fireEvent.click(screen.getByRole('checkbox', { name: /surprise me each day/i }))
    const box = screen.getByRole('checkbox', { name: /layouts/i })
    expect(box).not.toBeChecked()
    await fireEvent.click(box)
    expect(getMix(storage).rotate.layout).toBe(true)
  })
  it('unticking a rotate option stores it', async () => {
    const storage = mem()
    render(DailyMix, { storage })
    await fireEvent.click(screen.getByRole('checkbox', { name: /surprise me each day/i }))
    await fireEvent.click(screen.getByRole('checkbox', { name: /animations/i }))
    expect(getMix(storage).rotate).toEqual({ theme: true, fx: false, layout: false })
  })
})

import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { afterEach, describe, expect, it } from 'vitest'
import { getLayout, getWarn } from '../theme/appearance'
import LayoutPicker from './LayoutPicker.svelte'

const mem = (): Storage => {
  const m = new Map<string, string>()
  return { get length() { return m.size }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, getItem: (k) => m.get(k) ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, String(v)) }
}
afterEach(cleanup)

describe('LayoutPicker', () => {
  it('lists the five layouts with Sun list selected by default', () => {
    render(LayoutPicker, { storage: mem() })
    expect(screen.getAllByRole('radio').map((r) => (r as HTMLInputElement).value)).toEqual(['sun-list', 'fire-list', 'tile-grid', 'focus', 'heat-rows'])
    expect(screen.getByRole('radio', { name: /sun list/i })).toBeChecked()
  })
  it('choosing a layout stores it', async () => {
    const storage = mem()
    render(LayoutPicker, { storage })
    await fireEvent.click(screen.getByRole('radio', { name: /tile grid/i }))
    expect(getLayout(storage)).toBe('tile-grid')
    expect(screen.getByRole('radio', { name: /tile grid/i })).toBeChecked()
  })
  it('the evening warning is on by default and can be turned off', async () => {
    const storage = mem()
    render(LayoutPicker, { storage })
    const box = screen.getByRole('checkbox', { name: /evening streak warning/i })
    expect(box).toBeChecked()
    expect(getWarn(storage)).toBe(true)
    await fireEvent.click(box)
    expect(getWarn(storage)).toBe(false)
  })
})

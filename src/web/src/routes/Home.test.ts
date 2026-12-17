import { fireEvent, render, screen, within } from '@testing-library/svelte'
import { describe, expect, it } from 'vitest'
import { addSubject, newDoc } from '../lib/domain/actions'
import { saveDoc, STORAGE_KEY } from '../lib/domain/persistence'
import type { Entry } from '../lib/domain/types'
import { createStore } from '../lib/store.svelte'
import { setLayout, type Layout } from '../lib/theme/appearance'
import Home from './Home.svelte'

const mem = (init: Record<string, string> = {}): Storage => {
  const m = new Map(Object.entries(init))
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k), clear: () => m.clear(), key: () => null, get length() { return m.size } }
}

describe('Home', () => {
  it('shows Welcome once; dismissing marks onboarding seen', async () => {
    const store = createStore(mem(), () => new Date())
    render(Home, { store })
    await fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(store.doc.onboardingSeen).toBe(true)
    store.dispose()
  })
  it('corrupt banner offers Start fresh; newer-version does not', async () => {
    const storage = mem({ [STORAGE_KEY]: 'nope' })
    const store = createStore(storage, () => new Date())
    const { unmount } = render(Home, { store })
    await fireEvent.click(screen.getByRole('button', { name: 'Start fresh' }))
    expect(screen.queryByRole('alert')).toBeNull()
    unmount(); store.dispose()

    const s2 = createStore(mem({ [STORAGE_KEY]: JSON.stringify({ schemaVersion: 2, subjects: [], entries: [] }) }), () => new Date())
    render(Home, { store: s2 })
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start fresh' })).toBeNull()
    s2.dispose()
  })
  it('corrupt data that could not be backed up: no backup claim, no Start fresh', () => {
    const storage = mem({ [STORAGE_KEY]: 'nope' })
    const setItem = storage.setItem
    storage.setItem = (k, v) => { if (k !== STORAGE_KEY) throw new Error('quota'); setItem(k, v) }
    const store = createStore(storage, () => new Date())
    const { container } = render(Home, { store })
    const alert = within(container).getByRole('alert')
    expect(alert).toHaveTextContent('could not be read')
    expect(alert).not.toHaveTextContent('kept as a backup')
    expect(within(container).queryByRole('button', { name: 'Start fresh' })).toBeNull()
    store.dispose()
  })
  it('renders the layout chosen in settings, Sun list by default', () => {
    const storage = mem()
    const a = createStore(storage, () => new Date())
    const first = render(Home, { store: a, storage })
    expect(first.container.querySelector('[data-layout]')?.getAttribute('data-layout')).toBe('sun-list')
    first.unmount(); a.dispose()
    for (const layout of ['fire-list', 'tile-grid', 'focus', 'heat-rows'] as Layout[]) {
      setLayout(storage, layout)
      const st = createStore(storage, () => new Date())
      const r = render(Home, { store: st, storage })
      expect(r.container.querySelector('[data-layout]')?.getAttribute('data-layout'), layout).toBe(layout)
      r.unmount(); st.dispose()
    }
  })
  it.each(['fire-list', 'tile-grid', 'heat-rows'] as Layout[])('%s: a missed day is repaired from the habit sheet', async (layout) => {
    const now = new Date(2026, 11, 9, 12), created = new Date(2026, 10, 20)
    const storage = mem()
    setLayout(storage, layout)
    const base = addSubject(newDoc(created), { name: 'Read', type: 'check', unit: null, goal: null }, created)
    const entries: Entry[] = ['22', '23', '24', '25', '26'].map((d) => ({ id: d, subjectId: base.subjects[0].id, date: `2026-11-${d}`, value: 1, isFireFilled: false, createdAt: created.toISOString(), updatedAt: created.toISOString(), deletedAt: null }))
    saveDoc(storage, { ...base, onboardingSeen: true, fireExplainerSeen: true, entries })
    const store = createStore(storage, () => now)
    const { unmount } = render(Home, { store, storage })
    await fireEvent.click(screen.getByRole('button', { name: 'Read' }))
    const day = screen.getByRole('button', { name: 'Fri 27 Nov, missed, cover with a fire' })
    await fireEvent.click(day)
    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(store.doc.entries.some((e) => e.isFireFilled)).toBe(false)
    await fireEvent.click(screen.getByRole('button', { name: 'Read' }))
    await fireEvent.click(screen.getByRole('button', { name: 'Fri 27 Nov, missed, cover with a fire' }))
    await fireEvent.click(screen.getByRole('button', { name: 'Spend a fire' }))
    expect(store.doc.entries.some((e) => e.isFireFilled && e.date === '2026-11-27')).toBe(true)
    unmount(); store.dispose()
  })
})

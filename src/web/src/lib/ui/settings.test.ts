import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addSubject, newDoc } from '../domain/actions'
import { STORAGE_KEY } from '../domain/persistence'
import { exportFilename } from '../domain/transfer'
import type { StreakDoc } from '../domain/types'
import { auth } from '../auth.svelte'
import { createStore } from '../store.svelte'
import { createSync } from '../sync.svelte'
import { builtInThemes } from '../theme/builtin'
import Home from '../../routes/Home.svelte'
import Settings from '../../routes/Settings.svelte'
import { fakeReminders } from './testReminders'

const mem = (init: Record<string, string> = {}): Storage => {
  const m = new Map(Object.entries(init))
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k), clear: () => m.clear(), key: () => null, get length() { return m.size } }
}
const NOW = new Date(2026, 5, 10, 12)
const pack = (over: Record<string, unknown> = {}) => ({
  id: 'mine', name: 'Mine', version: '1.0.0', themeApi: 1, view: { id: 'sun-list' },
  tokens: structuredClone(builtInThemes[1].tokens), ...over, // High contrast passes the floor; Dawn light is exempt
})
const lowContrast = () => {
  const p = pack(); p.tokens.light.text = '#cccccc'; return p
}
const file = (text: string) => new File([text], 'x.json', { type: 'application/json' })
const upload = (input: HTMLElement, text: string) => fireEvent.change(input, { target: { files: [file(text)] } })
const openAdd = () => fireEvent.click(screen.getByRole('button', { name: 'Add theme' }))
const withSubject = (): StreakDoc => addSubject(newDoc(NOW), { name: 'Read', type: 'check' }, NOW)

let storage: Storage
beforeEach(() => { storage = mem() })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

const setup = (initial?: StreakDoc, ls = storage) => {
  const s = mem(initial ? { [STORAGE_KEY]: JSON.stringify(initial) } : {})
  const store = createStore(s, () => NOW)
  render(Settings, { store, reminders: fakeReminders(), sync: createSync({ store, auth, storage: s }), storage: ls })
  return store
}

describe('import', () => {
  it('invalid text shows the error and leaves the doc unchanged', async () => {
    const store = setup(withSubject())
    const before = store.doc
    await upload(screen.getByLabelText('Import from file'), 'not json')
    expect(await screen.findByRole('alert')).toHaveTextContent('File is not valid JSON.')
    expect(store.doc).toBe(before)
  })
  it('valid import previews counts and applies only after Confirm', async () => {
    const incoming = withSubject()
    const store = setup()
    await upload(screen.getByLabelText('Import from file'), JSON.stringify(incoming))
    expect(await screen.findByText(/1 habit added/)).toBeInTheDocument()
    expect(store.doc.subjects).toHaveLength(0)
    await fireEvent.click(screen.getByRole('button', { name: 'Confirm import' }))
    expect(store.doc.subjects).toHaveLength(1)
  })
  it('Cancel after a valid pick applies nothing', async () => {
    const store = setup()
    const input = screen.getByLabelText('Import from file')
    await upload(input, JSON.stringify(withSubject()))
    await fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
    expect(store.doc.subjects).toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Confirm import' })).toBeNull()
  })
  it('refuses to apply when the doc changed after the pick', async () => {
    const store = setup()
    const incoming = withSubject()
    await upload(screen.getByLabelText('Import from file'), JSON.stringify(incoming))
    await screen.findByRole('button', { name: 'Confirm import' })
    // the same subject now exists locally, so the previewed "1 added" is stale
    store.dispatch((d) => ({ ...d, subjects: incoming.subjects }))
    const changed = store.doc
    await fireEvent.click(screen.getByRole('button', { name: 'Confirm import' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Your data changed since you picked the file. Pick it again.')
    expect(store.doc).toBe(changed)
  })
  it('refuses a file over 20 MB without reading it', async () => {
    const store = setup()
    const big = file(JSON.stringify(withSubject()))
    Object.defineProperty(big, 'size', { value: 20_000_001 })
    const read = vi.spyOn(big, 'text')
    await fireEvent.change(screen.getByLabelText('Import from file'), { target: { files: [big] } })
    expect(await screen.findByRole('alert')).toHaveTextContent('File is larger than 20 MB.')
    expect(read).not.toHaveBeenCalled()
    expect(store.doc.subjects).toHaveLength(0)
  })
  it('is blocked while loadError is set, and says why', async () => {
    const store = createStore(mem({ [STORAGE_KEY]: 'nope' }), () => NOW)
    render(Settings, { store, reminders: fakeReminders(), sync: createSync({ store, auth, storage }), storage })
    expect(screen.getByLabelText('Import from file')).toBeDisabled()
    expect(screen.getByText(/Import is unavailable/)).toBeInTheDocument()
  })
})

describe('export', () => {
  it('says so and records nothing when the browser cannot make the file', async () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => { throw new Error('no') } }))
    const store = setup()
    await fireEvent.click(screen.getByRole('button', { name: 'Export data' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save the file.')
    expect(store.doc.lastExportedAt).toBeNull()
  })
  it('downloads under exportFilename(now) and records the export', async () => {
    const create = vi.fn(() => 'blob:x'), revoke = vi.fn()
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }))
    let name = ''
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { name = this.download })
    vi.useFakeTimers()
    const store = setup()
    await fireEvent.click(screen.getByRole('button', { name: 'Export data' }))
    expect(name).toBe(exportFilename(NOW))
    expect(revoke).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    expect(revoke).toHaveBeenCalledWith('blob:x')
    expect(store.doc.lastExportedAt).toBe(NOW.toISOString())
  })
  it('is disabled while loadError is set', () => {
    const store = createStore(mem({ [STORAGE_KEY]: JSON.stringify({ schemaVersion: 2, subjects: [], entries: [] }) }), () => NOW)
    render(Settings, { store, reminders: fakeReminders(), sync: createSync({ store, auth, storage }), storage })
    expect(store.loadError).toBe('newer-version')
    expect(screen.getByRole('button', { name: 'Export data' })).toBeDisabled()
    store.dispose()
  })
})

describe('themes', () => {
  it('cannot be added while loadError is set, and says why', async () => {
    const store = createStore(mem({ [STORAGE_KEY]: 'nope' }), () => NOW)
    render(Settings, { store, reminders: fakeReminders(), sync: createSync({ store, auth, storage }), storage })
    await openAdd()
    expect(screen.getByLabelText('Install from file')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Install from URL' })).toBeDisabled()
    expect(screen.getByText(/Themes can't be added/)).toBeInTheDocument()
  })
  it('a low-contrast pack shows the failing pair and the list is unchanged', async () => {
    setup()
    const list = () => within(screen.getAllByRole('list')[0]).getAllByRole('listitem')
    const before = list().length
    await openAdd()
    await upload(screen.getByLabelText('Install from file'), JSON.stringify(lowContrast()))
    expect(await screen.findByRole('alert')).toHaveTextContent(/contrast/)
    expect(list()).toHaveLength(before)
  })
  it('selecting an installed theme sets it active and applies --accent', async () => {
    setup()
    const p = pack(); p.tokens.light.accent = '#0a5c36'; p.tokens.light.ring = '#0a5c36'
    await openAdd()
    await upload(screen.getByLabelText('Install from file'), JSON.stringify(p))
    await fireEvent.click(await screen.findByRole('button', { name: 'Use Mine' }))
    expect(storage.getItem('streak.theme.active')).toBe('mine')
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#0a5c36')
    expect(screen.getByRole('button', { name: 'Use Mine', pressed: true })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Current look' })).toHaveTextContent('Mine')
  })
  it('a successful install closes the Add theme sheet; Cancel closes it too', async () => {
    setup()
    await openAdd()
    expect(screen.getByRole('dialog', { name: 'Add a theme' })).toBeInTheDocument()
    await upload(screen.getByLabelText('Install from file'), JSON.stringify(pack()))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add a theme' })).toBeNull())
    await openAdd()
    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog', { name: 'Add a theme' })).toBeNull()
  })
  it('built-in themes have no options menu; the current look follows a swatch tap', async () => {
    setup()
    expect(screen.queryByRole('button', { name: /options/ })).toBeNull()
    await fireEvent.click(screen.getByRole('button', { name: 'Use High contrast' }))
    expect(screen.getByRole('region', { name: 'Current look' })).toHaveTextContent('High contrast')
  })
  it('uninstall failure shows as text', async () => {
    setup()
    await openAdd()
    await upload(screen.getByLabelText('Install from file'), JSON.stringify(pack()))
    await fireEvent.click(await screen.findByRole('button', { name: 'Mine options' }))
    const btn = screen.getByRole('button', { name: 'Uninstall Mine' })
    storage.setItem = () => { throw new Error('full') }
    await fireEvent.click(btn)
    expect(await screen.findByRole('alert')).toHaveTextContent(/Could not uninstall/)
  })
  const url = (u: string) => fireEvent.input(screen.getByLabelText('Theme URL'), { target: { value: u } })
  it('failed fetch shows Could not download the theme', async () => {
    setup()
    await openAdd()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('net')))
    await url('https://example.com/t.json')
    await fireEvent.click(screen.getByRole('button', { name: 'Install from URL' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not download the theme.')
  })
  it('a non-OK response shows the download error and installs nothing', async () => {
    setup()
    await openAdd()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(pack()), { status: 404 })))
    await url('https://example.com/t.json')
    await fireEvent.click(screen.getByRole('button', { name: 'Install from URL' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not download the theme.')
    expect(screen.queryByRole('button', { name: 'Use Mine' })).toBeNull()
  })
  it('rejects http: before fetching', async () => {
    setup()
    await openAdd()
    const f = vi.fn(); vi.stubGlobal('fetch', f)
    await url('http://example.com/t.json')
    await fireEvent.click(screen.getByRole('button', { name: 'Install from URL' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/https/)
    expect(f).not.toHaveBeenCalled()
  })
  it('stops reading past 200000 bytes and rejects', async () => {
    setup()
    await openAdd()
    let pulls = 0
    const body = new ReadableStream<Uint8Array>({ pull(c) { pulls++; c.enqueue(new Uint8Array(150_000)) } })
    const f = vi.fn().mockResolvedValue(new Response(body))
    vi.stubGlobal('fetch', f)
    await url('https://example.com/t.json')
    await fireEvent.click(screen.getByRole('button', { name: 'Install from URL' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not download the theme.')
    expect(pulls).toBeLessThan(5)
    expect(f).toHaveBeenCalledWith('https://example.com/t.json', { credentials: 'omit' })
  })
  it('installs a good pack from https', async () => {
    setup()
    await openAdd()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(pack()))))
    await url('https://example.com/t.json')
    await fireEvent.click(screen.getByRole('button', { name: 'Install from URL' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Use Mine' })).toBeInTheDocument())
  })
})

describe('legend', () => {
  it('? opens the legend', async () => {
    setup()
    await fireEvent.click(screen.getByRole('button', { name: 'What the circles mean' }))
    expect(screen.getByRole('dialog', { name: 'What the circles mean' })).toBeInTheDocument()
  })
})

describe('account', () => {
  afterEach(async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'Unauthorized.' }), { status: 401 })))
    await auth.refresh()
  })

  it('shows Sign out when signed in', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ email: 'a@example.com' }), { status: 200 })))
    await auth.refresh()
    setup(withSubject())
    expect(screen.getByText('a@example.com')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
  })

  it('Sign out calls logout and returns to Sign in', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes('/auth/logout')) return new Response(null, { status: 200 })
      return new Response(JSON.stringify({ email: 'a@example.com' }), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    await auth.refresh()
    setup(withSubject())
    await fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    const sheet = screen.getByRole('dialog', { name: 'Sign out?' })
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/auth/logout'))).toBe(false)
    await fireEvent.click(within(sheet).getByRole('button', { name: 'Sign out' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument())
    const logout = fetchMock.mock.calls.find(([u]) => String(u).includes('/auth/logout'))
    expect(logout?.[1]?.method).toBe('POST')
    expect((logout?.[1]?.headers as Headers).get('X-Streak-Request')).toBe('1')
  })

  it('signed out keeps Sign in', () => {
    setup(withSubject())
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull()
  })
})

describe('export nudge on Home', () => {
  const old = (): StreakDoc => ({ ...newDoc(new Date(2026, 4, 1)), onboardingSeen: true })
  it('shows when due; Dismiss records it and hides it', async () => {
    const store = createStore(mem({ [STORAGE_KEY]: JSON.stringify(old()) }), () => NOW)
    render(Home, { store })
    expect(screen.getByRole('region', { name: 'Back up your data' })).toBeInTheDocument()
    await fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(store.doc.nudgeDismissedAt).toBe(NOW.toISOString())
    expect(screen.queryByRole('region', { name: 'Back up your data' })).toBeNull()
  })
  it('is absent when not due', () => {
    const store = createStore(mem({ [STORAGE_KEY]: JSON.stringify({ ...old(), firstUsedAt: NOW.toISOString() }) }), () => NOW)
    render(Home, { store })
    expect(screen.queryByRole('region', { name: 'Back up your data' })).toBeNull()
  })
  it('shows the iOS hint when not standalone', () => {
    const store = createStore(mem({ [STORAGE_KEY]: JSON.stringify(old()) }), () => NOW)
    render(Home, { store })
    expect(screen.getByText(/Add to Home Screen/)).toBeInTheDocument()
  })
  it('hides the iOS hint when standalone', () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('standalone'), media: q, addEventListener() {}, removeEventListener() {} }))
    const store = createStore(mem({ [STORAGE_KEY]: JSON.stringify(old()) }), () => NOW)
    render(Home, { store })
    expect(screen.queryByText(/Add to Home Screen/)).toBeNull()
  })
})

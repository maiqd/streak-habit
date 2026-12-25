import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../../App.svelte'
import Settings from '../../routes/Settings.svelte'
import { auth } from '../auth.svelte'
import { addSubject, newDoc } from '../domain/actions'
import { STORAGE_KEY } from '../domain/persistence'
import { emptyBound } from '../domain/sync'
import { createStore } from '../store.svelte'
import type { createSync, SyncStatus } from '../sync.svelte'
import MergeSheet from './MergeSheet.svelte'
import SignOutSheet from './SignOutSheet.svelte'
import { fakeReminders } from './testReminders'

const NOW = new Date(2026, 5, 10, 12)
type Sync = ReturnType<typeof createSync>
const fake = (o: Partial<Sync> = {}): Sync => ({
  status: 'idle', error: null, pendingCount: 0, question: null, start() {}, dispose() {},
  answer: async () => {}, signOut: async () => ({ ok: true }), removeFromDevice: () => true, ...o,
} as Sync)
const storeWith = (bound: boolean) => {
  const guest = addSubject(newDoc(NOW), { name: 'Read', type: 'check' }, NOW)
  localStorage.setItem(STORAGE_KEY, JSON.stringify(bound ? emptyBound(guest, 'A', 'a@example.com', NOW) : guest))
  return createStore(localStorage, () => NOW)
}
const session = async (status: number | 'offline') => {
  vi.stubGlobal('fetch', async () => {
    if (status === 'offline') throw new TypeError('net')
    return new Response(JSON.stringify({ email: 'a@example.com' }), { status })
  })
  await auth.refresh()
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); auth.expire(); location.hash = '' })

describe('MergeSheet', () => {
  it('shows the counts and passes each answer on', async () => {
    const onAnswer = vi.fn(), onExport = vi.fn()
    render(MergeSheet, { question: { deviceHabits: 1, accountHabits: 4 }, onAnswer, onExport })
    const sheet = within(screen.getByRole('dialog', { name: "Add this device's habits?" }))
    expect(sheet.getByText('This device has 1 habit. Your account has 4.')).toBeInTheDocument()
    await fireEvent.click(sheet.getByRole('button', { name: 'Export a copy' }))
    expect(onExport).toHaveBeenCalledOnce()
    expect(onAnswer).not.toHaveBeenCalled()
    for (const name of ['Add them to my account', 'Use my account only', 'Cancel and sign out', 'Close']) await fireEvent.click(sheet.getByRole('button', { name }))
    await fireEvent.keyDown(window, { key: 'Escape' })
    expect(onAnswer.mock.calls.flat()).toEqual(['merge', 'account', 'cancel', 'cancel', 'cancel'])
  })
  it('appears over any route while there is a question', async () => {
    const answer = vi.fn(async () => {})
    location.hash = '#/settings'
    render(App, { store: storeWith(false), reminders: fakeReminders(), sync: fake({ question: { deviceHabits: 3, accountHabits: 4 }, answer }) })
    expect(screen.getByText('This device has 3 habits. Your account has 4.')).toBeInTheDocument()
    await fireEvent.click(screen.getByRole('button', { name: 'Add them to my account' }))
    expect(answer).toHaveBeenCalledWith('merge')
  })
})

describe('SignOutSheet', () => {
  it('waits, then shows the error and allows another try', async () => {
    let finish!: (e: string | null) => void
    render(SignOutSheet, { onConfirm: () => new Promise((r) => { finish = r }), onClose: () => {} })
    await fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(screen.getByRole('button', { name: 'Signing out' })).toBeDisabled()
    finish('Could not upload your latest changes.')
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not upload your latest changes.')
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeEnabled()
  })
})

describe('Settings account section', () => {
  const show = (bound: boolean, o: Partial<Sync> = {}) => render(Settings, { store: storeWith(bound), sync: fake(o), reminders: fakeReminders() })
  it.each<[SyncStatus, number, string]>([
    ['idle', 0, 'Up to date'], ['syncing', 1, 'Syncing'], ['idle', 1, 'Waiting to upload 1 change'], ['idle', 3, 'Waiting to upload 3 changes'],
    ['offline', 1, 'Offline. Changes are saved on this device.'], ['error', 1, 'Too many changes.'],
  ])('%s with %i unsent says "%s"', async (status, pendingCount, text) => {
    await session(200)
    show(true, { status, pendingCount, error: status === 'error' ? 'Too many changes.' : null })
    expect(screen.getByRole('status')).toHaveTextContent(text)
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
    expect(screen.queryByText(/Everything lives on this device/)).toBeNull()
  })
  it('sign-out says what happens to the habits', async () => {
    await session(200)
    const { unmount } = show(true)
    await fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(screen.getByText('Your habits stay in your account and are removed from this device.')).toBeInTheDocument()
    unmount()
    show(false)
    await fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(screen.getByText('Your habits stay on this device.')).toBeInTheDocument()
  })
  it('offline keeps showing the account', async () => {
    await session('offline')
    show(true, { status: 'offline' })
    expect(screen.getByText('a@example.com')).toBeInTheDocument()
  })
  it('an expired session offers sign-in and removal, and says when removal fails', async () => {
    await session(401)
    const removeFromDevice = vi.fn(() => false)
    show(true, { status: 'sign-in', removeFromDevice })
    expect(screen.getByRole('status')).toHaveTextContent('Sign in again to keep syncing')
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull()
    await fireEvent.click(screen.getByRole('button', { name: 'Remove from this device' }))
    expect(screen.getByRole('alert')).toHaveTextContent(/nothing was removed/)
    await fireEvent.click(screen.getByRole('button', { name: 'Sign in again' }))
    expect(location.hash).toBe('#/login')
  })
  it('a guest sees Sign in and the local-only copy', async () => {
    await session(401)
    show(false, { status: 'off' })
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.getByText(/Everything lives on this device/)).toBeInTheDocument()
    expect(screen.queryByText(/coming soon/)).toBeNull()
  })
})

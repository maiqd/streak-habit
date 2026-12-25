import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { createReminders, ReminderState } from '../reminders.svelte'
import Reminders from './Reminders.svelte'
import { fakeReminders } from './testReminders'

afterEach(() => { cleanup(); location.hash = '' })
const show = (o: Partial<ReturnType<typeof createReminders>>) => {
  const reminders = fakeReminders(o)
  render(Reminders, { reminders })
  return reminders
}

describe('Daily reminder section', () => {
  it.each([
    ['install', 'To get reminders, add Streak to your Home Screen: tap Share, then Add to Home Screen. Open it from there and sign in again.'],
    ['unsupported', "This browser can't show reminders."],
    ['blocked', "Notifications are blocked for Streak. Allow them in your device's settings, then come back."],
    ['unavailable', "Reminders aren't available right now."],
  ] as [ReminderState, string][])('%s explains why there is no switch', (state, text) => {
    show({ state })
    expect(screen.getByText(text)).toBeInTheDocument()
    expect(screen.queryByRole('switch')).toBeNull()
  })
  it('sends guests to sign in', async () => {
    show({ state: 'guest' })
    expect(screen.getByText('Sign in to get reminders.')).toBeInTheDocument()
    await fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(location.hash).toBe('#/login')
  })
  it('off shows only the switch, which turns it on', async () => {
    const r = show({ state: 'off', turnOn: vi.fn(async () => {}) })
    expect(screen.queryByLabelText('Remind me at')).toBeNull()
    await fireEvent.click(screen.getByRole('switch', { name: /Daily reminder/ }))
    expect(r.turnOn).toHaveBeenCalledOnce()
  })
  it('on shows the time and turns off', async () => {
    const r = show({ state: 'on', time: '20:00', turnOff: vi.fn(async () => {}), setTime: vi.fn(async () => {}) })
    const time = screen.getByLabelText('Remind me at') as HTMLInputElement
    expect(time.value).toBe('20:00')
    expect(screen.getByText(/The time applies to all your devices/)).toBeInTheDocument()
    await fireEvent.change(time, { target: { value: '21:30' } })
    expect(r.setTime).toHaveBeenCalledWith('21:30')
    await fireEvent.click(screen.getByRole('switch'))
    expect(r.turnOff).toHaveBeenCalledOnce()
  })
  it('puts the old time back when the new one was not saved', async () => {
    show({ state: 'on', time: '20:00', setTime: async () => {} })
    const time = screen.getByLabelText('Remind me at') as HTMLInputElement
    await fireEvent.change(time, { target: { value: '21:30' } })
    await vi.waitFor(() => expect(time.value).toBe('20:00'))
  })
  it('stopped offers to turn on again', async () => {
    const r = show({ state: 'stopped', turnOn: vi.fn(async () => {}) })
    expect(screen.getByText('Reminders stopped on this device.')).toBeInTheDocument()
    await fireEvent.click(screen.getByRole('button', { name: 'Turn on again' }))
    expect(r.turnOn).toHaveBeenCalledOnce()
  })
  it('the switch follows the tap while it works, and cannot be tapped twice', () => {
    show({ state: 'off', busy: 'on' })
    expect(screen.getByRole('switch')).toBeChecked()
    expect(screen.getByRole('switch')).toBeDisabled()
  })
  it('announces the confirmation and errors', () => {
    show({ state: 'on', message: 'You should see a notification now.' })
    expect(screen.getByRole('status')).toHaveTextContent('You should see a notification now.')
    cleanup()
    show({ state: 'off', error: 'Could not reach the server.' })
    expect(screen.getByRole('alert')).toHaveTextContent('Could not reach the server.')
  })
})

import type { createReminders } from '../reminders.svelte'

type Reminders = ReturnType<typeof createReminders>
export const fakeReminders = (o: Partial<Reminders> = {}): Reminders => ({
  state: 'off', time: '20:00', busy: null, message: '', error: '',
  start() {}, turnOn: async () => {}, turnOff: async () => {}, setTime: async () => {}, dispose() {}, ...o,
})

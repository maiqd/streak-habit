import { vi } from 'vitest'
import { addSubject, newDoc, toggleToday } from '../../lib/domain/actions'

export const YESTERDAY = new Date(2026, 11, 8, 10), MORNING = new Date(2026, 11, 9, 10), EVENING = new Date(2026, 11, 9, 19)
export const mkActions = () => ({ toggleToday: vi.fn(), openAmount: vi.fn(), increment: vi.fn(), fires: vi.fn(), edit: vi.fn(), legend: vi.fn(), undo: vi.fn(), openHabit: vi.fn(), spendFire: vi.fn(), add: vi.fn() })
// Three habits, each done yesterday (streak 1) and not yet today.
export function docWithStreaks(names = ['Read', 'Walk', 'Stretch']) {
  let doc = newDoc(YESTERDAY)
  for (const name of names) doc = addSubject(doc, { name, type: 'check' }, YESTERDAY)
  for (const s of doc.subjects) doc = toggleToday(doc, s.id, YESTERDAY).doc
  return doc
}

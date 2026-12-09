import { deriveHabit, goalOn } from './streak'
import type { Entry, LocalDate, Subject } from './types'

export function completionOf(subject: Subject, entries: Entry[], today: LocalDate): number {
  if (subject.type === 'check') return deriveHabit(subject, entries, today).todayDone ? 1 : 0
  const e = entries.find((x) => x.deletedAt == null && x.date === today && x.subjectId === subject.id)
  const value = e && !e.isFireFilled ? (e.value ?? 0) : 0
  const goal = goalOn(subject, today)
  if (goal != null && goal > 0) return Math.min(value / goal, 1)
  return value > 0 ? 1 : 0
}

export function sunProgress(completions: number[]): number {
  return completions.length ? completions.reduce((a, b) => a + b, 0) / completions.length : 0
}

const WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty']

export function numberWord(n: number): string {
  return WORDS[n - 1] ?? String(n)
}

export function headline(done: number, total: number): string {
  if (total === 0) return 'Add your first habit'
  if (done === 0) return "Let's begin."
  if (done === total) return 'The sun is up.'
  const w = numberWord(done)
  return `${w[0].toUpperCase()}${w.slice(1)} down.`
}

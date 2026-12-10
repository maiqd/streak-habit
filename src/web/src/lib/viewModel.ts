import { canSpendFire, deriveHabit, goalOn, type HabitState } from './domain/streak'
import { completionOf, headline, sunProgress } from './domain/progress'
import { toLocalDate } from './domain/dates'
import type { LocalDate, StreakDoc, Subject } from './domain/types'

export interface HabitVM { subject: Subject; state: HabitState; completion: number; value: number; amountLabel: string | null; canSpend(date: LocalDate): boolean }
export interface ViewModel { today: LocalDate; habits: HabitVM[]; progress: number; headline: string }

export function buildViewModel(doc: StreakDoc, now: Date): ViewModel {
  const today = toLocalDate(now)
  const habits = doc.subjects
    .filter((s) => s.deletedAt == null)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((subject): HabitVM => {
      // The streak functions expect one subject's entries.
      const entries = doc.entries.filter((x) => x.subjectId === subject.id)
      const state = deriveHabit(subject, entries, today)
      const e = entries.find((x) => x.deletedAt == null && x.date === today)
      const goal = goalOn(subject, today)
      const unit = subject.unit ? ` ${subject.unit}` : ''
      const raw = e && !e.isFireFilled ? (e.value ?? 0) : 0
      const value = raw.toFixed(1)
      return {
        subject, state,
        completion: completionOf(subject, entries, today), value: raw,
        amountLabel: subject.type === 'check' ? null : goal != null ? `${value} of ${goal}${unit}` : `${value}${unit}`,
        canSpend: (date) => canSpendFire(subject, entries, date, today),
      }
    })
  const done = habits.filter((h) => h.state.todayDone).length
  return { today, habits, progress: sunProgress(habits.map((h) => h.completion)), headline: headline(done, habits.length) }
}

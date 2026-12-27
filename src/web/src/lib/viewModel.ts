import { canSpendFire, deriveHabit, goalOn, type HabitState } from './domain/streak'
import { round2 } from './domain/actions'
import { completionOf, headline, sunProgress } from './domain/progress'
import { toLocalDate } from './domain/dates'
import type { LocalDate, StreakDoc, Subject } from './domain/types'

export interface HabitVM { subject: Subject; state: HabitState; completion: number; value: number; amountLabel: string | null; canSpend(date: LocalDate): boolean }
// From this local hour, a habit that is not done yet and has a running streak counts as "at risk".
export const EVENING_HOUR = 18
export interface ViewModel { today: LocalDate; habits: HabitVM[]; progress: number; headline: string; atRisk: string[]; evening: boolean; minutesLeft: number }

// One decimal, or two when one would round: 2.95 of 3 must not read as 3.0 of 3. Amounts are stored with two.
const amountText = (x: number) => (Number(x.toFixed(1)) === x ? x.toFixed(1) : String(round2(x)))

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
      const value = amountText(raw)
      return {
        subject, state,
        completion: completionOf(subject, entries, today), value: raw,
        amountLabel: subject.type === 'check' ? null : goal != null ? `${value} of ${goal}${unit}` : `${value}${unit}`,
        canSpend: (date) => canSpendFire(subject, entries, date, today),
      }
    })
  const done = habits.filter((h) => h.state.todayDone).length
  const atRisk = habits.filter((h) => !h.state.todayDone && h.state.streak > 0).map((h) => h.subject.id)
  return { today, habits, progress: sunProgress(habits.map((h) => h.completion)), headline: headline(done, habits.length), atRisk, evening: now.getHours() >= EVENING_HOUR,
    minutesLeft: Math.ceil((new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime()) / 60000) }
}

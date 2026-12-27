import type { DayStatus } from '../../lib/domain/streak'
import type { LocalDate } from '../../lib/domain/types'
import type { HabitVM } from '../../lib/viewModel'

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WORD: Record<DayStatus, string> = {
  done: 'done', fire: 'covered by a fire', 'today-open': 'today, not done yet', missed: 'missed', paused: 'paused',
  future: 'upcoming', 'before-start': 'before this habit started',
}

export function shortDate(date: LocalDate): string {
  const [, m, d] = date.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]}`
}

export function dayLabel(date: LocalDate, status: DayStatus, canSpend = false): string {
  const [y, m, d] = date.split('-').map(Number)
  const wd = DAYS[new Date(y, m - 1, d, 12).getDay()]
  return `${wd} ${d} ${MONTHS[m - 1]}, ${WORD[status]}${canSpend ? ', cover with a fire' : ''}`
}

// The one place that turns a habit + date into what a day circle shows (shared by the calendar and the grid).
export function dayCell(habit: HabitVM, d: LocalDate) {
  const status = habit.state.status(d)
  const spend = status === 'missed' && habit.canSpend(d)
  return { status, spend, intensity: habit.state.intensity(d), label: dayLabel(d, status, spend) }
}

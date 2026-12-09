import type { LocalDate } from './types'

const pad = (n: number) => String(n).padStart(2, '0')

// Local noon keeps DST shifts from changing the calendar day.
function parse(date: LocalDate): Date {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d, 12)
}

export function toLocalDate(d: Date): LocalDate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function addDays(date: LocalDate, n: number): LocalDate {
  const d = parse(date)
  d.setDate(d.getDate() + n)
  return toLocalDate(d)
}

export function daysBetween(from: LocalDate, to: LocalDate): number {
  return Math.round((parse(to).getTime() - parse(from).getTime()) / 86_400_000)
}

export function mondayOf(date: LocalDate): LocalDate {
  return addDays(date, -((parse(date).getDay() + 6) % 7))
}

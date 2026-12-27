import { addDays, toLocalDate } from './dates'
import type { Entry, LocalDate, Pause, Subject } from './types'

export type DayStatus = 'done' | 'fire' | 'missed' | 'today-open' | 'paused' | 'future' | 'before-start'
export interface HabitState {
  streak: number; best: number; fires: number; todayDone: boolean
  status(date: LocalDate): DayStatus
  intensity(date: LocalDate): number // 0..1; check habits: done ? 1 : 0
}

export function goalOn(subject: Subject, date: LocalDate): number | null {
  let best: { from: LocalDate; goal: number | null } | null = null
  for (const g of subject.goalHistory) if (g.from <= date && (!best || g.from > best.from)) best = g
  return best ? best.goal : null
}

export const pauseOn = (subject: Subject, date: LocalDate): Pause | null =>
  subject.pauses?.find((p) => p.from <= date && (p.to == null || date < p.to)) ?? null
export const isPaused = (subject: Subject, date: LocalDate): boolean => pauseOn(subject, date) != null

function build(subject: Subject, entries: Entry[], today: LocalDate, extraFire?: LocalDate) {
  const start = toLocalDate(new Date(subject.createdAt))
  const live = new Map<LocalDate, Entry>()
  for (const e of entries) if (e.deletedAt == null) live.set(e.date, e)

  const kind = (date: LocalDate): 'fire' | 'done' | null => {
    if (date === extraFire) return 'fire'
    const e = live.get(date)
    if (!e) return null
    if (e.isFireFilled) return 'fire'
    if (subject.type === 'check') return 'done'
    const goal = goalOn(subject, date)
    const v = e.value ?? 0
    return (goal != null ? v >= goal : v > 0) ? 'done' : null
  }

  const status = (date: LocalDate): DayStatus => {
    if (date < start) return 'before-start'
    if (date > today) return 'future'
    return kind(date) ?? (isPaused(subject, date) ? 'paused' : date === today ? 'today-open' : 'missed')
  }

  let streak = 0, best = 0, bank = 0, bankOk = true
  const first = [...live.keys(), ...(extraFire ? [extraFire] : [])].sort()[0]
  if (first) {
    for (let d = first; d <= today; d = addDays(d, 1)) {
      const k = kind(d)
      if (k === 'fire') {
        if (bank > 0) { bank--; streak++ } else { bankOk = false; streak = 0 }
      } else if (k === 'done') streak++
      else if (d < today && !isPaused(subject, d)) streak = 0
      if (k && streak > 0 && streak % 5 === 0) bank = Math.min(3, bank + 1)
      best = Math.max(best, streak)
    }
  }

  const intensity = (date: LocalDate): number => {
    if (subject.type === 'check') return status(date) === 'done' ? 1 : 0
    const v = live.get(date)?.value
    if (!v) return 0
    let max = 0
    for (let i = 0; i < 60; i++) max = Math.max(max, live.get(addDays(date, -i))?.value ?? 0)
    return max > 0 ? v / max : 0
  }

  return { streak, best, fires: bank, bankOk, status, intensity }
}

export function deriveHabit(subject: Subject, entries: Entry[], today: LocalDate): HabitState {
  const h = build(subject, entries, today)
  return { streak: h.streak, best: h.best, fires: h.fires, todayDone: h.status(today) === 'done', status: h.status, intensity: h.intensity }
}

export function canSpendFire(subject: Subject, entries: Entry[], date: LocalDate, today: LocalDate): boolean {
  // A live entry below goal also reads 'missed'; a fire there would be a second live entry for the day.
  if (entries.some((e) => e.date === date && e.deletedAt == null)) return false
  return build(subject, entries, today).status(date) === 'missed' && build(subject, entries, today, date).bankOk
}

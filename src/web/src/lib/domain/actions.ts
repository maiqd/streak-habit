import { toLocalDate } from './dates'
import { canSpendFire, goalOn, isPaused } from './streak'
import type { Entry, GoalChange, LocalDate, Pause, StreakDoc, Subject, SubjectType, UndoToken } from './types'

const DAY = 86400000
const id = () => crypto.randomUUID()
// String-exponent rounding: Math.round(x * 100) / 100 gives 2.55 for 2.555.
export const round2 = (x: number) => {
  const s = String(x)
  return s.includes('e') ? Math.round(x * 100) / 100 : Number(Math.round(Number(s + 'e2')) + 'e-2')
}
// Non-finite or non-positive goals mean no goal.
const normGoal = (g: number | null | undefined): number | null => {
  if (g == null || !Number.isFinite(g)) return null
  const r = round2(g)
  return r > 0 ? r : null
}
const liveEntry = (doc: StreakDoc, sid: string, date: LocalDate) =>
  doc.entries.find((e) => e.subjectId === sid && e.date === date && e.deletedAt == null) ?? null
const mapSubject = (doc: StreakDoc, sid: string, f: (s: Subject) => Subject): StreakDoc =>
  ({ ...doc, subjects: doc.subjects.map((s) => (s.id === sid ? f(s) : s)) })

export function newDoc(now: Date): StreakDoc {
  return { schemaVersion: 1, mode: 'guest', subjects: [], entries: [], onboardingSeen: false, fireExplainerSeen: false, firstUsedAt: now.toISOString(), lastExportedAt: null, nudgeDismissedAt: null }
}

export function addSubject(doc: StreakDoc, input: { name: string; type: SubjectType; unit?: string | null; goal?: number | null }, now: Date): StreakDoc {
  const iso = now.toISOString()
  const orders = doc.subjects.filter((s) => s.deletedAt == null).map((s) => s.sortOrder)
  const g = normGoal(input.goal)
  const goalHistory: GoalChange[] = g != null ? [{ from: toLocalDate(now), goal: g }] : []
  const subject: Subject = { id: id(), name: input.name, type: input.type, unit: input.unit ?? null, goalHistory, sortOrder: orders.length ? Math.max(...orders) + 1 : 0, createdAt: iso, updatedAt: iso, deletedAt: null }
  return { ...doc, subjects: [...doc.subjects, subject] }
}

export function editSubject(doc: StreakDoc, sid: string, patch: { name?: string; unit?: string | null; goal?: number | null }, now: Date): StreakDoc {
  const today = toLocalDate(now)
  return mapSubject(doc, sid, (s) => {
    let goalHistory = s.goalHistory
    if (patch.goal !== undefined) {
      const goal = normGoal(patch.goal)
      if (goal !== goalOn(s, today)) {
        const last = goalHistory[goalHistory.length - 1]
        goalHistory = last?.from === today ? [...goalHistory.slice(0, -1), { from: today, goal }] : [...goalHistory, { from: today, goal }]
      }
    }
    return { ...s, name: patch.name ?? s.name, unit: patch.unit !== undefined ? patch.unit : s.unit, goalHistory, updatedAt: now.toISOString() }
  })
}

export function deleteSubject(doc: StreakDoc, sid: string, now: Date): StreakDoc {
  const iso = now.toISOString()
  return {
    ...doc,
    subjects: doc.subjects.map((s) => (s.id === sid ? { ...s, deletedAt: iso, updatedAt: iso } : s)),
    entries: doc.entries.map((e) => (e.subjectId === sid && e.deletedAt == null ? { ...e, deletedAt: iso, updatedAt: iso } : e)),
  }
}

const setPauses = (doc: StreakDoc, sid: string, pauses: Pause[], now: Date): StreakDoc =>
  mapSubject(doc, sid, (s) => ({ ...s, pauses, updatedAt: now.toISOString() }))

export function pauseSubject(doc: StreakDoc, sid: string, now: Date): StreakDoc {
  const s = doc.subjects.find((x) => x.id === sid)
  const today = toLocalDate(now)
  if (!s || isPaused(s, today)) return doc
  // A pause that ended today, or that starts or ends later because the device changed time zones, goes on from its start.
  const past = (s.pauses ?? []).filter((p) => p.to != null && p.to < today)
  const recent = (s.pauses ?? []).filter((p) => p.to == null || p.to >= today)
  const from = [today, ...recent.map((p) => p.from)].sort()[0]
  return setPauses(doc, sid, [...past, { from, to: null }], now)
}

export function resumeSubject(doc: StreakDoc, sid: string, now: Date): StreakDoc {
  const s = doc.subjects.find((x) => x.id === sid)
  const today = toLocalDate(now)
  const ahead = (p: Pause) => p.to == null || p.to > today
  if (!s?.pauses?.some(ahead)) return doc
  // Today is not paused, so a pause that started today (or later, after a time zone change) leaves nothing.
  return setPauses(doc, sid, s.pauses.map((p) => (ahead(p) ? { ...p, to: today } : p)).filter((p) => p.to == null || p.to > p.from), now)
}

export function moveSubject(doc: StreakDoc, sid: string, direction: 'up' | 'down', now: Date): StreakDoc {
  const live = doc.subjects.filter((s) => s.deletedAt == null).sort((a, b) => a.sortOrder - b.sortOrder)
  const i = live.findIndex((s) => s.id === sid)
  if (i < 0) return doc
  const me = live[i], iso = now.toISOString(), today = toLocalDate(now)
  // Paused habits are shown in a group of their own, so the neighbour is the next one in the same group.
  const rest = direction === 'up' ? live.slice(0, i).reverse() : live.slice(i + 1)
  const other = rest.find((s) => isPaused(s, today) === isPaused(me, today))
  if (!other) return doc
  // Two devices can hand out the same position; swapping equal numbers would do nothing.
  if (new Set(live.map((s) => s.sortOrder)).size !== live.length) {
    const order = live.map((s) => s.id)
    order[i] = other.id
    order[live.indexOf(other)] = me.id
    return {
      ...doc,
      subjects: doc.subjects.map((s) => {
        const pos = s.deletedAt == null ? order.indexOf(s.id) : -1
        return pos < 0 || pos === s.sortOrder ? s : { ...s, sortOrder: pos, updatedAt: iso }
      }),
    }
  }
  return {
    ...doc,
    subjects: doc.subjects.map((s) =>
      s.id === me.id ? { ...s, sortOrder: other.sortOrder, updatedAt: iso } : s.id === other.id ? { ...s, sortOrder: me.sortOrder, updatedAt: iso } : s),
  }
}

// value === null clears (tombstone); otherwise creates or updates the live entry.
function writeToday(doc: StreakDoc, sid: string, value: number | null, now: Date): { doc: StreakDoc; undo: UndoToken } {
  const date = toLocalDate(now), iso = now.toISOString()
  const previous = liveEntry(doc, sid, date)
  let entries: Entry[]
  if (value === null) {
    entries = doc.entries.map((e) => (e === previous ? { ...e, deletedAt: iso, updatedAt: iso } : e))
  } else if (previous) {
    entries = doc.entries.map((e) => (e === previous ? { ...e, value, isFireFilled: false, updatedAt: iso } : e))
  } else {
    entries = [...doc.entries, { id: id(), subjectId: sid, date, value, isFireFilled: false, createdAt: iso, updatedAt: iso, deletedAt: null }]
  }
  return { doc: { ...doc, entries }, undo: { subjectId: sid, date, previous } }
}

export function toggleToday(doc: StreakDoc, sid: string, now: Date): { doc: StreakDoc; undo: UndoToken } {
  const s = doc.subjects.find((x) => x.id === sid)!
  const today = toLocalDate(now)
  const cur = liveEntry(doc, sid, today)
  const v = cur?.value ?? 0
  const goal = goalOn(s, today)
  if (s.type === 'check') return writeToday(doc, sid, cur ? null : 1, now)
  if (goal != null) return writeToday(doc, sid, v >= goal ? null : goal, now)
  return writeToday(doc, sid, v > 0 ? null : 1, now)
}

export function setAmount(doc: StreakDoc, sid: string, value: number, now: Date): { doc: StreakDoc; undo: UndoToken } {
  if (!Number.isFinite(value) || value < 0 || value > 1000000) throw new RangeError(`invalid amount: ${value}`)
  const v = round2(value)
  return writeToday(doc, sid, v === 0 ? null : v, now)
}

export function parseAmount(text: string): number | null {
  const t = text.trim()
  if (t === '') return null
  const n = Number(t)
  return Number.isFinite(n) && n >= 0 && n <= 1000000 ? round2(n) : null
}

export function spendFire(doc: StreakDoc, sid: string, date: LocalDate, now: Date): StreakDoc | null {
  const s = doc.subjects.find((x) => x.id === sid)
  if (!s || !canSpendFire(s, doc.entries.filter((e) => e.subjectId === sid), date, toLocalDate(now))) return null
  const iso = now.toISOString()
  return { ...doc, entries: [...doc.entries, { id: id(), subjectId: sid, date, value: null, isFireFilled: true, createdAt: iso, updatedAt: iso, deletedAt: null }] }
}

export function applyUndo(doc: StreakDoc, token: UndoToken, now: Date): StreakDoc {
  const iso = now.toISOString(), { previous } = token
  if (previous) {
    const has = doc.entries.some((e) => e.id === previous.id)
    return {
      ...doc,
      entries: has
        ? doc.entries.map((e) => (e.id === previous.id ? { ...e, value: previous.value, isFireFilled: previous.isFireFilled, deletedAt: null, updatedAt: iso } : e))
        : [...doc.entries, { ...previous, deletedAt: null, updatedAt: iso }],
    }
  }
  const cur = liveEntry(doc, token.subjectId, token.date)
  return { ...doc, entries: doc.entries.map((e) => (e === cur ? { ...e, deletedAt: iso, updatedAt: iso } : e)) }
}

export function purgeTombstones(doc: StreakDoc, now: Date): StreakDoc {
  const cutoff = now.getTime() - 90 * DAY
  const keep = (r: { deletedAt: string | null }) => r.deletedAt == null || new Date(r.deletedAt).getTime() >= cutoff
  return { ...doc, subjects: doc.subjects.filter(keep), entries: doc.entries.filter(keep) }
}

export const recordExport = (doc: StreakDoc, now: Date): StreakDoc => ({ ...doc, lastExportedAt: now.toISOString() })
export const dismissNudge = (doc: StreakDoc, now: Date): StreakDoc => ({ ...doc, nudgeDismissedAt: now.toISOString() })
export const markSeen = (doc: StreakDoc, flag: 'onboarding' | 'fireExplainer', _now: Date): StreakDoc =>
  flag === 'onboarding' ? { ...doc, onboardingSeen: true } : { ...doc, fireExplainerSeen: true }

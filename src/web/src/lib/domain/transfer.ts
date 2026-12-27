import { addDays, daysBetween, toLocalDate } from './dates'
import type { Entry, StreakDoc, Subject } from './types'

export function exportFilename(now: Date): string {
  return `streak-${toLocalDate(now)}.json`
}

export function exportDoc(doc: StreakDoc): string {
  // Which account and what is unsent belong to this device, not to the file.
  const { sync: _, ...data } = doc
  return JSON.stringify(data, null, 2)
}

type Row = Record<string, unknown>
const isStr = (v: unknown) => typeof v === 'string'
const isTs = (v: unknown) => typeof v === 'string' && !Number.isNaN(Date.parse(v))
const isTsOrNull = (v: unknown) => v === null || isTs(v)
// Streak replay walks every day from the earliest entry, so an ancient date would freeze the app.
const MIN_DAY = '2000-01-01'
const isDay = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && v >= MIN_DAY && addDays(v, 0) === v
const isCreated = (v: unknown) => isTs(v) && toLocalDate(new Date(v as string)) >= MIN_DAY
const isObj = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v)

const isPause = (p: unknown) => isObj(p) && isDay(p.from) && (p.to === null || isDay(p.to))

function validSubject(s: unknown): s is Subject {
  return isObj(s) && isStr(s.id) && isStr(s.name) && (s.type === 'check' || s.type === 'quantity') &&
    Array.isArray(s.goalHistory) && s.goalHistory.every((g) => isObj(g) && isDay(g.from) && (g.goal === null || typeof g.goal === 'number')) && typeof s.sortOrder === 'number' &&
    (s.pauses === undefined || (Array.isArray(s.pauses) && s.pauses.every(isPause))) && isCreated(s.createdAt) && isTs(s.updatedAt) && isTsOrNull(s.deletedAt)
}

function validEntry(e: unknown): e is Entry {
  return isObj(e) && isStr(e.id) && isStr(e.subjectId) && isDay(e.date) &&
    (e.value === null || typeof e.value === 'number') && typeof e.isFireFilled === 'boolean' &&
    isTs(e.createdAt) && isTs(e.updatedAt) && isTsOrNull(e.deletedAt)
}

const hasDupIds = (rows: { id: string }[]) => new Set(rows.map((r) => r.id)).size !== rows.length

export function parseImport(text: string): { ok: true; doc: StreakDoc } | { ok: false; error: string } {
  let raw: unknown
  try { raw = JSON.parse(text) } catch { return { ok: false, error: 'File is not valid JSON.' } }
  if (!isObj(raw)) return { ok: false, error: 'File is not a Streak export.' }
  if (raw.schemaVersion !== 1) return { ok: false, error: `Unsupported schemaVersion ${String(raw.schemaVersion)}; expected 1.` }
  if (!Array.isArray(raw.subjects) || !Array.isArray(raw.entries)) return { ok: false, error: 'Missing subjects or entries list.' }
  if (!raw.subjects.every(validSubject)) return { ok: false, error: 'A subject has missing or invalid fields.' }
  if (!raw.entries.every(validEntry)) return { ok: false, error: 'An entry has missing or invalid fields.' }
  if (!(raw.entries as Entry[]).every((e) => e.value === null || (e.value >= 0 && e.value <= 1000000)))
    return { ok: false, error: 'An entry value is out of range; values must be from 0 to 1000000.' }
  if (![...(raw.subjects as Subject[]), ...(raw.entries as Entry[])].every((r) => r.id.length >= 1 && r.id.length <= 64))
    return { ok: false, error: 'A row id is empty or too long.' }
  if (hasDupIds(raw.subjects as Subject[])) return { ok: false, error: 'Duplicate subject ids in file.' }
  if (hasDupIds(raw.entries as Entry[])) return { ok: false, error: 'Duplicate entry ids in file.' }
  if (typeof raw.onboardingSeen !== 'boolean' || typeof raw.fireExplainerSeen !== 'boolean' || !isTs(raw.firstUsedAt) ||
    !isTsOrNull(raw.lastExportedAt) || !isTsOrNull(raw.nudgeDismissedAt)) return { ok: false, error: 'Document settings are missing or invalid.' }
  // Non-finite or non-positive goals mean no goal, as on add and edit.
  const subjects = (raw.subjects as Subject[]).map((s) => ({
    ...s, goalHistory: s.goalHistory.map((g) => ({ ...g, goal: g.goal != null && Number.isFinite(g.goal) && g.goal > 0 ? g.goal : null })),
  }))
  const { sync: _, ...data } = raw as unknown as StreakDoc
  return { ok: true, doc: { ...data, subjects } }
}

const DAY = 86_400_000
const t = (s: string) => new Date(s).getTime()
const later = (a: string | null, b: string | null) => (a == null ? b : b == null ? a : t(a) >= t(b) ? a : b)

type R = { id: string; updatedAt: string; deletedAt: string | null }
// Row from `inc` replaces local only if strictly newer, so equal timestamps keep the local object.
function mergeRows<T extends R>(local: T[], inc: T[], cutoff: number): T[] {
  const map = new Map(local.map((r) => [r.id, r]))
  for (const r of inc) {
    if (r.deletedAt != null && t(r.deletedAt) < cutoff) continue
    const cur = map.get(r.id)
    if (!cur || t(r.updatedAt) > t(cur.updatedAt)) map.set(r.id, r)
  }
  return [...map.values()]
}

export function mergeDocs(local: StreakDoc, incoming: StreakDoc, now: Date): StreakDoc {
  const cutoff = now.getTime() - 90 * DAY
  const subjects = mergeRows(local.subjects, incoming.subjects, cutoff)
  const liveIds = new Set(subjects.filter((s) => s.deletedAt == null).map((s) => s.id))
  const iso = now.toISOString()
  const merged = mergeRows(local.entries, incoming.entries, cutoff)
  // Winner per (subject, date): newest updatedAt, then larger id, so both merge directions agree.
  const win = new Map<string, Entry>()
  for (const e of merged) {
    if (e.deletedAt != null) continue
    const k = `${e.subjectId}|${e.date}`
    const cur = win.get(k)
    if (!cur || t(e.updatedAt) > t(cur.updatedAt) || (t(e.updatedAt) === t(cur.updatedAt) && e.id > cur.id)) win.set(k, e)
  }
  const entries = merged
    .filter((e) => liveIds.has(e.subjectId))
    .map((e) => (e.deletedAt == null && win.get(`${e.subjectId}|${e.date}`) !== e ? { ...e, deletedAt: iso, updatedAt: iso } : e))
  return {
    ...local,
    subjects,
    entries,
    onboardingSeen: local.onboardingSeen || incoming.onboardingSeen,
    fireExplainerSeen: local.fireExplainerSeen || incoming.fireExplainerSeen,
    firstUsedAt: t(incoming.firstUsedAt) < t(local.firstUsedAt) ? incoming.firstUsedAt : local.firstUsedAt,
    lastExportedAt: later(local.lastExportedAt, incoming.lastExportedAt),
    nudgeDismissedAt: later(local.nudgeDismissedAt, incoming.nudgeDismissedAt),
  }
}

export interface MergePreview { subjectsAdded: number; subjectsReplaced: number; entriesAdded: number; entriesReplaced: number }

export function previewMerge(local: StreakDoc, incoming: StreakDoc, now: Date): MergePreview {
  const m = mergeDocs(local, incoming, now)
  const diff = <T extends { id: string }>(before: T[], after: T[]) => {
    const old = new Map(before.map((r) => [r.id, r]))
    let added = 0, replaced = 0
    for (const r of after) { const o = old.get(r.id); if (!o) added++; else if (o !== r) replaced++ }
    return [added, replaced]
  }
  const [subjectsAdded, subjectsReplaced] = diff(local.subjects, m.subjects)
  const [entriesAdded, entriesReplaced] = diff(local.entries, m.entries)
  return { subjectsAdded, subjectsReplaced, entriesAdded, entriesReplaced }
}

export function shouldShowNudge(doc: StreakDoc, now: Date): boolean {
  if (doc.sync) return false // the account keeps a copy
  const today = toLocalDate(now)
  const within30 = (s: string | null) => s != null && daysBetween(toLocalDate(new Date(s)), today) < 30
  if (within30(doc.lastExportedAt) || within30(doc.nudgeDismissedAt)) return false
  const aged = daysBetween(toLocalDate(new Date(doc.firstUsedAt)), today) >= 7
  return aged || doc.entries.filter((e) => e.deletedAt == null).length >= 10
}

import { daysBetween, toLocalDate } from './dates'
import type { Entry, StreakDoc, Subject } from './types'

export function exportFilename(now: Date): string {
  return `streak-${toLocalDate(now)}.json`
}

export function exportDoc(doc: StreakDoc): string {
  return JSON.stringify(doc, null, 2)
}

type Row = Record<string, unknown>
const isStr = (v: unknown) => typeof v === 'string'
const isStrOrNull = (v: unknown) => v === null || typeof v === 'string'
const isObj = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v)

function validSubject(s: unknown): s is Subject {
  return isObj(s) && isStr(s.id) && isStr(s.name) && (s.type === 'check' || s.type === 'quantity') &&
    Array.isArray(s.goalHistory) && typeof s.sortOrder === 'number' && isStr(s.createdAt) && isStr(s.updatedAt) && isStrOrNull(s.deletedAt)
}

function validEntry(e: unknown): e is Entry {
  return isObj(e) && isStr(e.id) && isStr(e.subjectId) && typeof e.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date) &&
    (e.value === null || typeof e.value === 'number') && typeof e.isFireFilled === 'boolean' &&
    isStr(e.createdAt) && isStr(e.updatedAt) && isStrOrNull(e.deletedAt)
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
  if (hasDupIds(raw.subjects as Subject[])) return { ok: false, error: 'Duplicate subject ids in file.' }
  if (hasDupIds(raw.entries as Entry[])) return { ok: false, error: 'Duplicate entry ids in file.' }
  if (typeof raw.onboardingSeen !== 'boolean' || typeof raw.fireExplainerSeen !== 'boolean' || !isStr(raw.firstUsedAt) ||
    !isStrOrNull(raw.lastExportedAt) || !isStrOrNull(raw.nudgeDismissedAt)) return { ok: false, error: 'Document settings are missing or invalid.' }
  return { ok: true, doc: raw as unknown as StreakDoc }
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
  const merged = mergeRows(local.entries, incoming.entries, cutoff)
  const newest = new Map<string, Entry>()
  for (const e of merged) {
    if (e.deletedAt != null) continue
    const k = `${e.subjectId}|${e.date}`
    const cur = newest.get(k)
    if (!cur || t(e.updatedAt) > t(cur.updatedAt)) newest.set(k, e)
  }
  const entries = merged.filter((e) => liveIds.has(e.subjectId) && (e.deletedAt != null || newest.get(`${e.subjectId}|${e.date}`) === e))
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
  const today = toLocalDate(now)
  const within30 = (s: string | null) => s != null && daysBetween(toLocalDate(new Date(s)), today) < 30
  if (within30(doc.lastExportedAt) || within30(doc.nudgeDismissedAt)) return false
  const aged = daysBetween(toLocalDate(new Date(doc.firstUsedAt)), today) >= 7
  return aged || doc.entries.filter((e) => e.deletedAt == null).length >= 10
}

import { newDoc, round2 } from './actions'
import type { Entry, GoalChange, Pause, StreakDoc, Subject } from './types'

export interface Rows { subjects: Subject[]; entries: Entry[] }
export interface ServerState extends Rows { accountId: string; syncVersion: number }
export interface PushResult extends Rows { syncVersion: number }
export interface PushBody extends Rows { schemaVersion: 1; accountId: string; baseVersion: number; timeZoneId: string | null }

type Row = { id: string; updatedAt: string; deletedAt: string | null }
const t = (iso: string) => new Date(iso).getTime()
const byId = <T extends Row>(rows: T[]) => new Map(rows.map((r) => [r.id, r]))
const live = (r: Row) => r.deletedAt == null

// The server sends "+00:00" timestamps; local rows use "Z".
const isoZ = (iso: string) => new Date(iso).toISOString()
const fromWire = <T extends Row & { createdAt: string }>(r: T): T =>
  ({ ...r, createdAt: isoZ(r.createdAt), updatedAt: isoZ(r.updatedAt), deletedAt: r.deletedAt == null ? null : isoZ(r.deletedAt) })

// Actions never mutate rows, so a changed row is a new object.
function track<T extends Row>(before: T[], after: T[], dirty: string[]): { rows: T[]; dirty: string[] } {
  if (before === after) return { rows: after, dirty }
  const old = byId(before)
  const ids = new Set(dirty)
  let bumped = false
  const rows = after.map((r) => {
    const was = old.get(r.id)
    if (was === r) return r
    ids.add(r.id)
    if (!was || t(r.updatedAt) > t(was.updatedAt)) return r
    // A slow clock (or a second edit in the same millisecond) must still move the row forward, or the edit loses the merge.
    bumped = true
    return { ...r, updatedAt: new Date(t(was.updatedAt) + 1).toISOString() }
  })
  return { rows: bumped ? rows : after, dirty: ids.size === dirty.length ? dirty : [...ids] }
}

export function trackChanges(before: StreakDoc, after: StreakDoc): StreakDoc {
  if (!after.sync) return after
  const s = track(before.subjects, after.subjects, after.sync.dirtySubjects)
  const e = track(before.entries, after.entries, after.sync.dirtyEntries)
  return { ...after, subjects: s.rows, entries: e.rows, sync: { ...after.sync, dirtySubjects: s.dirty, dirtyEntries: e.dirty } }
}

export function pendingRows(doc: StreakDoc): Rows {
  const s = new Set(doc.sync?.dirtySubjects), e = new Set(doc.sync?.dirtyEntries)
  return { subjects: doc.subjects.filter((r) => s.has(r.id)), entries: doc.entries.filter((r) => e.has(r.id)) }
}

function wireGoals(history: GoalChange[]): GoalChange[] {
  // goalOn uses the first item for a date, so later duplicates have no effect.
  const byDate = new Map<string, GoalChange>()
  for (const g of history) if (!byDate.has(g.from)) byDate.set(g.from, g)
  return [...byDate.values()]
    .sort((a, b) => (a.from < b.from ? -1 : 1))
    .map(({ from, goal }) => {
      const rounded = goal == null || !Number.isFinite(goal) ? 0 : round2(goal)
      return { from, goal: rounded > 0 ? rounded : null }
    })
}

function wirePauses(pauses: Pause[]): Pause[] {
  const byStart = new Map<string, Pause>()
  for (const p of pauses) if ((p.to == null || p.to > p.from) && !byStart.has(p.from)) byStart.set(p.from, { from: p.from, to: p.to })
  return [...byStart.values()].sort((a, b) => (a.from < b.from ? -1 : 1))
}

// Never cut an emoji in half: the server rejects broken characters.
const clip = (text: string, max: number) => text.slice(0, max).replace(/[\uD800-\uDBFF]$/, '')
const MAX_SORT = 1_000_000_000
// A row the server rejects would block syncing for good, so rows from old imports are made to fit here.
export function toPushBody(doc: StreakDoc, sent: Rows, timeZoneId: string | null): PushBody {
  const { accountId, baseVersion } = doc.sync!
  return {
    schemaVersion: 1, accountId, baseVersion, timeZoneId,
    subjects: sent.subjects.map((s) => ({
      id: s.id, name: clip(s.name, 60), type: s.type, unit: s.unit == null ? null : clip(s.unit, 12), goalHistory: wireGoals(s.goalHistory),
      sortOrder: Math.max(-MAX_SORT, Math.min(MAX_SORT, Math.round(s.sortOrder))), createdAt: s.createdAt, updatedAt: s.updatedAt, deletedAt: s.deletedAt,
      // A row without the field was saved before this app knew pauses. Leaving it out makes the server keep its own.
      ...(s.pauses ? { pauses: wirePauses(s.pauses) } : {}),
    })),
    entries: sent.entries.map((e) => ({
      id: e.id, subjectId: e.subjectId, date: e.date, value: e.value == null ? null : round2(e.value), isFireFilled: e.isFireFilled,
      createdAt: e.createdAt, updatedAt: e.updatedAt, deletedAt: e.deletedAt,
    })),
  }
}

// Clean rows are copies of the server's, so the server's version (or absence) wins. Dirty rows compare timestamps.
function mergeRows<T extends Row>(local: T[], server: T[], dirty: Set<string>, serverWins: (s: T, l: T) => boolean): T[] {
  const mine = byId(local)
  const out: T[] = []
  for (const s of server) {
    const l = mine.get(s.id)
    if (l && dirty.has(s.id) && !serverWins(s, l)) out.push(l)
    else { dirty.delete(s.id); out.push(s) }
  }
  const known = new Set(server.map((r) => r.id))
  for (const l of local) if (!known.has(l.id) && dirty.has(l.id)) out.push(l)
  return out
}

// Entries of missing or deleted habits go; one live entry per day stays (newest, then larger id, as on the server).
function settle(doc: StreakDoc, subjects: Subject[], entries: Entry[], dirtyS: Set<string>, dirtyE: Set<string>, now: Date): StreakDoc {
  const alive = new Set(subjects.filter(live).map((s) => s.id))
  const kept = entries.filter((e) => alive.has(e.subjectId))
  const winners = new Map<string, Entry>()
  for (const e of kept) {
    if (!live(e)) continue
    const key = `${e.subjectId}|${e.date}`, cur = winners.get(key)
    if (!cur || t(e.updatedAt) > t(cur.updatedAt) || (t(e.updatedAt) === t(cur.updatedAt) && e.id > cur.id)) winners.set(key, e)
  }
  const settled = kept.map((e) => {
    if (!live(e) || winners.get(`${e.subjectId}|${e.date}`) === e) return e
    dirtyE.add(e.id)
    const iso = new Date(Math.max(now.getTime(), t(e.updatedAt) + 1)).toISOString()
    return { ...e, deletedAt: iso, updatedAt: iso }
  })
  const has = (rows: Row[]) => { const ids = new Set(rows.map((r) => r.id)); return (id: string) => ids.has(id) }
  return {
    ...doc, subjects, entries: settled, onboardingSeen: doc.onboardingSeen || alive.size > 0,
    sync: { ...doc.sync!, dirtySubjects: [...dirtyS].filter(has(subjects)), dirtyEntries: [...dirtyE].filter(has(settled)) },
  }
}

export function reconcile(doc: StreakDoc, state: ServerState, now: Date): StreakDoc {
  const sync = doc.sync!
  // A version behind ours means the server was restored from a backup: offer everything again rather than drop it.
  const restored = state.syncVersion < sync.baseVersion
  const dirtyS = new Set(restored ? doc.subjects.map((s) => s.id) : sync.dirtySubjects)
  const dirtyE = new Set(restored ? doc.entries.map((e) => e.id) : sync.dirtyEntries)
  const newer = (s: Row, l: Row) => t(s.updatedAt) >= t(l.updatedAt)
  const serverSubjects = state.subjects.map(fromWire)
  // Deleting a habit is final: move our delete past any later edit so the server takes it.
  const edited = byId(serverSubjects)
  const localSubjects = doc.subjects.map((l) => {
    const s = edited.get(l.id)
    return s && live(s) && !live(l) && dirtyS.has(l.id) && newer(s, l) ? { ...l, updatedAt: new Date(t(s.updatedAt) + 1).toISOString() } : l
  })
  const subjects = mergeRows(localSubjects, serverSubjects, dirtyS, (s, l) => !live(s) || newer(s, l))
  const entries = mergeRows(doc.entries, state.entries.map(fromWire), dirtyE, newer)
  return settle({ ...doc, sync: { ...sync, baseVersion: state.syncVersion } }, subjects, entries, dirtyS, dirtyE, now)
}

export function acknowledge(doc: StreakDoc, sent: Rows, result: PushResult): StreakDoc {
  const sync = doc.sync!
  const apply = <T extends Row & { createdAt: string }>(rows: T[], sentRows: T[], returned: T[], dirtyIds: string[]) => {
    const dirty = new Set(dirtyIds)
    const current = byId(rows)
    // Changed again while the request was running: still dirty.
    for (const r of sentRows) if (current.get(r.id)?.updatedAt === r.updatedAt) dirty.delete(r.id)
    for (const r of returned) if (!dirty.has(r.id)) current.set(r.id, fromWire(r))
    return { rows: [...current.values()], dirty }
  }
  const s = apply(doc.subjects, sent.subjects, result.subjects, sync.dirtySubjects)
  const e = apply(doc.entries, sent.entries, result.entries, sync.dirtyEntries)
  const alive = new Set(s.rows.filter(live).map((r) => r.id))
  const entries = e.rows.filter((r) => alive.has(r.subjectId))
  const ids = new Set(entries.map((r) => r.id))
  return { ...doc, subjects: s.rows, entries, sync: { ...sync, baseVersion: result.syncVersion, dirtySubjects: [...s.dirty], dirtyEntries: [...e.dirty].filter((id) => ids.has(id)) } }
}

const freshWithFlags = (from: StreakDoc, now: Date): StreakDoc => ({ ...newDoc(now), onboardingSeen: from.onboardingSeen, fireExplainerSeen: from.fireExplainerSeen })

export const emptyGuest = freshWithFlags

export function emptyBound(flagsFrom: StreakDoc, accountId: string, email: string, now: Date): StreakDoc {
  return { ...freshWithFlags(flagsFrom, now), sync: { accountId, email, baseVersion: 0, dirtySubjects: [], dirtyEntries: [] } }
}

export function toGuest(doc: StreakDoc): StreakDoc {
  const { sync: _, ...rest } = doc
  return rest
}

export function guestChoice(account: StreakDoc, guest: StreakDoc): 'none' | 'merge' | 'ask' {
  const mine = guest.subjects.filter(live)
  if (mine.length === 0) return 'none'
  const known = new Set(account.subjects.map((s) => s.id))
  return !account.subjects.some(live) || mine.every((s) => known.has(s.id)) ? 'merge' : 'ask'
}

export function mergeGuest(account: StreakDoc, guest: StreakDoc, now: Date): StreakDoc {
  const sync = account.sync!
  const add = <T extends Row>(rows: T[], extra: T[], dirty: Set<string>, keep: (cur: T) => boolean) => {
    const out = byId(rows)
    for (const r of extra) {
      const cur = out.get(r.id)
      if (!live(r) || (cur && (keep(cur) || t(cur.updatedAt) >= t(r.updatedAt)))) continue
      out.set(r.id, r)
      dirty.add(r.id)
    }
    return [...out.values()]
  }
  const dirtyS = new Set(sync.dirtySubjects), dirtyE = new Set(sync.dirtyEntries)
  const subjects = add(account.subjects, guest.subjects, dirtyS, (cur) => !live(cur))
  const entries = add(account.entries, guest.entries, dirtyE, () => false)
  return settle({ ...account, fireExplainerSeen: account.fireExplainerSeen || guest.fireExplainerSeen }, subjects, entries, dirtyS, dirtyE, now)
}

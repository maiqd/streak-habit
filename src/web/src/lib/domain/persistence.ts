import { newDoc, purgeTombstones } from './actions'
import type { StreakDoc } from './types'

export const STORAGE_KEY = 'streak.doc'
export const BACKUP_KEY = 'streak.doc.corrupt'
export type LoadError = 'corrupt' | 'unavailable' | 'newer-version'

// Minimal shape check; full import validation lives elsewhere.
const isRow = (r: unknown) => typeof r === 'object' && r !== null && !Array.isArray(r)
const isDocShape = (v: unknown): v is StreakDoc => {
  const d = v as Record<string, unknown> | null
  return (
    isRow(d) &&
    Number.isInteger(d!.schemaVersion) &&
    Array.isArray(d!.subjects) && d!.subjects.every(isRow) &&
    Array.isArray(d!.entries) && d!.entries.every(isRow)
  )
}

// Never overwrites STORAGE_KEY or an existing backup; returns false when the backup was not written.
function backup(storage: Storage, raw: string, now: Date): boolean {
  try {
    const key = storage.getItem(BACKUP_KEY) == null ? BACKUP_KEY : 'streak.doc.corrupt.' + now.toISOString()
    storage.setItem(key, raw)
    return true
  } catch {
    return false
  }
}

export function loadDoc(storage: Storage, now: Date): { doc: StreakDoc; error?: LoadError; backupFailed?: true } {
  let raw: string | null
  try {
    raw = storage.getItem(STORAGE_KEY)
  } catch {
    return { doc: newDoc(now), error: 'unavailable' }
  }
  if (raw == null) return { doc: newDoc(now) }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    parsed = undefined
  }
  if (!isDocShape(parsed) || (parsed.schemaVersion as number) < 1) {
    if (!backup(storage, raw, now)) return { doc: newDoc(now), error: 'corrupt', backupFailed: true }
    return { doc: newDoc(now), error: 'corrupt' }
  }
  if ((parsed.schemaVersion as number) > 1) return { doc: newDoc(now), error: 'newer-version' }
  return { doc: purgeTombstones(parsed, now) }
}

export function saveDoc(storage: Storage, doc: StreakDoc): boolean {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(doc))
    return true
  } catch {
    return false
  }
}

// An account's doc with changes it could not upload, kept until that account signs in here again.
const parkedKey = (accountId: string) => 'streak.doc.parked.' + accountId

export function parkDoc(storage: Storage, doc: StreakDoc): boolean {
  if (!doc.sync) return false
  try {
    storage.setItem(parkedKey(doc.sync.accountId), JSON.stringify(doc))
    return true
  } catch {
    return false
  }
}

export function loadParked(storage: Storage, accountId: string): StreakDoc | null {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(parkedKey(accountId)) ?? 'null')
    return isDocShape(parsed) && parsed.schemaVersion === 1 && parsed.sync?.accountId === accountId ? parsed : null
  } catch {
    return null
  }
}

export function dropParked(storage: Storage, accountId: string): void {
  try { storage.removeItem(parkedKey(accountId)) } catch { /* storage unavailable */ }
}

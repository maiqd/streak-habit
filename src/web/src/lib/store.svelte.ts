import { applyUndo, newDoc } from './domain/actions'
import { loadDoc, saveDoc, STORAGE_KEY, type LoadError } from './domain/persistence'
import { trackChanges } from './domain/sync'
import type { StreakDoc, UndoToken } from './domain/types'
import { toLocalDate } from './domain/dates'
import { paintAppearance } from './theme/appearance'
import { buildViewModel, EVENING_HOUR } from './viewModel'

type Update = (doc: StreakDoc, now: Date) => StreakDoc | { doc: StreakDoc; undo: UndoToken } | null

export function createStore(storage: Storage, clock: () => Date) {
  const loaded = loadDoc(storage, clock())
  let doc = $state(loaded.doc)
  let now = $state(clock())
  let loadError = $state<LoadError | undefined>(loaded.error)
  const vm = $derived(buildViewModel(doc, now))
  let lastUndo: UndoToken | undefined
  const listeners = new Set<() => void>()
  let timer: ReturnType<typeof setTimeout> | undefined

  function scheduleMidnight() {
    clearTimeout(timer)
    const n = clock()
    // Next boundary: the evening hour (the at-risk state starts) or midnight (a new day), whichever comes first.
    const evening = new Date(n.getFullYear(), n.getMonth(), n.getDate(), EVENING_HOUR)
    const next = evening > n ? evening : new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1)
    timer = setTimeout(tick, next.getTime() - n.getTime() + 50)
  }
  function tick() {
    now = clock()
    paint()
    scheduleMidnight()
  }
  const onVisible = () => { if (document.visibilityState === 'visible') tick() }

  // Runtime half of the first-paint script in index.html.
  const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : undefined
  const paint = () => {
    try { paintAppearance(document.documentElement, storage, mq?.matches ? 'dark' : 'light', toLocalDate(clock())) } catch { /* storage unavailable */ }
  }
  paint()
  mq?.addEventListener('change', paint)
  document.addEventListener('visibilitychange', onVisible)
  // A desktop window can stay visible for days, so coming to the front fires only this.
  window.addEventListener('focus', onVisible)
  // Another tab saved. Every change here is already saved, so taking its doc loses nothing and stops us overwriting it later.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== STORAGE_KEY || e.newValue == null || loadError) return
    const other = loadDoc(storage, clock())
    if (!other.error) doc = other.doc
  }
  window.addEventListener('storage', onStorage)
  scheduleMidnight()

  return {
    get doc() { return doc },
    get now() { return now },
    get loadError() { return loadError },
    // STORAGE_KEY then holds the only copy of the corrupt data.
    backupFailed: loaded.backupFailed === true,
    get vm() { return vm },
    get firstLaunch() { return !doc.subjects.some((s) => s.deletedAt == null) && !doc.onboardingSeen },
    dispatch(update: Update): UndoToken | undefined {
      const n = clock()
      const r = update(doc, n)
      if (r === null) return undefined
      const before = doc
      const next = trackChanges(before, 'undo' in r ? r.doc : r)
      doc = next
      now = n
      // Any load error means STORAGE_KEY holds data we must not overwrite.
      if (!loadError && !saveDoc(storage, next)) loadError = 'unavailable'
      // Non-entry updates (flags, subjects) keep the last token; an untokened entry change invalidates it.
      if ('undo' in r) lastUndo = r.undo
      else if (next.entries !== before.entries) lastUndo = undefined
      for (const cb of listeners) cb()
      return lastUndo
    },
    // For sync: saves without marking rows as changed here. A failed save changes nothing.
    replace(update: (doc: StreakDoc, now: Date) => StreakDoc, opts?: { forgetUndo?: boolean }): boolean {
      if (loadError) return false
      const next = update(doc, clock())
      if (!saveDoc(storage, next)) return false
      doc = next
      if (opts?.forgetUndo) lastUndo = undefined
      return true
    },
    // Called after each dispatch, not after replace.
    onLocalChange(cb: () => void): () => void {
      listeners.add(cb)
      return () => void listeners.delete(cb)
    },
    // Reverts the last undoable dispatch once, then forgets it.
    undo() {
      const token = lastUndo
      if (!token) return
      lastUndo = undefined
      this.dispatch((d, n) => applyUndo(d, token, n))
    },
    // Only for corrupt data: the raw text stays under the backup key.
    startFresh() {
      if (loadError !== 'corrupt' || loaded.backupFailed) return
      const fresh = newDoc(clock())
      if (!saveDoc(storage, fresh)) return // keep the banner: nothing was persisted
      doc = fresh
      loadError = undefined
    },
    tick,
    dispose() {
      clearTimeout(timer)
      mq?.removeEventListener('change', paint)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
      window.removeEventListener('storage', onStorage)
    },
  }
}

import { authRequest, readError, SYNC_PATH } from './api'
import type { auth as authModule } from './auth.svelte'
import { dropParked, loadParked, parkDoc } from './domain/persistence'
import {
  acknowledge, emptyBound, emptyGuest, guestChoice, mergeGuest, pendingRows, reconcile, toGuest, toPushBody,
  type PushResult, type ServerState,
} from './domain/sync'
import type { StreakDoc } from './domain/types'
import type { createStore } from './store.svelte'

export type SyncStatus = 'off' | 'idle' | 'syncing' | 'offline' | 'sign-in' | 'error'
export interface MergeQuestion { deviceHabits: number; accountHabits: number }
type Result = { ok: true } | { ok: false; error: string }

const DEBOUNCE = 2500
const RETRY = [5_000, 30_000, 120_000, 300_000]
const MAX_PUSHES = 3
const POLL = 60_000 // while the app is on screen
const FOCUS_GAP = 3000 // focus often arrives together with visibilitychange
// Browsers cap keepalive bodies at 64 KiB in total; anything larger would fail outright.
const KEEPALIVE_BYTES = 60_000

const UPLOAD_FAILED = 'Could not upload your latest changes. Connect to the internet and try again.'
const SIGN_OUT_FAILED = 'Could not sign out. Connect to the internet and try again.'
const SAVE_FAILED = 'Could not save on this device. Free up some space and try again.'
const SWITCH_FAILED = 'This device could not keep the other account’s unsent changes, so you were not signed in. Free up some space and try again.'

const liveCount = (rows: { deletedAt: string | null }[]) => rows.filter((r) => r.deletedAt == null).length
const timeZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null } catch { return null } }

export function createSync({ store, auth, storage }: { store: ReturnType<typeof createStore>; auth: typeof authModule; storage: Storage }) {
  let status = $state<SyncStatus>('off')
  let error = $state<string | null>(null)
  // The account's state, held while the person decides what to do with this device's habits.
  let held = $state<ServerState | null>(null)

  let running: Promise<void> | null = null
  let again = false
  let wantPull = false
  let blocked = false // the server refused our rows; wait for a change or the next app open
  let failures = 0
  let lastPull = 0
  let session = 0 // bumped when the signed-in person may have changed
  let ownAuthChange = false
  let disposed = false
  let debounce: ReturnType<typeof setTimeout> | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  const cleanup: (() => void)[] = []

  const owner = () => store.doc.sync?.accountId ?? null
  const hasPending = () => { const p = pendingRows(store.doc); return p.subjects.length + p.entries.length > 0 }

  const settle = (next: SyncStatus, message: string | null = null) => { status = next; error = message }
  function fail(): false {
    settle('offline')
    clearTimeout(retry)
    retry = setTimeout(() => void run(true), RETRY[Math.min(failures++, RETRY.length - 1)])
    return false
  }
  function expired(): false {
    auth.expire()
    settle(store.doc.sync ? 'sign-in' : 'off')
    return false
  }
  async function refuse(res: Response): Promise<false> {
    blocked = true
    settle('error', await readError(res))
    return false
  }
  const save = (update: Parameters<typeof store.replace>[0], forgetUndo = false): boolean => {
    if (store.replace(update, { forgetUndo })) return true
    settle('error', SAVE_FAILED)
    return false
  }

  // One request at a time; triggers that arrive meanwhile run once more afterwards.
  function run(pullFirst: boolean): Promise<void> {
    if (disposed) return Promise.resolve()
    wantPull ||= pullFirst
    if (running) { again = true; return running }
    running = (async () => {
      do {
        again = false
        await once()
      } while (again && !disposed)
    })().finally(() => { running = null })
    return running
  }

  async function once() {
    clearTimeout(retry)
    const doPull = wantPull
    wantPull = false
    if (store.loadError) return settle('off')
    if (auth.status === 'signed-out') return settle(store.doc.sync ? 'sign-in' : 'off')
    if (!store.doc.sync && auth.status === 'unknown') return settle('off')
    if (blocked) return
    if (!doPull && !(store.doc.sync && hasPending())) return
    // Checking for changes while up to date is not worth announcing.
    if (status !== 'idle' || hasPending()) settle('syncing')
    if (doPull && !(await pull())) return
    if (store.doc.sync && !(await push())) return
    failures = 0
    settle('idle')
  }

  // True when the doc now matches the server or is waiting for an answer.
  async function pull(): Promise<boolean> {
    const askedFor = owner(), askedIn = session, sync = store.doc.sync
    lastPull = Date.now()
    const query = sync ? `?accountId=${encodeURIComponent(sync.accountId)}&since=${sync.baseVersion}` : ''
    let state: ServerState | null
    try {
      const res = await authRequest(SYNC_PATH + query)
      if (session !== askedIn || owner() !== askedFor) { wantPull = again = true; return false }
      if (res.status === 401) return expired()
      if (!res.ok) return fail()
      state = res.status === 204 ? null : ((await res.json()) as ServerState)
    } catch {
      return fail()
    }
    if (session !== askedIn || owner() !== askedFor) { wantPull = again = true; return false }
    if (!state) return true
    if (state.accountId === askedFor) { const s = state; return save((d, n) => reconcile(d, s, n)) }
    return bind(state)
  }

  async function bind(state: ServerState): Promise<boolean> {
    // Ask who this is now: another tab may have signed in as someone else.
    const askedFor = owner()
    ownAuthChange = true
    await auth.refresh()
    ownAuthChange = false
    if (auth.status === 'signed-out') return expired()
    if (auth.status !== 'signed-in' || !auth.email) return fail()
    if (owner() !== askedFor) { wantPull = again = true; return false }

    const sync = store.doc.sync
    if (sync && sync.email.toLowerCase() === auth.email.toLowerCase()) {
      // Same person, recreated account (the server was lost): their habits here are to be uploaded, not replaced.
      if (!save(toGuest)) return false
    } else if (sync && hasPending() && !parkDoc(storage, store.doc)) {
      // Our own sign-out: letting it trigger a sync would replace this message.
      ownAuthChange = true
      await auth.logout()
      ownAuthChange = false
      settle('error', SWITCH_FAILED)
      return false
    }
    if (guestChoice(accountDoc(state).doc, guestPart()) === 'ask') {
      held = state
      return true
    }
    return adopt(state, true)
  }

  // Another account's rows never count as this device's guest habits.
  const guestPart = (): StreakDoc => (store.doc.sync ? emptyGuest(store.doc, new Date()) : store.doc)

  function accountDoc(state: ServerState): { doc: StreakDoc; parked: boolean } {
    const now = new Date(), parked = loadParked(storage, state.accountId), guest = guestPart()
    const base = parked
      ? { ...parked, onboardingSeen: parked.onboardingSeen || guest.onboardingSeen, fireExplainerSeen: parked.fireExplainerSeen || guest.fireExplainerSeen, sync: { ...parked.sync!, email: auth.email! } }
      : emptyBound(guest, state.accountId, auth.email!, now)
    return { doc: reconcile(base, state, now), parked: parked != null }
  }

  function adopt(state: ServerState, keepGuest: boolean): boolean {
    const account = accountDoc(state), guest = guestPart()
    if (!save((_, n) => (keepGuest ? mergeGuest(account.doc, guest, n) : account.doc), true)) return false
    if (account.parked) dropParked(storage, state.accountId)
    held = null
    return true
  }

  async function push(): Promise<boolean> {
    for (let i = 0; i < MAX_PUSHES; i++) {
      const sent = pendingRows(store.doc), askedFor = owner()
      if (!askedFor || sent.subjects.length + sent.entries.length === 0) return true
      const body = JSON.stringify(toPushBody(store.doc, sent, timeZone()))
      let res: Response, result: PushResult | null
      try {
        res = await authRequest(SYNC_PATH, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
          keepalive: new TextEncoder().encode(body).length <= KEEPALIVE_BYTES,
        })
        result = res.ok ? ((await res.json()) as PushResult) : null
      } catch {
        return fail()
      }
      if (owner() !== askedFor) { wantPull = again = true; return false }
      if (result) { const r = result; return save((d) => acknowledge(d, sent, r)) }
      if (res.status === 401) return expired()
      if (res.status === 409 || res.status === 403) { if (!(await pull())) return false; continue }
      if (res.status === 404 || res.status === 408 || res.status === 429 || res.status >= 500) return fail()
      return refuse(res)
    }
    return hasPending() ? fail() : true
  }

  function onOpen() {
    blocked = false
    if (auth.status === 'unknown' && !store.doc.sync) void auth.refresh()
    else void run(true)
  }
  // A desktop window beside others stays visible, so visibilitychange never fires for it.
  function onFocus() {
    if (Math.abs(Date.now() - lastPull) >= FOCUS_GAP) onOpen()
  }
  function poll() {
    // After a failure the retry timer decides when to ask again.
    if (document.visibilityState === 'visible' && store.doc.sync && failures === 0) void run(true)
  }
  function flush() {
    if (!store.doc.sync || !hasPending()) return
    clearTimeout(debounce)
    void run(false)
  }

  function removeFromDevice(): boolean {
    if (store.doc.sync && hasPending() && !parkDoc(storage, store.doc)) return false
    if (!store.replace(emptyGuest, { forgetUndo: true })) return false
    clearTimeout(debounce)
    clearTimeout(retry)
    settle('off')
    return true
  }

  return {
    get status() { return status },
    get error() { return error },
    get pendingCount() { const p = pendingRows(store.doc); return p.subjects.length + p.entries.length },
    get question(): MergeQuestion | null {
      return held && !store.doc.sync ? { deviceHabits: liveCount(store.doc.subjects), accountHabits: liveCount(held.subjects) } : null
    },

    // Call before the first auth.refresh(), whose answer starts the first sync.
    start() {
      const on = (target: EventTarget, type: string, cb: () => void) => {
        target.addEventListener(type, cb)
        cleanup.push(() => target.removeEventListener(type, cb))
      }
      on(document, 'visibilitychange', () => (document.visibilityState === 'hidden' ? flush() : onOpen()))
      on(window, 'focus', onFocus)
      on(window, 'pagehide', flush)
      on(window, 'online', onOpen)
      // Another tab answered the question. The store's listener, added first, has already loaded its doc.
      on(window, 'storage', () => { if (store.doc.sync) held = null })
      const polling = setInterval(poll, POLL)
      cleanup.push(
        () => clearInterval(polling),
        auth.onChange(() => {
          if (ownAuthChange) return
          session++
          if (auth.status === 'signed-out') held = null
          blocked = false
          void run(true)
        }),
        store.onLocalChange(() => {
          if (!store.doc.sync) return
          blocked = false
          clearTimeout(debounce)
          debounce = setTimeout(() => void run(false), DEBOUNCE)
        }),
      )
    },

    async answer(choice: 'merge' | 'account' | 'cancel'): Promise<void> {
      if (!held) return
      error = null
      if (choice === 'cancel') {
        if (await auth.logout()) { held = null; settle('off') } else error = SIGN_OUT_FAILED
        return
      }
      if (adopt(held, choice === 'merge')) await run(true)
    },

    async signOut(): Promise<Result> {
      clearTimeout(debounce)
      // The saved data can't be read, so there is nothing we could upload or safely remove.
      if (store.loadError) return (await auth.logout()) ? { ok: true } : { ok: false, error: SIGN_OUT_FAILED }
      if (store.doc.sync && hasPending()) {
        blocked = false
        await run(false)
        if (hasPending()) return { ok: false, error: status === 'error' && error ? error : UPLOAD_FAILED }
      }
      if (!(await auth.logout())) return { ok: false, error: SIGN_OUT_FAILED }
      // Guest habits only leave with an account that has them.
      if (!store.doc.sync) { settle('off'); return { ok: true } }
      return removeFromDevice() ? { ok: true } : { ok: false, error: SAVE_FAILED }
    },

    removeFromDevice,

    dispose() {
      disposed = true
      clearTimeout(debounce)
      clearTimeout(retry)
      for (const off of cleanup.splice(0)) off()
    },
  }
}

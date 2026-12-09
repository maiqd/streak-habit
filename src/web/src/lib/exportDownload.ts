import { recordExport } from './domain/actions'
import { exportDoc, exportFilename } from './domain/transfer'
import type { createStore } from './store.svelte'

export function downloadExport(store: ReturnType<typeof createStore>): void {
  const now = store.now
  const url = URL.createObjectURL(new Blob([exportDoc(store.doc)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = exportFilename(now)
  a.click()
  // Some browsers start the download after click returns, so revoke late.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  store.dispatch((d) => recordExport(d, now))
}

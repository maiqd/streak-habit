import { recordExport } from './domain/actions'
import { exportDoc, exportFilename } from './domain/transfer'
import type { createStore } from './store.svelte'

export function downloadExport(store: ReturnType<typeof createStore>): void {
  const now = new Date()
  const url = URL.createObjectURL(new Blob([exportDoc(store.doc)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = exportFilename(now)
  a.click()
  URL.revokeObjectURL(url)
  store.dispatch((d, n) => recordExport(d, n))
}

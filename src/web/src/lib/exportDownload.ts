import { recordExport } from './domain/actions'
import { exportDoc, exportFilename } from './domain/transfer'
import type { createStore } from './store.svelte'

export const EXPORT_FAILED = 'Could not save the file. Nothing was exported.'

// False when the browser refuses to make the file; the export is then not recorded.
export function downloadExport(store: ReturnType<typeof createStore>): boolean {
  const now = store.now
  let url: string
  try {
    url = URL.createObjectURL(new Blob([exportDoc(store.doc)], { type: 'application/json' }))
  } catch { return false }
  const a = document.createElement('a')
  a.href = url
  a.download = exportFilename(now)
  a.click()
  // Some browsers start the download after click returns, so revoke late.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  store.dispatch((d) => recordExport(d, now))
  return true
}

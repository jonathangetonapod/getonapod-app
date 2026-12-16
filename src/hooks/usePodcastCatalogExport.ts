import { useState } from 'react'
import { toast } from 'sonner'
import { captureException } from '@/lib/sentry'
import {
  exportWorkspacePodcastCatalog,
  type WorkspacePodcastCatalogParams,
} from '@/services/workspacePodcastCatalog'

export type PodcastExportMode = 'selected' | 'all'

function saveFile(blob: Blob, filename: string) {
  const url = window.URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Give the browser a moment to start the download before freeing the file.
  window.setTimeout(() => window.URL.revokeObjectURL(url), 60_000)
}

/**
 * The Podcast Database CSV export: one request at a time, a toast either way,
 * and the file saved by the browser. `pending` says which button is busy.
 */
export const usePodcastCatalogExport = (workspaceId: string) => {
  const [pending, setPending] = useState<PodcastExportMode | null>(null)

  const exportCsv = async (
    mode: PodcastExportMode,
    params: Omit<WorkspacePodcastCatalogParams, 'page' | 'pageSize'>,
    podcastIds?: string[],
  ) => {
    if (pending) return
    setPending(mode)
    try {
      const result = await exportWorkspacePodcastCatalog(workspaceId, params, mode === 'selected' ? podcastIds : undefined)
      saveFile(result.blob, result.filename)
      const count = result.rowCount
      toast.success(count === null
        ? 'Export downloaded.'
        : `Exported ${count.toLocaleString()} ${count === 1 ? 'show' : 'shows'}.`)
    } catch (error) {
      const failure = error instanceof Error ? error : new Error(String(error))
      // A refused export (too many shows, no permission) is the person's to
      // fix; anything else is reported.
      const code = (failure as { code?: unknown }).code
      if (code !== 'EXPORT_TOO_LARGE' && code !== 'EXPORT_NOT_ALLOWED') captureException(failure)
      toast.error(failure.message || 'The podcast export could not be created.')
    } finally {
      setPending(null)
    }
  }

  return { exportCsv, pending }
}

'use client'

import { useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { describeAuditError } from '@/lib/audit/format'
import { auditService } from '@/services/audit'
import type { AuditQueryParams } from '@/services/audit'

/** Hands the browser a blob as a file. The link is clicked and removed at once; the object URL is released on the next turn so the download has started. */
function save(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

/**
 * Export what the filters show, as a CSV. Only rendered for the full tier (the server says so on `/facets`); the server refuses anyone else all the same, and writes an
 * `audit.exported` event of its own for every export.
 *
 * It fetches with the Authorization header and saves the blob, because a plain link cannot carry the token.
 */
export function AuditExportButton({ params }: { params: AuditQueryParams }) {
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null })

  const run = async () => {
    setState({ busy: true, error: null })

    try {
      const { blob, filename } = await auditService.downloadExport(params)

      save(blob, filename)
      setState({ busy: false, error: null })
    } catch (cause) {
      setState({ busy: false, error: describeAuditError(cause, 'The export could not be created. Try again in a moment.') })
    }
  }

  return (
    <>
      <Button type="button" variant="outline" onClick={run} disabled={state.busy}>
        {state.busy ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Download className="size-4" aria-hidden="true" />}
        {state.busy ? 'Exporting…' : 'Export'}
      </Button>
      {state.error && (
        <span role="alert" className="basis-full text-right text-xs text-destructive">
          {state.error}
        </span>
      )}
    </>
  )
}

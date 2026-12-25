'use client'

/** The files of a ticket or of one reply, each a download through the API (the file address needs the session). */

import { useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import type { LaravelContext } from '@/lib/laravel-context'
import { errorMessage } from '@/lib/customer-products/format'
import { crmService } from '@/services/crm'
import { formatFileSize } from '@/services/task/documents'
import type { CrmTicketFile } from '@/types/crm'

export function TicketFileList({ context, ticketId, files }: { context: LaravelContext; ticketId: string; files: CrmTicketFile[] }) {
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState('')

  if (files.length === 0) return null

  const download = async (file: CrmTicketFile) => {
    setBusy(file.id)
    setProblem('')
    try {
      const blob = await crmService.getTicketFile(context, ticketId, file.id)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = file.name
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    } catch (reason) {
      setProblem(errorMessage(reason, 'Unable to download that file.'))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-1">
      <ul className="flex flex-wrap gap-2">
        {files.map((file) => (
          <li key={file.id}>
            <button
              type="button"
              disabled={busy === file.id}
              onClick={() => void download(file)}
              className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-xs text-foreground outline-none hover:border-primary focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
              aria-label={`Download ${file.name}`}
            >
              {busy === file.id
                ? <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden="true" />
                : <Download className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />}
              <span className="min-w-0 truncate">{file.name}</span>
              <span className="shrink-0 text-muted-foreground">{formatFileSize(file.size)}</span>
            </button>
          </li>
        ))}
      </ul>
      {problem && <p role="alert" className="text-xs text-destructive">{problem}</p>}
    </div>
  )
}

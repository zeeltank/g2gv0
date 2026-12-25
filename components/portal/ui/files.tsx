'use client'

import { FileText, Paperclip, X } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { formatFileSize } from '@/lib/portal/format'
import type { Id, PortalFile } from '@/lib/portal/types'
import { addFiles, ALLOWED_EXTENSIONS, MAX_TOTAL_MB } from '@/lib/portal/validation'
import { cn } from '@/lib/utils'
import { FOCUS, PortalButton } from './controls'
import { FieldError } from './field'

const ACCEPT = ALLOWED_EXTENSIONS.map((extension) => `.${extension}`).join(',')

/** Files attached to a request. The browser downloads them through the proxy, which checks they are yours. */
export function FileLinks({ ticketId, files }: { ticketId: Id; files?: PortalFile[] }) {
  if (!files?.length) return null
  return (
    <ul aria-label="Files" className="mt-2 space-y-1">
      {files.map((file) => (
        <li key={file.id}>
          <a
            href={`/api/portal/tickets/${encodeURIComponent(String(ticketId))}/files/${encodeURIComponent(String(file.id))}`}
            className={cn('inline-flex min-h-11 max-w-full items-center gap-2 rounded-lg font-medium text-primary hover:opacity-80', FOCUS)}
          >
            <Paperclip aria-hidden="true" className="size-4 shrink-0" />
            <span className="min-w-0 break-all underline underline-offset-4">{file.name}</span>
            <span className="shrink-0 text-sm font-normal text-muted-foreground">{formatFileSize(file.size)}</span>
          </a>
        </li>
      ))}
    </ul>
  )
}

/** Picks files and keeps them in the page's own state, so a failed send does not lose them. */
export function AttachmentPicker({
  files,
  onChange,
  error,
}: {
  files: File[]
  onChange: (files: File[]) => void
  error?: string
}) {
  const input = useRef<HTMLInputElement>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const hintId = useId()
  const problemId = useId()
  const message = problem ?? error

  return (
    <fieldset className="space-y-2">
      <legend className="text-base font-medium">
        Files <span className="font-normal text-muted-foreground">(optional)</span>
      </legend>
      <p id={hintId} className="text-sm text-muted-foreground">
        Up to 5 files, {MAX_TOTAL_MB}&nbsp;MB in all: photos, PDF, Word, Excel, PowerPoint or text. A screenshot often helps.
      </p>
      {files.length > 0 && (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {files.map((file) => (
            <li key={`${file.name}-${file.size}`} className="flex items-center gap-2 py-1 pl-3 pr-1">
              <FileText aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 break-all">{file.name}</span>
              <span className="shrink-0 text-sm text-muted-foreground">{formatFileSize(file.size)}</span>
              <button
                type="button"
                aria-label={`Remove ${file.name}`}
                onClick={() => {
                  setProblem(null)
                  onChange(files.filter((other) => other !== file))
                }}
                className={cn('flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted', FOCUS)}
              >
                <X aria-hidden="true" className="size-5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        ref={input}
        type="file"
        multiple
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const picked = Array.from(event.target.files ?? [])
          // Cleared so the same file can be picked again after it is removed.
          event.target.value = ''
          const next = addFiles(files, picked)
          setProblem(next.problem)
          onChange(next.files)
        }}
      />
      <PortalButton
        type="button"
        variant="outline"
        aria-describedby={message ? `${hintId} ${problemId}` : hintId}
        onClick={() => input.current?.click()}
      >
        <Paperclip aria-hidden="true" />
        Add files
      </PortalButton>
      <div aria-live="polite" className="empty:!mt-0">
        {message && <FieldError id={problemId}>{message}</FieldError>}
      </div>
    </fieldset>
  )
}

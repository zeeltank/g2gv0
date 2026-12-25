'use client'

/**
 * The reply box and the thread of a ticket the customer may be part of. A message is an internal note unless somebody chooses "Reply to customer", and that
 * choice is only there once the ticket is shown to them. It goes back to "Internal note" after every message.
 */

import { useId, useRef, useState } from 'react'
import { Loader2, Paperclip, Send, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import type { LaravelContext } from '@/lib/laravel-context'
import { attachmentsProblem, ATTACHMENT_ACCEPT } from '@/lib/customer-products/attachments'
import { cn } from '@/lib/utils'
import { formatFileSize } from '@/services/task/documents'
import type { CrmTicketComment } from '@/types/crm'
import { Chip } from './states'
import { TicketFileList } from './ticket-files'

export type ReplyVisibility = 'internal' | 'customer'

const CHOICES: Array<{ id: ReplyVisibility; label: string }> = [
  { id: 'internal', label: 'Internal note' },
  { id: 'customer', label: 'Reply to customer' },
]

export function TicketReplyBox({ shownToCustomer, busy, onSend, onOpenPortalSettings }: {
  shownToCustomer: boolean
  busy: boolean
  /** Resolves null when the message was saved (the box is then emptied), else why it was not. */
  onSend: (text: string, options: { visibility: ReplyVisibility; files: File[] }) => Promise<string | null>
  onOpenPortalSettings: () => void
}) {
  const [chosen, setChosen] = useState<ReplyVisibility>('internal')
  const [text, setText] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [problem, setProblem] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const helpId = useId()

  const visibility: ReplyVisibility = shownToCustomer ? chosen : 'internal'
  const toCustomer = visibility === 'customer'

  const addFiles = (picked: File[]) => {
    const next = [...files, ...picked]
    const found = attachmentsProblem(next)
    setProblem(found ?? '')
    if (!found) setFiles(next)
  }

  const send = async () => {
    const message = text.trim()
    if (!message || busy) return
    setProblem('')
    const failure = await onSend(message, { visibility, files })
    if (failure) {
      setProblem(failure)
      return
    }
    setText('')
    setFiles([])
    setChosen('internal')
  }

  return (
    <div className={cn('space-y-2 rounded-lg border p-3', toCustomer ? 'border-primary bg-primary/5' : 'border-border')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Who can read this" className="inline-flex rounded-lg border border-border bg-card p-0.5">
          {CHOICES.map((choice) => (
            <button
              key={choice.id}
              type="button"
              aria-pressed={visibility === choice.id}
              disabled={choice.id === 'customer' && !shownToCustomer}
              onClick={() => setChosen(choice.id)}
              className={cn(
                'rounded-md px-3 py-1 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
                visibility === choice.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {choice.label}
            </button>
          ))}
        </div>
        <p id={helpId} className="text-xs text-muted-foreground">{toCustomer ? 'The customer reads this in their portal.' : 'Only your team can read this.'}</p>
      </div>

      {!shownToCustomer && (
        <p className="text-xs text-muted-foreground">
          To reply to the customer, first{' '}
          <button type="button" className="font-medium text-primary underline" onClick={onOpenPortalSettings}>show this ticket to them</button>.
        </p>
      )}

      <Textarea
        rows={3}
        value={text}
        aria-label={toCustomer ? 'Reply to the customer' : 'Internal note'}
        aria-describedby={helpId}
        placeholder={toCustomer ? 'Write your reply to the customer…' : 'Add a note for your team…'}
        onChange={(event) => setText(event.target.value)}
      />

      {files.length > 0 && (
        <ul aria-label="Files to send" className="flex flex-wrap gap-2">
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`} className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-xs">
              <span className="min-w-0 truncate text-foreground">{file.name}</span>
              <span className="shrink-0 text-muted-foreground">{formatFileSize(file.size)}</span>
              <button
                type="button"
                className="-my-1 -mr-2 shrink-0 rounded-md p-1.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={`Remove ${file.name}`}
                disabled={busy}
                onClick={() => { setFiles(files.filter((_, at) => at !== index)); setProblem('') }}
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {problem && <p role="alert" className="text-xs text-destructive">{problem}</p>}
      {files.length > 0 && !text.trim() && <p className="text-xs text-muted-foreground">Write a few words to go with the files.</p>}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <input
          ref={input}
          type="file"
          multiple
          accept={ATTACHMENT_ACCEPT}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => { addFiles(Array.from(event.target.files ?? [])); event.target.value = '' }}
        />
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>
          <Paperclip className="mr-1.5 size-3.5" aria-hidden="true" />
          Attach files
        </Button>
        <Button size="sm" disabled={busy || !text.trim()} onClick={() => void send()}>
          {busy ? <Loader2 className="mr-1.5 size-3.5 animate-spin" aria-hidden="true" /> : <Send className="mr-1.5 size-3.5" aria-hidden="true" />}
          {toCustomer ? 'Send reply' : 'Add note'}
        </Button>
      </div>
    </div>
  )
}

export function TicketThread({ context, ticketId, comments }: { context: LaravelContext; ticketId: string; comments: CrmTicketComment[] }) {
  return (
    <ul className="divide-y divide-border rounded-lg border border-border">
      {comments.map((row) => {
        const fromCustomer = row.authorType === 'customer'
        const label = fromCustomer ? 'Customer' : row.visibility === 'customer' ? 'Sent to customer' : 'Internal note'
        return (
          <li key={row.id} className={cn('space-y-1.5 p-3', fromCustomer && 'bg-primary/5')}>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{row.authorName || row.createdByName || 'Unknown'}</span>
              <Chip tone={fromCustomer ? 'positive' : row.visibility === 'customer' ? 'info' : 'muted'}>{label}</Chip>
              <span>{row.createdAt}</span>
            </p>
            <p className="whitespace-pre-wrap break-words text-sm text-foreground">{row.comment}</p>
            <TicketFileList context={context} ticketId={ticketId} files={row.files ?? []} />
          </li>
        )
      })}
    </ul>
  )
}

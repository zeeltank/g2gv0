'use client'

import { useQueryClient } from '@tanstack/react-query'
import { Reply, Send } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { portalRequest, PortalError } from '@/lib/portal/client'
import { clearDraft, readDraft, writeDraft } from '@/lib/portal/drafts'
import { flag, formatDate, formatDateTime } from '@/lib/portal/format'
import { portalKeys, useMe, useTicket } from '@/lib/portal/queries'
import type { Id, Me, PortalFile, TicketDetail, TicketMessage } from '@/lib/portal/types'
import { checkReply, fieldFromMessage, TEXT_MAX, type FieldErrors } from '@/lib/portal/validation'
import { cn } from '@/lib/utils'
import { FOCUS, PortalButton, PortalTextarea } from '../ui/controls'
import { Field, FormError, focusField } from '../ui/field'
import { AttachmentPicker, FileLinks } from '../ui/files'
import { PageHeader, Section } from '../ui/page'
import { ErrorBlock, LoadingBlock, Notice } from '../ui/states'
import { TicketStatusBadge } from '../ui/status'
import { SupportUnavailable } from './support-view'

const BACK = { href: '/portal/support', label: 'All requests' }

export function TicketView({ id, sent, downloadFailed }: { id: string; sent: boolean; downloadFailed: boolean }) {
  const me = useMe()
  const allowed = !me.data || flag(me.data.permissions.tickets)
  const ticket = useTicket(id, allowed)

  if (!allowed) {
    return (
      <>
        <PageHeader title="Request" back={{ href: '/portal', label: 'Home' }} />
        <SupportUnavailable supplier={me.data?.supplier.name ?? 'your supplier'} />
      </>
    )
  }
  if (!ticket.data) {
    return (
      <>
        <PageHeader title="Request" back={BACK} />
        {ticket.isError ? (
          <ErrorBlock error={ticket.error} onRetry={() => ticket.refetch()} back={BACK} />
        ) : (
          <LoadingBlock label="Loading this request…" />
        )}
      </>
    )
  }

  const data = ticket.data
  const supplier = me.data?.supplier.name ?? 'Support'

  return (
    <>
      <PageHeader title={data.subject} back={BACK} badge={<TicketStatusBadge status={data.status} label={data.statusLabel} />}>
        <p className="text-sm text-muted-foreground">
          Request <span translate="no">{data.number}</span>
          {data.createdAt ? `, sent ${formatDate(data.createdAt)}` : ''}
          {data.productName ? `, about ${data.productName}` : ''}. Urgency: {data.priority}.
        </p>
      </PageHeader>

      {sent && <Notice>Your request is sent. We will reply here.</Notice>}
      {downloadFailed && <Notice tone="warning">That file could not be downloaded. Please try again.</Notice>}
      {flag(data.needsYou) && (
        <a href="#reply-box" className={cn('flex min-h-14 items-center gap-3 rounded-2xl border-2 border-warning bg-warning/15 p-4 font-semibold', FOCUS)}>
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-warning text-warning-foreground">
            <Reply aria-hidden="true" className="size-5" />
          </span>
          We are waiting for your reply. Write it below.
        </a>
      )}

      <Section title="Conversation">
        <ol className="space-y-3">
          <Bubble
            ticketId={data.id}
            author="The request"
            body={data.description ?? ''}
            createdAt={data.createdAt}
            files={data.files}
          />
          {(data.messages ?? []).map((message) => (
            <Bubble
              key={message.id}
              ticketId={data.id}
              mine={message.from === 'you'}
              author={authorOf(message, supplier)}
              body={message.body}
              createdAt={message.createdAt}
              files={message.files}
            />
          ))}
        </ol>
      </Section>

      {me.data && <ReplyForm ticket={data} me={me.data} />}
    </>
  )
}

function authorOf(message: TicketMessage, supplier: string): string {
  if (message.from === 'you') return 'You'
  if (message.from === 'colleague') return `${message.authorName ?? 'A colleague'} (your organisation)`
  // With no staff name the API already answers "<supplier> support": do not say the supplier twice.
  const name = message.authorName
  if (!name) return supplier
  return name.includes(supplier) ? name : `${name}, ${supplier}`
}

function Bubble({
  ticketId,
  author,
  body,
  createdAt,
  files,
  mine,
}: {
  ticketId: Id
  author: string
  body: string
  createdAt: string | null
  files?: PortalFile[]
  mine?: boolean
}) {
  return (
    <li className={cn('rounded-2xl border p-4', mine ? 'ml-6 border-primary/40 bg-primary/5' : 'mr-6 border-border bg-card')}>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="font-semibold">{author}</span>
        <span className="text-muted-foreground">{formatDateTime(createdAt)}</span>
      </p>
      {body && <p className="mt-2 whitespace-pre-wrap [overflow-wrap:anywhere]">{body}</p>}
      <FileLinks ticketId={ticketId} files={files} />
    </li>
  )
}

function ReplyForm({ ticket, me }: { ticket: TicketDetail; me: Me }) {
  const queryClient = useQueryClient()
  const draftKey = `reply:${me.contact.email ?? me.contact.mobile ?? ''}:${ticket.id}`
  const [message, setMessage] = useState(() => readDraft(draftKey).message ?? '')
  const [files, setFiles] = useState<File[]>([])
  const [errors, setErrors] = useState<FieldErrors>({})
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  const write = (text: string) => {
    setMessage(text)
    setDone(false)
    writeDraft(draftKey, { message: text })
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const found = checkReply(message)
    setErrors(found)
    if (found.message) {
      document.getElementById('reply')?.focus()
      return
    }
    const form = new FormData()
    form.set('message', message.trim())
    for (const file of files) form.append('files[]', file, file.name)

    setBusy(true)
    try {
      const updated = await portalRequest<TicketDetail>(`tickets/${encodeURIComponent(String(ticket.id))}/replies`, {
        method: 'POST',
        body: form,
      })
      clearDraft(draftKey)
      setMessage('')
      setFiles([])
      setDone(true)
      if (updated?.messages) queryClient.setQueryData(portalKeys.ticket(ticket.id), updated)
      void queryClient.invalidateQueries({ queryKey: ['portal'] })
    } catch (error) {
      if (error instanceof PortalError && error.status === 422) {
        const field = fieldFromMessage(error.detail, ['message', 'files', 'file'])
        setErrors({ [field === 'file' ? 'files' : (field ?? 'form')]: error.message })
        if (field === 'message') focusField('reply')
      } else {
        setErrors({ form: `Your reply was not sent. ${error instanceof PortalError ? error.message : 'Please try again.'}` })
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div id="reply-box">
      <Section title="Your reply">
        {ticket.status === 'Closed' && (
          <p className="text-muted-foreground">This request is closed. If you reply, it opens again.</p>
        )}
        <form method="post" noValidate onSubmit={submit} className="space-y-4">
          <Field id="reply" label="Message" error={errors.message}>
            {(control) => (
              <PortalTextarea {...control} name="message" autoComplete="off" rows={5} maxLength={TEXT_MAX} value={message} onChange={(event) => write(event.target.value)} />
            )}
          </Field>
          <AttachmentPicker files={files} onChange={setFiles} error={errors.files} />
          <FormError>{errors.form}</FormError>
          <div aria-live="polite" className="empty:!mt-0">
            {done && <Notice>Reply sent.</Notice>}
          </div>
          <PortalButton type="submit" className="w-full sm:w-auto" busy={busy}>
            {!busy && <Send aria-hidden="true" />}
            {busy ? 'Sending…' : 'Send reply'}
          </PortalButton>
        </form>
      </Section>
    </div>
  )
}

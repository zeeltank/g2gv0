'use client'

/**
 * The details of one call, in a panel that slides in from the right over the calendar (the same Sheet the Social post drawer uses), so nothing the person was looking at is lost.
 * It says who booked and when, what they wrote, whether the confirmation e-mail went, and has one action: Cancel call. Cancelling asks a second time (and offers a reason), because
 * the person is told by e-mail and the slot is given back.
 */
import { useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { statusBadgeVariants } from '@/components/ui/status-badge'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import {
  callerCompany, callerName, CANCEL_TOLD, CANCELLED_TOLD, cancelledWords, confirmationWords, happenedAt, whenSentence,
} from '@/lib/signals/outreach-calls-model'
import { CALL_REASON_MAX, type OutreachCall } from '@/services/signals/outreach-calls'
import { errorText } from './outreach-parts'

/** The sheet, re-timed to the module's one curve and 240 ms; with reduced motion it simply appears (the Social drawer's own class). */
const SHEET_CLASS = 'flex w-full flex-col gap-0 p-0 sm:max-w-md data-[state=open]:duration-[240ms] data-[state=closed]:duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:data-[state=open]:animate-none motion-reduce:data-[state=closed]:animate-none'

const EMAILISH = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface Props {
  open: boolean
  /** The call to show. It stays when the panel closes, so the content does not vanish while the panel slides away. */
  call: OutreachCall | null
  timezone: string | null
  onClose: () => void
  /** Cancels the call on the server and resolves with the call as the server now holds it. Rejects with the reason it could not. */
  onCancel: (call: OutreachCall, reason: string) => Promise<OutreachCall>
  /** Where focus goes when the panel closes: the chip the person came from. Called by the panel's own close handler. */
  onCloseAutoFocus: (event: Event) => void
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-0.5">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="break-words text-sm text-foreground">{children}</dd>
    </div>
  )
}

const NOT_GIVEN = <span className="text-muted-foreground">Not given</span>

export function CallPanel({ open, call, timezone, onClose, onCancel, onCloseAutoFocus }: Props) {
  return (
    <Sheet open={open && call !== null} onOpenChange={(next) => { if (!next) onClose() }}>
      {call && <PanelContent key={call.id} call={call} timezone={timezone} onCancel={onCancel} onCloseAutoFocus={onCloseAutoFocus} />}
    </Sheet>
  )
}

function PanelContent({ call, timezone, onCancel, onCloseAutoFocus }: Pick<Props, 'timezone' | 'onCancel' | 'onCloseAutoFocus'> & { call: OutreachCall }) {
  const [confirming, setConfirming] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const [done, setDone] = useState('')
  const body = useRef<HTMLDivElement>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)

  const name = callerName(call)
  const company = callerCompany(call)
  const cancelled = call.status === 'cancelled'
  const email = (call.contact.email ?? '').trim()
  const phone = (call.contact.phone ?? '').trim()
  const note = (call.note ?? '').trim()

  const ask = () => {
    setFailure('')
    setConfirming(true)
  }
  const keep = () => {
    setConfirming(false)
    setReason('')
    setFailure('')
    requestAnimationFrame(() => cancelButton.current?.focus())
  }
  const cancel = async () => {
    if (busy) return
    setBusy(true)
    setFailure('')
    try {
      await onCancel(call, reason)
      setConfirming(false)
      setDone(`The call with ${name} was cancelled.`)
      // The Cancel button is gone now: keep focus in the panel instead of dropping it on the page behind.
      requestAnimationFrame(() => body.current?.focus())
    } catch (cause) {
      setFailure(errorText(cause, 'The call could not be cancelled.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SheetContent
      side="right"
      className={SHEET_CLASS}
      data-call-panel={call.id}
      onInteractOutside={(event) => { if (busy) event.preventDefault() }}
      // Escape first closes the question, then the panel; it does nothing while the server is being asked.
      onEscapeKeyDown={(event) => {
        if (busy) event.preventDefault()
        else if (confirming) { event.preventDefault(); keep() }
      }}
      // Focus starts inside the panel but on nothing in particular: the close button is not a good first stop and a ring on it looks like an error.
      onOpenAutoFocus={(event) => { event.preventDefault(); body.current?.focus() }}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      <SheetHeader className="mb-0 gap-2 border-b border-border px-5 pb-4 pr-14 pt-5">
        <div className="flex flex-wrap items-center gap-2">
          <span data-call-status={call.status} className={statusBadgeVariants({ variant: cancelled ? 'inactive' : 'primary', size: 'lg' })}>{cancelled ? 'Cancelled' : 'Booked'}</span>
        </div>
        <SheetTitle className="text-base leading-snug">{name}</SheetTitle>
        <SheetDescription>{company ?? 'A 15-minute call booked from your Outreach e-mail.'}</SheetDescription>
      </SheetHeader>

      <div ref={body} tabIndex={-1} className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5 focus:outline-none">
        <div aria-live="polite" role="status" className={cn(done ? 'rounded-lg border border-success bg-card px-3 py-2 text-sm font-medium text-foreground' : 'sr-only')}>{done}</div>

        <dl className="space-y-4">
          <Fact label="When">{whenSentence(call, timezone)}</Fact>
          <Fact label="E-mail">
            {email === '' ? NOT_GIVEN : EMAILISH.test(email)
              ? <a href={`mailto:${email}`} className="font-medium underline underline-offset-2 hover:no-underline">{email}</a>
              : email}
          </Fact>
          <Fact label="Phone">{phone === '' ? NOT_GIVEN : phone}</Fact>
          <Fact label="Their note">{note === '' ? <span className="text-muted-foreground">No note.</span> : <span className="whitespace-pre-wrap">{note}</span>}</Fact>
          <Fact label="Confirmation e-mail">{confirmationWords(call)}</Fact>
          <Fact label="Booked on">{happenedAt(call.created_at, timezone) || NOT_GIVEN}</Fact>
          {cancelled && <Fact label="Cancelled">{cancelledWords(call, timezone)}</Fact>}
        </dl>

        <p className="text-sm text-muted-foreground">{cancelled ? CANCELLED_TOLD : CANCEL_TOLD}</p>

        {failure && <p role="alert" data-call-failure className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-foreground">{failure}</p>}
      </div>

      {!cancelled && (
        <div className="space-y-3 border-t border-border px-5 py-4">
          {confirming ? (
            <div role="group" aria-label="Cancel this call" className="space-y-3">
              <p className="text-sm font-medium text-foreground">Cancel the call with {name}?</p>
              <div className="space-y-1.5">
                <label htmlFor="call-cancel-reason" className="text-sm font-medium text-foreground">Reason <span className="font-normal text-muted-foreground">(optional)</span></label>
                {/* The reason is sent to the person in an e-mail: the app's field assistant stays off, the staff write it themselves. */}
                <Textarea
                  id="call-cancel-reason"
                  data-no-ai-assist
                  autoFocus
                  rows={3}
                  maxLength={CALL_REASON_MAX}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  disabled={busy}
                  aria-describedby="call-cancel-reason-count"
                />
                <p id="call-cancel-reason-count" className="text-right text-xs text-muted-foreground">{reason.length}/{CALL_REASON_MAX}</p>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" variant="outline" size="lg" disabled={busy} onClick={keep}>Keep the call</Button>
                <Button type="button" variant="destructive" size="lg" disabled={busy} onClick={() => void cancel()}>{busy ? 'Cancelling…' : 'Yes, cancel this call'}</Button>
              </div>
            </div>
          ) : (
            <div className="flex justify-end">
              <Button ref={cancelButton} type="button" variant="outline" size="lg" className="text-destructive hover:text-destructive" onClick={ask}>Cancel call</Button>
            </div>
          )}
        </div>
      )}
    </SheetContent>
  )
}

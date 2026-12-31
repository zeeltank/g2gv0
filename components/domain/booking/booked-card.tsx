'use client'

import * as React from 'react'
import { CalendarDays, CalendarPlus, Check, ChevronDown, CircleAlert, Loader2, MessageSquare } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { BookingConfirmation, BookingPageData, BookingRecord } from '@/lib/booking-api'
import { cn } from '@/lib/utils'
import { keepEmailTogether } from './keep-together'

/** What the page says about the e-mail. Only a confirmation the server says it sent is called "on its way". */
export function confirmationSentence(confirmation: BookingConfirmation | null): string {
  if (confirmation === 'sent') return 'A confirmation e-mail is on its way.'
  if (confirmation === 'skipped') return 'No confirmation e-mail was sent, so please keep this page. You will need it to change or cancel.'

  return 'Keep this page, or the link in our e-mail, if you need to change or cancel.'
}

/** "A 15-minute call with Scholar Clone Pvt. Ltd." (a name that ends in a full stop does not get a second one). */
export function aboutTheCall(page: Pick<BookingPageData, 'minutes' | 'organisation'>): string {
  const call = `A ${page.minutes}-minute call${page.organisation.name ? ` with ${page.organisation.name}` : ''}`
  return /[.!?]$/.test(call) ? call : `${call}.`
}

type Panel = 'closed' | 'choose' | 'sure'

/**
 * The call the person has: when it is, a calendar file, and "Change or cancel".
 * Cancelling takes two presses (the second one asks "are you sure"), and the safe answer is always in reach. The heading takes focus after a booking, so a screen reader
 * says "Your call is booked" first.
 */
export function BookedCard({
  page,
  booking,
  confirmation,
  note,
  calendarHref,
  focusOnMount,
  busy,
  problem,
  onChange,
  onCancel,
}: {
  page: BookingPageData
  booking: BookingRecord
  confirmation: BookingConfirmation | null
  note: string | null
  calendarHref: string
  focusOnMount: boolean
  busy: boolean
  problem: string | null
  onChange: () => void
  onCancel: () => void
}) {
  const [panel, setPanel] = React.useState<Panel>('closed')
  const headingRef = React.useRef<HTMLHeadingElement>(null)
  const toggleRef = React.useRef<HTMLButtonElement>(null)
  const askRef = React.useRef<HTMLParagraphElement>(null)
  const panelId = React.useId()

  React.useEffect(() => {
    if (focusOnMount) headingRef.current?.focus()
  }, [focusOnMount])

  // the question takes focus when it opens, so a keyboard or a screen reader lands on it instead of on a button that is gone
  React.useEffect(() => {
    if (panel === 'sure') askRef.current?.focus()
  }, [panel])

  const close = () => {
    setPanel('closed')
    toggleRef.current?.focus()
  }

  return (
    <div>
      <section aria-labelledby={`${panelId}-title`} className="space-y-6 rounded-xl border border-border bg-card p-5 sm:p-6">
        <div className="space-y-3">
          <span className="grid size-10 place-items-center rounded-full bg-success text-success-foreground">
            <Check className="size-5" strokeWidth={2.5} aria-hidden="true" />
          </span>
          <h1
            id={`${panelId}-title`}
            ref={headingRef}
            tabIndex={-1}
            className="rounded-sm text-balance text-2xl font-semibold leading-tight tracking-tight text-brand-navy outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-[1.75rem]"
          >
            Your call is booked
          </h1>
          <p className="text-sm text-muted-foreground">{aboutTheCall(page)}</p>
        </div>

        <ul className="space-y-3 rounded-lg border border-border bg-surface-muted p-4 text-foreground">
          <li className="flex items-start gap-3">
            <CalendarDays className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="text-base font-medium leading-snug">{booking.label}</span>
          </li>
          {note ? (
            <li className="flex items-start gap-3">
              <MessageSquare className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="min-w-0 break-words text-sm leading-snug text-muted-foreground">Your note: {note}</span>
            </li>
          ) : null}
        </ul>

        <p className="text-sm text-muted-foreground">{keepEmailTogether(confirmationSentence(confirmation))}</p>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button asChild variant="outline" size="lg" className="h-11 text-primary hover:text-primary sm:flex-1">
            <a href={calendarHref} download="call.ics" rel="noreferrer">
              <CalendarPlus className="size-4" aria-hidden="true" />
              Add to calendar
            </a>
          </Button>
          <Button
            ref={toggleRef}
            type="button"
            variant="outline"
            size="lg"
            aria-expanded={panel !== 'closed'}
            aria-controls={panelId}
            onClick={() => setPanel((now) => (now === 'closed' ? 'choose' : 'closed'))}
            className="h-11 sm:flex-1"
          >
            Change or cancel
            <ChevronDown className={cn('size-4 transition-transform motion-reduce:transition-none', panel !== 'closed' && 'rotate-180')} aria-hidden="true" />
          </Button>
        </div>

        <div id={panelId} hidden={panel === 'closed'} className="space-y-4 rounded-lg border border-border bg-surface-muted p-4">
          {panel === 'choose' ? (
            <>
              <p className="text-sm text-foreground">What would you like to do?</p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button type="button" variant="outline" size="lg" onClick={onChange} className="h-11 bg-card sm:flex-1">
                  Pick a different time
                </Button>
                <Button type="button" variant="outline" size="lg" onClick={() => setPanel('sure')} className="h-11 bg-card sm:flex-1">
                  Cancel this call
                </Button>
              </div>
            </>
          ) : null}

          {panel === 'sure' ? (
            <>
              <p ref={askRef} tabIndex={-1} className="rounded-sm text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
                Cancel your call on {booking.label}? You can book another time afterwards.
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button type="button" variant="destructive" size="lg" disabled={busy} aria-busy={busy} onClick={onCancel} className="h-11 sm:flex-1">
                  {busy ? <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" /> : null}
                  {busy ? 'Cancelling' : 'Yes, cancel the call'}
                </Button>
                <Button type="button" variant="outline" size="lg" disabled={busy} onClick={close} className="h-11 bg-card sm:flex-1">
                  Keep my call
                </Button>
              </div>
            </>
          ) : null}

          {problem ? (
            <p role="alert" className="flex items-start gap-2 text-sm text-foreground">
              <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
              <span>{problem}</span>
            </p>
          ) : null}
        </div>
      </section>
    </div>
  )
}

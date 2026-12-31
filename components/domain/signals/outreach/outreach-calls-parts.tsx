'use client'

/**
 * The small parts of the Calls view: a call's chip on the calendar, the row of controls above the calendar (the period, "Show cancelled", Month | Week | Day), the one quiet line about
 * the office hours, and the notices (nothing booked yet, a refresh that failed). The chip is the same density as the Social calendar's.
 */
import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight, Loader2, TriangleAlert } from 'lucide-react'
import type { EventContentArg } from '@fullcalendar/core'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { statusBadgeVariants } from '@/components/ui/status-badge'
import { SegmentedControl } from '@/components/domain/crm/social/social-filters'
import { cn } from '@/lib/utils'
import {
  BOOKING_LINE, CALLS_VIEW_LABEL, CALLS_VIEWS, DEFAULT_OFFICE_NOTE, HR_OFFICE_HOURS_HREF, officeSentence, type CallEventProps, type CallsView,
} from '@/lib/signals/outreach-calls-model'
import type { CallsData } from '@/services/signals/outreach-calls'

/** The look of a chip: a booked call is the primary tone, a cancelled one is the muted grey with its words struck through. Same classes as the Social calendar's chips. */
export function chipLook(status: CallEventProps['status']): string {
  return status === 'cancelled'
    ? cn(statusBadgeVariants({ variant: 'inactive' }), 'hover:brightness-95')
    : cn(statusBadgeVariants({ variant: 'primary' }), 'hover:brightness-95')
}

/**
 * One call on the grid: the time, the name and, when there is room, the company. A call is 15 minutes and so one line tall, in the month and in the week alike. The words come from
 * the event (lib/signals/outreach-calls-model.ts), so the chip and its accessible name never disagree.
 *
 * The focusable element is FullCalendar's own event box around this chip. It is named when it first appears (outreach-calls-grid.tsx), and again here whenever the call changes in place
 * (a call that was cancelled while it stays on screen): FullCalendar does not draw the box again for that, only this content.
 */
export function CallChip({ arg }: { arg: EventContentArg }) {
  const props = arg.event.extendedProps as CallEventProps
  const cancelled = props.status === 'cancelled'
  const week = arg.view.type.startsWith('timeGrid')
  const chip = useRef<HTMLDivElement>(null)
  const { ariaLabel, tooltip, callId } = props
  useEffect(() => {
    const box = chip.current?.closest('.fc-event')
    if (!box) return
    box.setAttribute('aria-label', ariaLabel)
    box.setAttribute('title', tooltip)
    box.setAttribute('role', 'button')
    box.setAttribute('data-outreach-call-id', String(callId))
  }, [ariaLabel, tooltip, callId])
  return (
    <div ref={chip} className={cn(chipLook(props.status), '@container flex w-full min-w-0 items-center gap-1.5 rounded-md px-1.5 py-0 text-xs font-normal transition-[filter,background-color] duration-150', week ? 'h-full' : 'h-6')}>
      <span className={cn('shrink-0 tabular-nums', cancelled && 'line-through')}>{props.time}</span>
      <span className={cn('min-w-0 truncate font-medium', cancelled && 'line-through')}>{props.name}</span>
      {props.company && <span className={cn('hidden min-w-0 flex-1 truncate opacity-80 @[11rem]:inline', cancelled && 'line-through')}>{props.company}</span>}
    </div>
  )
}

/** Back, Today, forward, and the name of the period on screen. The previous and next buttons say what they step by. */
export function CallsPeriodNav({ view, label, busy, onStep, onToday }: { view: CallsView; label: string; busy: boolean; onStep: (direction: -1 | 1) => void; onToday: () => void }) {
  return (
    <div className="flex items-center gap-1.5">
      <Button type="button" variant="outline" size="icon-lg" className="max-sm:size-11" aria-label={`Previous ${view}`} onClick={() => onStep(-1)}><ChevronLeft className="size-4" /></Button>
      <Button type="button" variant="outline" size="lg" className="max-sm:h-11" onClick={onToday}>Today</Button>
      <Button type="button" variant="outline" size="icon-lg" className="max-sm:size-11" aria-label={`Next ${view}`} onClick={() => onStep(1)}><ChevronRight className="size-4" /></Button>
      <h2 className="ml-2 min-w-0 text-base font-semibold text-foreground sm:text-lg">{label}</h2>
      {busy && <Loader2 className="size-4 animate-spin text-muted-foreground motion-reduce:animate-none" aria-label="Updating" />}
    </div>
  )
}

/** The row of controls above the calendar: the period on the left, "Show cancelled" and the size of the calendar on the right. */
export function CallsToolbar({ view, onView, phone, label, busy, onStep, onToday, showCancelled, onShowCancelled, cancelledCount }: {
  view: CallsView
  onView: (view: CallsView) => void
  /** On a phone the calendar is always the day view, so the switch is left out. */
  phone: boolean
  label: string
  busy: boolean
  onStep: (direction: -1 | 1) => void
  onToday: () => void
  showCancelled: boolean
  onShowCancelled: (next: boolean) => void
  /** How many cancelled calls the loaded period holds, so the toggle says what it would reveal. */
  cancelledCount: number
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <CallsPeriodNav view={view} label={label} busy={busy} onStep={onStep} onToday={onToday} />
      <div className="ml-auto flex flex-wrap items-center gap-3">
        <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 text-sm text-foreground max-sm:min-h-11">
          <Switch size="sm" checked={showCancelled} onChange={(event) => onShowCancelled(event.target.checked)} />
          <span>Show cancelled{cancelledCount > 0 && <span className="ml-1 text-muted-foreground">({cancelledCount})</span>}</span>
        </label>
        {!phone && (
          <SegmentedControl
            label="Calendar size"
            value={view}
            onChange={onView}
            options={CALLS_VIEWS.map((value) => ({ value, label: CALLS_VIEW_LABEL[value] }))}
          />
        )}
      </div>
    </div>
  )
}

/** The one quiet line above the calendar: when calls can be booked, and where that is changed. When HR holds no hours it says so plainly. */
export function OfficeLine({ data }: { data: CallsData }) {
  return (
    <p data-calls-office className="text-sm text-muted-foreground">
      {officeSentence(data)}{' '}
      {data.office.source === 'default' && <>{DEFAULT_OFFICE_NOTE}{' '}</>}
      <Link href={HR_OFFICE_HOURS_HREF} className="font-medium text-foreground underline underline-offset-2 hover:no-underline">Change in HR</Link>
    </p>
  )
}

/** Nothing is booked in the period: what will appear here, and how the button gets into an e-mail. */
export function NoCalls() {
  return (
    <div role="status" data-calls-empty className="space-y-1 rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm">
      <p className="font-medium text-foreground">No calls yet. When someone books from your e-mail, it appears here.</p>
      <p className="text-muted-foreground">
        To add the button, write <code className="rounded bg-muted px-1 text-foreground">{BOOKING_LINE}</code> on its own line in a message.
      </p>
    </div>
  )
}

/** Calls exist in the period, but every one is cancelled and the toggle is off. */
export function OnlyCancelled({ count }: { count: number }) {
  return (
    <p role="status" data-calls-empty className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-foreground">
      No booked calls in this period. {count === 1 ? '1 cancelled call is' : `${count} cancelled calls are`} hidden: turn on Show cancelled to see {count === 1 ? 'it' : 'them'}.
    </p>
  )
}

/** The calendar could not be refreshed. What was on screen stays, so this is a strip, not a screen. */
export function CallsRefreshProblem({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
      <span className="flex items-center gap-2"><TriangleAlert className="size-4 shrink-0" aria-hidden="true" />{message}</span>
      <Button type="button" size="sm" variant="outline" className="max-sm:h-10" onClick={onRetry}>Retry</Button>
    </div>
  )
}

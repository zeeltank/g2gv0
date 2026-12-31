'use client'

/**
 * The calls calendar: FullCalendar for the month, the week and the day, the same library and the same pattern as the Social posts calendar and the Task Management calendar (the view
 * owns the view and the date, `headerToolbar` is off, `changeView` / `gotoDate` run in a microtask).
 *
 * The grid runs in `timeZone: 'UTC'` on purpose, and every call is handed to it as the organisation's own wall clock (lib/signals/outreach-calls-model.ts): the office hours are the
 * organisation's wall clock too, so the calls, the shaded hours outside the office and the "now" line all agree whatever zone the computer is in.
 *
 * Calls are not dragged and empty places are not clicked: the visitor books, the staff do not create calls here. This component only draws and reports a click on a call.
 */
import { useCallback, useEffect, useMemo, useRef, type RefObject } from 'react'
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/daygrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import interactionPlugin from '@fullcalendar/interaction'
import type { DayCellContentArg, DayHeaderContentArg, EventClickArg, EventMountArg } from '@fullcalendar/core'
import { useRefitOnResize } from '@/components/domain/crm/social/social-workspace-browser'
import { cn } from '@/lib/utils'
import {
  businessHoursInput, columnHead, dateToDay, nowOnWall, periodLabel, slotRange, toCalendarEvents, type CallEventProps, type CallsView,
} from '@/lib/signals/outreach-calls-model'
import type { CallsOffice, OutreachCall } from '@/services/signals/outreach-calls'
import { CallChip } from './outreach-calls-parts'
import './outreach-calls.css'

const FC_VIEW: Record<CallsView, string> = { month: 'dayGridMonth', week: 'timeGridWeek', day: 'timeGridDay' }
/** The week and day grids scroll inside this height (a 9-hour office in 15-minute slots would otherwise be a very long page). */
const GRID_HEIGHT = 680

interface Props {
  view: CallsView
  /** `YYYY-MM-DD`, the day the grid is on. */
  anchor: string
  calls: readonly OutreachCall[]
  office: CallsOffice
  /** The organisation's time zone, or null while it is not known. */
  timezone: string | null
  showCancelled: boolean
  /** A call was clicked (or reached with the keyboard). `opener` is the chip, so focus can return to it. */
  onOpenCall: (call: OutreachCall, opener: Element | null) => void
  /** The element that gets focus when the details panel closes and the chip it came from is gone. */
  regionRef?: RefObject<HTMLDivElement | null>
}

export function CallsGrid({ view, anchor, calls, office, timezone, showCancelled, onOpenCall, regionRef }: Props) {
  const calendarRef = useRef<FullCalendar>(null)
  const ownRef = useRef<HTMLDivElement>(null)
  const wrapperRef = regionRef ?? ownRef
  // The side panel of the app shell opening or closing resizes this box without resizing the window, which is all FullCalendar listens to: ask it to re-fit.
  useRefitOnResize(wrapperRef, () => calendarRef.current?.getApi().updateSize())

  // The view owns the view and the date, so this is one-way. Deferred past the commit: @fullcalendar/react calls flushSync inside changeView / gotoDate, which must not run inside a
  // React lifecycle (it tore the whole calendar down on the Task calendar).
  useEffect(() => {
    queueMicrotask(() => {
      const calendarApi = calendarRef.current?.getApi()
      if (!calendarApi) return
      calendarApi.changeView(FC_VIEW[view])
      calendarApi.gotoDate(anchor)
    })
  }, [view, anchor])

  const events = useMemo(() => toCalendarEvents(calls, timezone, showCancelled), [calls, timezone, showCancelled])
  const hours = useMemo(() => slotRange(office, calls, timezone), [office, calls, timezone])
  const businessHours = useMemo(() => businessHoursInput(office), [office])
  const getNow = useCallback(() => nowOnWall(new Date(), timezone), [timezone])
  const byId = useMemo(() => new Map(calls.map((call) => [call.id, call])), [calls])

  const handleEventClick = (arg: EventClickArg) => {
    arg.jsEvent.preventDefault()
    const call = byId.get((arg.event.extendedProps as CallEventProps).callId)
    if (call) onOpenCall(call, arg.el)
  }

  const decorate = (arg: EventMountArg) => {
    const props = arg.event.extendedProps as CallEventProps
    arg.el.setAttribute('title', props.tooltip)
    arg.el.setAttribute('aria-label', props.ariaLabel)
    arg.el.setAttribute('role', 'button')
    arg.el.setAttribute('data-outreach-call-id', String(props.callId))
  }

  const columnHeader = (arg: DayHeaderContentArg) => {
    const head = columnHead(dateToDay(arg.date))
    return (
      <span className="flex flex-col items-center gap-0.5 py-1">
        <span className="text-xs font-medium text-muted-foreground">{head.weekday}</span>
        <span className={cn('inline-flex size-8 items-center justify-center rounded-full text-base font-semibold', arg.isToday ? 'bg-primary text-primary-foreground' : 'text-foreground')}>{head.date}</span>
      </span>
    )
  }

  const dayCell = (arg: DayCellContentArg) => <>{arg.dayNumberText}</>

  return (
    <div
      ref={wrapperRef}
      tabIndex={-1}
      className={cn('g2g-calls-calendar rounded-xl border border-border bg-card focus:outline-none', view === 'month' && 'pb-1')}
      data-view={view}
      role="region"
      aria-label={`Calls calendar, ${periodLabel(view, anchor)}`}
    >
      <FullCalendar
        ref={calendarRef}
        plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
        initialView={FC_VIEW[view]}
        initialDate={anchor}
        timeZone="UTC"
        now={getNow}
        headerToolbar={false}
        firstDay={1}
        fixedWeekCount
        height={view === 'month' ? 'auto' : GRID_HEIGHT}
        allDaySlot={false}
        slotMinTime={hours.min}
        slotMaxTime={hours.max}
        scrollTime={hours.min}
        slotDuration="00:15:00"
        slotLabelInterval="01:00"
        slotLabelFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
        businessHours={businessHours}
        nowIndicator
        slotEventOverlap={false}
        eventMaxStack={2}
        defaultTimedEventDuration="00:15:00"
        dayMaxEvents={view === 'month' ? 4 : false}
        eventInteractive
        editable={false}
        selectable={false}
        dayHeaderFormat={view === 'month' ? { weekday: 'short' } : undefined}
        dayHeaderContent={view === 'month' ? undefined : columnHeader}
        dayCellContent={dayCell}
        events={events}
        eventClick={handleEventClick}
        eventDidMount={decorate}
        eventContent={(arg) => <CallChip arg={arg} />}
      />
    </div>
  )
}

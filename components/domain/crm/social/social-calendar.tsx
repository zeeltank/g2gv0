'use client'

/**
 * The content calendar: FullCalendar for the month and the week, the same library and the same pattern as the Task Management calendar (the workspace owns the view and the date,
 * `headerToolbar` is off, `changeView` / `gotoDate` run in a microtask). A post is one chip; clicking an empty future day or slot starts a post there; a post that may be moved is dragged.
 *
 * This component only draws and reports. What a click, a drag or a refusal MEANS (the server calls, the optimistic move, the undo) is the workspace's business, so everything here
 * leaves through a callback.
 */
import { useEffect, useMemo, useRef } from 'react'
import { format } from 'date-fns'
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/daygrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import interactionPlugin from '@fullcalendar/interaction'
import type { DayCellContentArg, DayHeaderContentArg, EventClickArg, EventDropArg, EventMountArg } from '@fullcalendar/core'
import type { DateClickArg } from '@fullcalendar/interaction'
import { cn } from '@/lib/utils'
import {
  checkMove, chipAriaLabel, clickTimeForDay, clickTimeForSlot, periodLabel, toCalendarEvents, weekScrollTime, type CalendarView, type SocialEventProps,
} from '@/lib/social/calendar-model'
import type { WorkspaceFilters } from '@/lib/social/workspace-filters'
import type { SocialCalendarItem, SocialViewer } from '@/services/social'
import { SocialCalendarChip } from './social-calendar-chip'
import { useRefitOnResize } from './social-workspace-browser'
import './social-calendar.css'

const FC_VIEW: Record<CalendarView, string> = { month: 'dayGridMonth', week: 'timeGridWeek' }
/** The week grid scrolls inside this height (24 hours of 4.5 rem would be a very long page). */
const WEEK_HEIGHT = 680

export interface MoveRequest {
  postId: number
  to: Date
  via: 'plan' | 'schedule'
}

interface Props {
  view: CalendarView
  anchor: Date
  items: readonly SocialCalendarItem[]
  viewer: SocialViewer
  filters: Pick<WorkspaceFilters, 'platforms' | 'connectorIds'>
  now: Date
  /** The post whose move is being saved. */
  movingId: number | null
  onOpenPost: (postId: number, opener: Element | null) => void
  /** An empty future day or slot was clicked. */
  onCreateAt: (at: Date) => void
  /** Something was refused before it reached the server (a click on the past, a drop in the past, a post that cannot be moved). */
  onRefuse: (message: string) => void
  /** A post was dropped on a new time that passed the checks. The workspace shows it at once and saves it; it puts it back itself when the server says no. */
  onMove: (request: MoveRequest) => void
  /** True while a post is held in the air, so a refresh does not pull the grid from under it. */
  onDragging: (dragging: boolean) => void
}

export function SocialCalendar({ view, anchor, items, viewer, filters, now, movingId, onOpenPost, onCreateAt, onRefuse, onMove, onDragging }: Props) {
  const calendarRef = useRef<FullCalendar>(null)
  const wrapperRef = useRef<HTMLDivElement>(null)
  // The side panel of the app shell opening or closing resizes this box without resizing the window, which is all FullCalendar listens to: ask it to re-fit.
  useRefitOnResize(wrapperRef, () => calendarRef.current?.getApi().updateSize())

  // The workspace owns the view and the date, so this is one-way. Deferred past the commit: @fullcalendar/react calls flushSync inside changeView / gotoDate, which must not run
  // inside a React lifecycle (it tore the whole calendar down on the Task calendar).
  useEffect(() => {
    queueMicrotask(() => {
      const api = calendarRef.current?.getApi()
      if (!api) return
      api.changeView(FC_VIEW[view])
      api.gotoDate(anchor)
    })
  }, [view, anchor])

  const events = useMemo(
    () => toCalendarEvents(items, { viewer, filters, movingId }),
    [items, viewer, filters, movingId],
  )

  const handleDateClick = (arg: DateClickArg) => {
    const at = arg.view.type === 'dayGridMonth' ? clickTimeForDay(arg.date, now) : clickTimeForSlot(arg.date, now)
    if (!at) {
      onRefuse('That time has passed. Pick a later one.')
      return
    }
    onCreateAt(at)
  }

  const handleEventClick = (arg: EventClickArg) => {
    arg.jsEvent.preventDefault()
    onOpenPost((arg.event.extendedProps as SocialEventProps).postId, arg.el)
  }

  const handleEventDrop = (arg: EventDropArg) => {
    const props = arg.event.extendedProps as SocialEventProps
    const start = arg.event.start
    const check = checkMove(start, now)
    if (!check.ok) {
      arg.revert()
      onRefuse(check.message)
      return
    }
    if (!props.drag.allowed || !props.drag.via || !start) {
      arg.revert()
      onRefuse(props.drag.reason ?? 'This post cannot be moved.')
      return
    }
    // The workspace shows the move straight away (its items change, so the grid redraws at the new time) and puts the post back if the server refuses.
    // FullCalendar's own revert is NOT used after this point: it would restore a snapshot of events that the grid has already replaced.
    onMove({ postId: props.postId, to: start, via: props.drag.via })
  }

  const decorate = (arg: EventMountArg) => {
    const props = arg.event.extendedProps as SocialEventProps
    arg.el.setAttribute('title', props.tooltip)
    arg.el.setAttribute('aria-label', chipAriaLabel(props.tooltip))
    arg.el.setAttribute('role', 'button')
    arg.el.setAttribute('data-social-post-id', String(props.postId))
  }

  const weekHeader = (arg: DayHeaderContentArg) => (
    <span className="flex flex-col items-center gap-0.5 py-1">
      <span className="text-xs font-medium text-muted-foreground">{format(arg.date, 'EEE')}</span>
      <span className={cn('inline-flex size-8 items-center justify-center rounded-full text-base font-semibold', arg.isToday ? 'bg-primary text-primary-foreground' : 'text-foreground')}>{format(arg.date, 'd')}</span>
    </span>
  )

  const dayCell = (arg: DayCellContentArg) => <>{arg.dayNumberText}</>

  return (
    <div ref={wrapperRef} className={cn('g2g-social-calendar rounded-xl border border-border bg-card', view === 'month' ? 'pb-1' : '')} data-view={view} role="region" aria-label={`Content calendar, ${periodLabel(view, anchor)}`}>
      <FullCalendar
        ref={calendarRef}
        plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
        initialView={FC_VIEW[view]}
        initialDate={anchor}
        headerToolbar={false}
        firstDay={1}
        fixedWeekCount
        height={view === 'month' ? 'auto' : WEEK_HEIGHT}
        allDaySlot={false}
        scrollTime={weekScrollTime(items)}
        nowIndicator
        slotDuration="00:30:00"
        slotLabelInterval="01:00"
        snapDuration="00:15:00"
        slotEventOverlap={false}
        eventMaxStack={2}
        defaultTimedEventDuration="01:00"
        dayMaxEvents={view === 'month' ? 3 : false}
        eventInteractive
        eventDurationEditable={false}
        longPressDelay={400}
        dayHeaderFormat={view === 'month' ? { weekday: 'short' } : undefined}
        dayHeaderContent={view === 'week' ? weekHeader : undefined}
        dayCellContent={dayCell}
        dayCellClassNames={(arg) => (arg.isPast ? ['g2g-social-day--past'] : [])}
        slotLaneClassNames={(arg) => [arg.date && arg.date.getTime() <= now.getTime() ? 'g2g-social-slot--past' : 'g2g-social-slot--future']}
        events={events}
        dateClick={handleDateClick}
        eventClick={handleEventClick}
        eventDrop={handleEventDrop}
        eventDragStart={() => onDragging(true)}
        eventDragStop={() => onDragging(false)}
        eventDidMount={decorate}
        eventContent={(arg) => <SocialCalendarChip arg={arg} />}
      />
    </div>
  )
}

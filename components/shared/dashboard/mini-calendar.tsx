'use client'

import * as React from 'react'
import { AlertCircle, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { cn } from '@/lib/utils'
import { RowShell } from './row-shell'
import {
  agendaFor, eventsByDay, formatDay, formatDayLong, parseDay, toIsoDay, type CalendarEvent,
} from './calendar-days'

export interface CalendarKind {
  icon: LucideIcon
}

export interface MiniCalendarProps {
  events: CalendarEvent[]
  /** The month on screen (any day in it). */
  month: Date
  onMonthChange: (month: Date) => void
  selected: Date | undefined
  onSelect: (day: Date | undefined) => void
  today: Date
  /** One entry per kind of event: its icon. A kind that is not listed is drawn without one. */
  kinds: Record<string, CalendarKind>
  onOpenEvent: (event: CalendarEvent) => void
  /** How many days "coming up" looks ahead. */
  agendaDays?: number
  /** Offered when there is nothing to show (for example Launch an assessment). */
  emptyAction?: { label: string; onSelect: () => void }
  className?: string
}

/** A dot under a day that has something on it; a square dot when something that day is overdue. The dot takes the day's own text colour, so it stays visible on a selected day. */
const DOT = [
  '[&>button]:relative',
  '[&>button]:after:absolute [&>button]:after:bottom-1 [&>button]:after:left-1/2 [&>button]:after:size-1 [&>button]:after:-translate-x-1/2',
  '[&>button]:after:rounded-full [&>button]:after:bg-current',
].join(' ')
const DOT_OVERDUE = '[&>button]:after:size-1.5 [&>button]:after:rounded-[1px]'

/**
 * A small month calendar with a dot on every day that has something on it, and a list underneath that says what. The list is the part people use: pick a day to see
 * its events, or leave it alone to see what is overdue and what is coming in the next two weeks. Every event opens the screen that deals with it.
 */
export function MiniCalendar({
  events, month, onMonthChange, selected, onSelect, today, kinds, onOpenEvent, agendaDays = 14, emptyAction, className,
}: MiniCalendarProps) {
  const byDay = React.useMemo(() => eventsByDay(events), [events])

  const { withEvents, overdue } = React.useMemo(() => {
    const withEvents: Date[] = []
    const overdue: Date[] = []
    for (const [iso, list] of byDay) {
      const day = parseDay(iso)
      if (!day) continue
      withEvents.push(day)
      if (list.some((e) => e.overdue)) overdue.push(day)
    }
    return { withEvents, overdue }
  }, [byDay])

  const agenda = React.useMemo(
    () => agendaFor({ events, selected, month, today, days: agendaDays }),
    [events, selected, month, today, agendaDays],
  )

  /** What a screen reader hears for a day button: the date, then what is on it. */
  const dayLabel = (date: Date) => {
    const list = byDay.get(toIsoDay(date)) ?? []
    if (list.length === 0) return formatDayLong(date)
    const items = list.reduce((sum, e) => sum + e.count, 0)
    return `${formatDayLong(date)}, ${items} ${items === 1 ? 'item' : 'items'} scheduled${list.some((e) => e.overdue) ? ', some overdue' : ''}`
  }

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      <Calendar
        mode="single"
        month={month}
        onMonthChange={onMonthChange}
        selected={selected}
        onSelect={onSelect}
        weekStartsOn={1}
        showOutsideDays
        className="p-0"
        classNames={{
          root: 'w-full',
          // `relative` is load-bearing: the shared Calendar anchors its absolutely positioned previous / next arrows to this element (see components/ui/calendar.tsx). Overriding
          // `months` without it sent both arrows to the corners of the whole page, under the app's own header, where they could not be clicked.
          months: 'relative flex w-full flex-col gap-4',
          month: 'w-full space-y-2',
          weekdays: 'flex justify-between',
          week: 'mt-1 flex w-full justify-between',
          // The shared Calendar fades a day outside the month to 50% opacity, which fails the 4.5 : 1 text contrast rule (axe: color-contrast, serious). Keep the muted text colour
          // and drop the fade, so a day of the next or previous month is still plainly "not this month" by colour, and still readable. An event on such a day keeps its dot.
          outside: '[&>button]:text-muted-foreground',
        }}
        modifiers={{ hasEvents: withEvents, overdue }}
        modifiersClassNames={{ hasEvents: DOT, overdue: DOT_OVERDUE }}
        labels={{ labelDayButton: (date: Date) => dayLabel(date) }}
      />

      <div className="flex flex-col gap-2 border-t border-border pt-3">
        <h3 className="text-xs text-muted-foreground">{agenda.heading}</h3>

        {agenda.entries.length === 0 ? (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-muted-foreground">Nothing scheduled</p>
            {emptyAction && <Button variant="outline" size="sm" onClick={emptyAction.onSelect}>{emptyAction.label}</Button>}
          </div>
        ) : (
          <ul aria-label={agenda.heading} className="-mx-3 flex flex-col">
            {agenda.entries.map((event) => {
              const Icon = kinds[event.kind]?.icon
              const day = parseDay(event.date)
              const dayText = day ? formatDay(day) : event.date
              return (
                <li key={`${event.date}-${event.kind}-${event.label}`} data-event={event.kind}>
                  <RowShell
                    onSelect={() => onOpenEvent(event)}
                    ariaLabel={`${event.label}${event.overdue ? ', overdue' : ''}, ${dayText}`}
                    className="flex items-start gap-3"
                  >
                    {Icon && <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-sm text-foreground">{event.label}</span>
                      {(event.overdue || agenda.showDate) && (
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          {event.overdue && <AlertCircle aria-hidden="true" className="size-3 text-destructive" />}
                          {event.overdue ? `Overdue · ${dayText}` : dayText}
                        </span>
                      )}
                    </span>
                  </RowShell>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}

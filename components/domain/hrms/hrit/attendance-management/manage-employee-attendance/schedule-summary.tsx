'use client'

import { AlertTriangle, Info } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import {
  categoryLabel,
  hasWorkingDay,
  shiftPaint,
  summariseWeek,
  weekDifferences,
  WEEKDAY_SHORT,
  type PersonSchedule,
} from '@/lib/hrms/shift-schedule'
import { WeekStrip } from './week-strip'

/**
 * What a person is on, in one block: the shift (or "Own hours", or "Not set"), the week as a strip, the
 * hours as a line, and, when their hours no longer match their shift, which days differ.
 *
 * The Directory drawer, the Schedules tab's person sheet and My Office Hours all draw this, so one
 * person reads the same in all three. It states a fact and offers one action; it never explains the
 * system.
 */
export function ScheduleSummary({
  schedule,
  onChange,
  changeLabel = 'Change schedule',
  className,
}: {
  schedule: PersonSchedule
  /** The one action. Omit it where the person may not change their own hours (My Office Hours sends a request instead). */
  onChange?: () => void
  changeLabel?: string
  className?: string
}) {
  const unset = schedule.kind === 'unset' || !hasWorkingDay(schedule.week)
  const differences = schedule.drift && schedule.driftDetail ? weekDifferences(schedule.driftDetail.shift_week, schedule.driftDetail.own_week) : []

  return (
    <div className={cn('flex flex-col gap-3 rounded-lg border border-border p-3', className)}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-medium text-foreground">
            {schedule.kind === 'shift' && (
              <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: shiftPaint(schedule.color) }} aria-hidden="true" />
            )}
            <span className="truncate">
              {schedule.kind === 'shift' ? schedule.shiftName ?? 'On a shift' : unset ? 'Schedule not set' : 'Own hours'}
            </span>
            {schedule.kind === 'shift' && schedule.category && (
              <span className="text-xs font-normal text-muted-foreground">{categoryLabel(schedule.category)}</span>
            )}
          </p>
          {!unset && (
            <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
              {summariseWeek(schedule.week)}
            </p>
          )}
          {schedule.since && <p className="mt-0.5 text-xs text-muted-foreground">Since {schedule.since.slice(0, 10)}</p>}
        </div>
        {!unset && <WeekStrip week={schedule.week} color={schedule.color} />}
      </div>

      {differences.length > 0 && (
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={`Hours differ from the shift on ${differences.length} ${differences.length === 1 ? 'day' : 'days'}. Show which`}
              className="inline-flex w-fit items-center gap-1.5 rounded-md border border-border bg-muted px-2 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <AlertTriangle className="size-3.5 shrink-0 text-warning" aria-hidden="true" />
              Hours differ
              <Info className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72 p-3">
            <p className="text-xs font-medium text-foreground">Hours differ from the shift</p>
            <ul className="mt-2 flex flex-col gap-1 text-xs text-muted-foreground">
              {differences.map((entry) => (
                <li key={entry.weekday} className="flex items-baseline justify-between gap-3">
                  <span className="font-medium text-foreground">{WEEKDAY_SHORT[entry.weekday]}</span>
                  <span className="tabular-nums">
                    {entry.own} <span aria-hidden="true">·</span> shift {entry.shift}
                  </span>
                </li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      )}

      {onChange && (
        <div>
          <Button type="button" variant="outline" size="sm" onClick={onChange}>
            {changeLabel}
          </Button>
        </div>
      )}
    </div>
  )
}

'use client'

import * as React from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import {
  WEEKDAYS,
  WEEKDAY_LABEL,
  applyPattern,
  currentPattern,
  dayMinutes,
  formatDuration,
  isOvernight,
  normaliseWeek,
  setDay,
  weeklyMinutes,
  type QuickPattern,
} from '@/lib/hrms/shift-schedule'
import type { ShiftDay, Weekday } from '@/services/organization/shifts'

const PATTERNS: ReadonlyArray<{ id: QuickPattern; label: string; help: string }> = [
  { id: 'mon-fri', label: 'Mon–Fri', help: 'Five days, Monday to Friday' },
  { id: 'mon-sat', label: 'Mon–Sat', help: 'Add Saturday to the working days' },
  { id: 'half-saturday', label: 'Half-day Saturday', help: 'Saturday works half of the first day' },
  { id: 'copy-first', label: 'Same hours every day', help: 'Give every working day the first day’s hours' },
]

/**
 * The seven days of a week, one row each: on or off, a start, an end.
 *
 * Per day because the hours ARE per day: on the real data a Saturday that finishes at 14:00 next to a
 * Monday that finishes at 18:00 is the common case, not the exception. The four buttons above are the
 * shapes people ask for most; none of them invents hours, they reuse the first working day's.
 *
 * Native time inputs on purpose. The dropdown time picker is two listboxes portalled out of the
 * editor, which cannot be scrolled or typed in inside a sheet; a time input works in a sheet, on a phone
 * and from the keyboard.
 */
export function WeekEditor({
  week,
  onChange,
  breakMinutes = 0,
  disabled,
  errors,
  hints,
  idPrefix,
}: {
  week: ReadonlyArray<ShiftDay>
  onChange: (next: ShiftDay[]) => void
  /** Taken off each day's length when it is shown. */
  breakMinutes?: number
  disabled?: boolean
  /** Why a day cannot be saved, by weekday. */
  errors?: Partial<Record<Weekday, string>>
  /** Hints for a day, by weekday: a dot on the row, the sentence is in the list below the editor. */
  hints?: Record<string, string[]>
  idPrefix: string
}) {
  const days = React.useMemo(() => normaliseWeek(week), [week])
  const pattern = currentPattern(days)
  const total = weeklyMinutes(days, breakMinutes)

  return (
    <div className="flex flex-col gap-2.5">
      <div role="group" aria-label="Quick patterns" className="flex flex-wrap gap-1.5">
        {PATTERNS.map((entry) => {
          const on = entry.id === pattern
          return (
            <Button
              key={entry.id}
              type="button"
              size="sm"
              variant={on ? 'secondary' : 'outline'}
              aria-pressed={entry.id === 'mon-fri' || entry.id === 'mon-sat' ? on : undefined}
              title={entry.help}
              disabled={disabled}
              onClick={() => onChange(applyPattern(days, entry.id))}
            >
              {entry.label}
            </Button>
          )
        })}
      </div>

      <div className="overflow-hidden rounded-lg border border-border">
        {WEEKDAYS.map((weekday) => {
          const day = days.find((entry) => entry.weekday === weekday) as ShiftDay
          const error = errors?.[weekday]
          const dayHints = hints?.[weekday]
          const overnight = day.is_working && isOvernight(day.in_time, day.out_time)
          const id = `${idPrefix}-${weekday}`

          return (
            <div
              key={weekday}
              className={cn(
                'flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-3 py-2 last:border-b-0',
                !day.is_working && 'bg-muted/40',
              )}
            >
              <label htmlFor={`${id}-on`} className="flex w-32 shrink-0 cursor-pointer items-center gap-2.5 text-sm font-medium text-foreground">
                <Switch
                  id={`${id}-on`}
                  size="sm"
                  className="shrink-0"
                  checked={day.is_working}
                  disabled={disabled}
                  onChange={(event) => onChange(setDay(days, weekday, { is_working: event.target.checked }))}
                />
                <span className={cn(!day.is_working && 'text-muted-foreground')}>{WEEKDAY_LABEL[weekday]}</span>
              </label>

              {day.is_working ? (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Input
                    type="time"
                    size="sm"
                    aria-label={`${WEEKDAY_LABEL[weekday]} start`}
                    aria-invalid={error ? true : undefined}
                    className="w-[6.5rem]"
                    value={day.in_time ?? ''}
                    disabled={disabled}
                    onChange={(event) => onChange(setDay(days, weekday, { in_time: event.target.value || null }))}
                  />
                  <span className="text-xs text-muted-foreground" aria-hidden="true">to</span>
                  <Input
                    type="time"
                    size="sm"
                    aria-label={`${WEEKDAY_LABEL[weekday]} end`}
                    aria-invalid={error ? true : undefined}
                    className="w-[6.5rem]"
                    value={day.out_time ?? ''}
                    disabled={disabled}
                    onChange={(event) => onChange(setDay(days, weekday, { out_time: event.target.value || null }))}
                  />
                  <span className="min-w-[3.25rem] text-xs tabular-nums text-muted-foreground">
                    {day.in_time && day.out_time ? formatDuration(dayMinutes(day, breakMinutes)) : ''}
                  </span>
                  {overnight && <span className="text-xs text-muted-foreground">ends next day</span>}
                </div>
              ) : (
                <span className="text-xs text-muted-foreground">Off</span>
              )}

              {dayHints && dayHints.length > 0 && (
                <span
                  className="ml-auto size-2 shrink-0 rounded-full bg-warning"
                  title={dayHints.join(' ')}
                  role="img"
                  aria-label={`${dayHints.length} ${dayHints.length === 1 ? 'hint' : 'hints'} for ${WEEKDAY_LABEL[weekday]}`}
                />
              )}

              {error && <p className="basis-full text-xs text-destructive">{error}</p>}
            </div>
          )
        })}
      </div>

      <p className="text-xs tabular-nums text-muted-foreground">
        {total > 0 ? `${formatDuration(total)} a week` : 'No working time yet'}
        {breakMinutes > 0 ? `, after the ${breakMinutes}-minute break each day` : ''}
      </p>
    </div>
  )
}

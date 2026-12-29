'use client'

import { useId } from 'react'
import { CalendarClock, Globe, Send, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { dateForTime, isFarEnough, joinLocal, matchingQuickChoice, minDay, parseLocal, quickChoices, splitLocal, toLocalValue } from '@/lib/social/composer-dates'
import type { SendMode } from '@/lib/social/composer-state'
import { EASE, FOCUS_RING, TONE_TEXT } from './social-composer-tones'
import { formatWhen, zoneLabel } from './social-platform'

export interface SchedulePickerProps {
  /** An administrator who sends it chooses now or a time; a writer (or an administrator who may not approve their own post) only suggests a date. */
  canDecide: boolean
  /** Who decides when the person only suggests: "An administrator", or "Another administrator" when a second approver is required. */
  approver?: string
  mode: SendMode
  onModeChange: (mode: SendMode) => void
  /** `YYYY-MM-DDTHH:mm` in the viewer's zone, or ''. */
  whenLocal: string
  onWhenChange: (value: string) => void
  now: Date
  disabled?: boolean
}

const SEGMENTS: { value: SendMode; label: string; Icon: typeof Send }[] = [
  { value: 'schedule', label: 'Schedule for later', Icon: CalendarClock },
  { value: 'now', label: 'Publish now', Icon: Send },
]

/** The "When" step: Publish now or Schedule (an administrator), or a preferred date (a writer). The zone is printed with the time, quick choices are plain buttons. */
export function SocialSchedulePicker({ canDecide, approver = 'An administrator', mode, onModeChange, whenLocal, onWhenChange, now, disabled = false }: SchedulePickerProps) {
  const base = useId()
  const { date, time } = splitLocal(whenLocal)
  const when = parseLocal(whenLocal)
  const past = when !== null && !isFarEnough(whenLocal, now)
  const showTime = !canDecide || mode === 'schedule'
  const activeQuick = matchingQuickChoice(whenLocal, now)
  const readoutId = `${base}-readout`

  return (
    <div className="space-y-4">
      {canDecide && (
        <div role="radiogroup" aria-label="When it goes out" className="inline-flex w-full rounded-lg border border-border bg-muted p-0.5 @md:w-auto">
          {SEGMENTS.map(({ value, label, Icon }) => (
            <label
              key={value}
              className={cn(
                'inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-md px-4 text-sm font-medium md:min-h-9',
                EASE, 'focus-within:ring-3 focus-within:ring-ring/50',
                mode === value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                disabled && 'cursor-not-allowed opacity-50',
              )}
            >
              <input type="radio" name={`${base}-mode`} value={value} checked={mode === value} disabled={disabled} onChange={() => onModeChange(value)} className="sr-only" />
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </label>
          ))}
        </div>
      )}

      {canDecide && mode === 'now' && (
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <Send className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          It goes out as soon as you press Publish now. You are asked to confirm first.
        </p>
      )}

      {showTime && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5">
              <Label htmlFor={`${base}-date`} className="text-xs text-muted-foreground">{canDecide ? 'Date' : 'Preferred date (optional)'}</Label>
              <Input
                id={`${base}-date`} type="date" min={minDay(now)} value={date} disabled={disabled}
                aria-invalid={past || undefined} aria-describedby={readoutId}
                onChange={(event) => onWhenChange(event.target.value ? joinLocal(event.target.value, time) : '')}
                className="h-11 w-44 md:h-9"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${base}-time`} className="text-xs text-muted-foreground">Time</Label>
              <Input
                id={`${base}-time`} type="time" step={300} value={time} disabled={disabled}
                aria-invalid={past || undefined} aria-describedby={readoutId}
                onChange={(event) => onWhenChange(joinLocal(date || dateForTime(event.target.value, now), event.target.value))}
                className="h-11 w-36 md:h-9"
              />
            </div>
            {whenLocal !== '' && (
              <Button type="button" variant="ghost" className="h-11 md:h-9" disabled={disabled} onClick={() => onWhenChange('')}>Clear</Button>
            )}
          </div>

          <div className="flex flex-wrap gap-2" role="group" aria-label="Quick choices">
            {quickChoices(now).map((choice) => (
              <Button
                key={choice.id} type="button" variant="outline" className="h-11 md:h-8" disabled={disabled}
                aria-pressed={activeQuick === choice.id} onClick={() => onWhenChange(toLocalValue(choice.date))}
              >
                {choice.label}
              </Button>
            ))}
          </div>

          <div id={readoutId} aria-live="polite" className="space-y-1 text-sm">
            {when === null ? (
              <p className="text-muted-foreground">{canDecide ? 'Choose a date and a time, or use a quick choice.' : `No date chosen. ${approver} will pick the time.`}</p>
            ) : past ? (
              <p className={cn('flex items-start gap-2', TONE_TEXT.error)}>
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{formatWhen(when, { zone: true, year: true })} {when.getTime() <= now.getTime() ? 'has already passed.' : 'is too close to now.'} {canDecide ? 'Choose a time in the future.' : 'Choose a date in the future, or clear it.'}</span>
              </p>
            ) : (
              <p className="flex items-start gap-2 font-medium text-foreground">
                <CalendarClock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>{formatWhen(when, { zone: true, year: true })}</span>
              </p>
            )}
            <p className="flex items-start gap-2 text-xs text-muted-foreground">
              <Globe className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span>Times are in your time zone: {zoneLabel(when ?? now)}.</span>
            </p>
            {!canDecide && <p className="text-xs text-muted-foreground">{approver} confirms the date before it goes out.</p>}
          </div>
        </div>
      )}
    </div>
  )
}

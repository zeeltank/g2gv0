'use client'

/**
 * "On a schedule": how often, on which days, at what time, from when to when, and in which time zone. Then, directly under it and always, the next five times it will run.
 *
 * ── WHAT IS DRAWN ───────────────────────────────────────────────────────────
 *
 * Only the fields the chosen frequency has (`fieldsFor`): the server refuses a field that does not belong, so the form never has one. Weekdays are seven buttons, days of the
 * month a grid of buttons plus "last day", "the first Monday" a position and a weekday; a time is an hour and a minute on a 24-hour clock, so "09:00" is never ambiguous and a
 * wrong time cannot be typed. Every choice made for another frequency is still remembered (`changeFrequency`), so changing your mind loses nothing.
 *
 * ── WHAT IS NOT DONE HERE ───────────────────────────────────────────────────
 *
 * Nobody works out WHEN the workflow will run in this browser: the organisation's zone, daylight saving and months of different lengths are the server's calculator's business,
 * and a browser that did its own sums would one day disagree with the clock that runs the workflow. "This will run at:" is the server's list, word for word.
 */
import { Check } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { ids, keys } from '@/lib/automation/builder/errors'
import { zoneLabel } from '@/lib/automation/builder/labels'
import {
  changeFrequency, changeMonthlyMode, fieldsFor, FREQUENCIES, INTERVAL_LIMITS, intervalUnit, MAX_RUN_COUNT, MONTH_NAMES, POSITIONS, shortMonthNote, toggleMonthDay, toggleWeekday,
  WEEKDAY_NAME, WEEKDAY_SHORT, WEEKDAYS, type EndMode, type MonthlyMode, type RuleDraft,
} from '@/lib/automation/builder/schedule'
import type { ScheduleFrequency, Weekday } from '@/lib/platform/automations'
import { cn } from '@/lib/utils'
import { CONTROL, Field, FieldGroup, NATIVE_COLOURS, SelectBox } from './fields'
import { useForm } from './form-context'

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'))
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'))
const MONTH_DAYS = Array.from({ length: 31 }, (_, i) => i + 1)

/** A button that is on or off, drawn so that on is not only a colour: filled, with a tick. */
function Toggle({ on, label, onToggle, disabled, children, className }: {
  on: boolean
  label: string
  onToggle: () => void
  disabled?: boolean
  children: React.ReactNode
  className?: string
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className={cn(
        'inline-flex min-h-10 min-w-10 touch-manipulation items-center justify-center gap-1 rounded-lg border px-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-8',
        on ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-background text-foreground hover:bg-muted',
        className,
      )}
    >
      {on && <Check className="size-3.5 flex-none" aria-hidden="true" />}
      {children}
    </button>
  )
}

/** The next five times, from the server, in the organisation's zone. */
export function NextRuns() {
  const { preview, problems, readOnly } = useForm()
  // A field of the rule is wrong (the time, the end...): the times cannot be worked out until it is fixed. The rule as a whole is wrong when it has no time left in the future:
  // the server says so in a sentence of its own, and it is shown here, where the times would be.
  const ruleBroken = Object.keys(problems).some((key) => key.startsWith('trigger.rule.'))
  const ruleSentence = problems[keys.rule]
  const times = preview.data?.next_runs ?? []

  let body: React.ReactNode
  if (preview.blocked) body = <p className="text-sm text-muted-foreground">{preview.blocked}</p>
  else if (preview.data === null && preview.failure) body = <p className="text-sm text-muted-foreground">The times could not be worked out just now. They will appear after your next change.</p>
  else if (preview.data === null) {
    body = (
      <div className="space-y-2" aria-hidden="true">
        <Skeleton className="h-5 w-64 animate-none" />
        <Skeleton className="h-5 w-56 animate-none" />
        <Skeleton className="h-5 w-60 animate-none" />
      </div>
    )
  } else if (ruleBroken) body = <p className="text-sm text-muted-foreground">Fix the schedule above to see when it will run.</p>
  else if (ruleSentence) body = <p className="break-words text-sm text-foreground">{ruleSentence}</p>
  else if (times.length === 0 && readOnly) body = <p className="text-sm text-muted-foreground">There are no coming times to show.</p>
  else if (times.length === 0) body = <p className="text-sm text-foreground">No time was found in the future for this schedule. Check the first date and the end.</p>
  else {
    body = (
      <ol className={cn('space-y-1 transition-opacity', preview.stale && 'opacity-60')}>
        {times.map((t) => <li key={t.utc} className="break-words text-sm text-foreground">{t.label}</li>)}
      </ol>
    )
  }

  return (
    <div id="wfb-next-runs" className="space-y-2 rounded-lg border border-border bg-muted p-4" aria-live="polite" aria-busy={preview.stale}>
      <p className="text-sm font-medium text-foreground">This will run at:</p>
      {body}
    </div>
  )
}

export function ScheduleFields() {
  const { draft, registry, update, problemOf, readOnly } = useForm()
  const rule = draft.trigger.rule
  const f = fieldsFor(rule.freq)
  const limit = rule.freq !== '' && rule.freq !== 'once' ? INTERVAL_LIMITS[rule.freq] : null
  const [hour = '', minute = ''] = rule.time === '' ? [] : rule.time.split(':')
  const zones = registry.zones.includes(rule.tz) ? registry.zones : [rule.tz, ...registry.zones]
  const intervalNumber = Number(rule.interval)

  const setRule = (change: (r: RuleDraft) => RuleDraft) => update((d) => ({ ...d, trigger: { ...d.trigger, rule: change(d.trigger.rule) } }))
  const setTime = (h: string, m: string) => setRule((r) => ({ ...r, time: h === '' && m === '' ? '' : `${h || '09'}:${m || '00'}` }))
  const part = (name: string) => problemOf(keys.rulePart(name))
  const timeDescribedBy = part('time') ? `${ids.rule('time')}-problem` : undefined

  return (
    <div className="space-y-4">
      <Field id={ids.rule('freq')} label="How often?" required problem={part('freq') ?? problemOf(keys.rule)}>
        {(control) => (
          <SelectBox {...control} name="frequency" value={rule.freq} disabled={readOnly} onChange={(e) => setRule((r) => (e.target.value === '' ? { ...r, freq: '' } : changeFrequency(r, e.target.value as ScheduleFrequency)))}>
            {rule.freq === '' && <option value="">Choose how often…</option>}
            {FREQUENCIES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </SelectBox>
        )}
      </Field>

      {f.interval && limit && (
        <Field
          id={ids.rule('interval')}
          label="Repeat every"
          problem={part('interval')}
          hint={rule.freq === 'hourly' ? 'Counted in hours from the first run below.' : intervalNumber > 1 ? 'Counted from the first date below.' : undefined}
        >
          {(control) => (
            <div className="flex items-center gap-2">
              <Input
                {...control}
                name="every"
                type="number"
                inputMode="numeric"
                min={limit.min}
                max={limit.max}
                step={1}
                autoComplete="off"
                disabled={readOnly}
                value={rule.interval}
                onChange={(e) => setRule((r) => ({ ...r, interval: e.target.value }))}
                className={cn(CONTROL, NATIVE_COLOURS, 'w-24')}
              />
              <span className="text-sm text-foreground">{intervalUnit(rule.freq, Number.isFinite(intervalNumber) ? intervalNumber : 1)}</span>
            </div>
          )}
        </Field>
      )}

      {f.weekdays && (
        <FieldGroup id={ids.rule('weekdays')} legend="On these days" problem={part('byweekday')}>
          <div className="flex flex-wrap gap-2">
            {WEEKDAYS.map((day: Weekday) => (
              <Toggle key={day} on={rule.byweekday.includes(day)} label={WEEKDAY_NAME[day]} disabled={readOnly} onToggle={() => setRule((r) => ({ ...r, byweekday: toggleWeekday(r.byweekday, day) }))} className="min-w-14">
                {WEEKDAY_SHORT[day]}
              </Toggle>
            ))}
          </div>
        </FieldGroup>
      )}

      {f.monthly && (
        <div className="space-y-3">
          <FieldGroup id={ids.rule('monthly-mode')} legend="How to pick the days" hideLegend>
            {([['days', 'On certain days of the month'], ['position', 'On a day such as the first Monday']] as Array<[MonthlyMode, string]>).map(([mode, label]) => (
              <label key={mode} className="flex min-h-10 cursor-pointer items-center gap-3 text-sm text-foreground sm:min-h-8">
                <input
                  type="radio"
                  name="monthly-mode"
                  value={mode}
                  checked={rule.monthlyMode === mode}
                  disabled={readOnly}
                  onChange={() => setRule((r) => changeMonthlyMode(r, mode))}
                  className="size-4 flex-none outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                {label}
              </label>
            ))}
          </FieldGroup>
          {rule.monthlyMode === 'days' ? (
            <FieldGroup id={ids.rule('monthdays')} legend="Days of the month" problem={part('bymonthday')} hint={shortMonthNote(rule.monthDays) ?? undefined}>
              <div className="grid grid-cols-7 gap-1.5 sm:max-w-sm">
                {MONTH_DAYS.map((day) => (
                  <Toggle key={day} on={rule.monthDays.includes(day)} label={`Day ${day}`} disabled={readOnly} onToggle={() => setRule((r) => ({ ...r, monthDays: toggleMonthDay(r.monthDays, day) }))} className="min-w-0 px-0">
                    {day}
                  </Toggle>
                ))}
                <Toggle on={rule.monthDays.includes(-1)} label="The last day of the month" disabled={readOnly} onToggle={() => setRule((r) => ({ ...r, monthDays: toggleMonthDay(r.monthDays, -1) }))} className="col-span-3 min-w-0">
                  Last day
                </Toggle>
              </div>
            </FieldGroup>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id={ids.rule('position')} label="Which one in the month?" problem={part('bysetpos')}>
                {(control) => (
                  <SelectBox {...control} name="position" value={rule.position} disabled={readOnly} onChange={(e) => setRule((r) => ({ ...r, position: e.target.value }))}>
                    {rule.position === '' && <option value="">Choose one…</option>}
                    {POSITIONS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                  </SelectBox>
                )}
              </Field>
              <Field id={ids.rule('monthly-weekday')} label="Which day of the week?" problem={part('byweekday')}>
                {(control) => (
                  <SelectBox {...control} name="monthly-weekday" value={rule.monthlyWeekday} disabled={readOnly} onChange={(e) => setRule((r) => ({ ...r, monthlyWeekday: e.target.value as Weekday | '' }))}>
                    {rule.monthlyWeekday === '' && <option value="">Choose a day…</option>}
                    {WEEKDAYS.map((d) => <option key={d} value={d}>{WEEKDAY_NAME[d]}</option>)}
                  </SelectBox>
                )}
              </Field>
            </div>
          )}
        </div>
      )}

      {f.yearly && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={ids.rule('year-month')} label="In which month?" problem={part('month')}>
            {(control) => (
              <SelectBox {...control} name="year-month" value={rule.yearMonth} disabled={readOnly} onChange={(e) => setRule((r) => ({ ...r, yearMonth: e.target.value }))}>
                {rule.yearMonth === '' && <option value="">Choose a month…</option>}
                {MONTH_NAMES.map((name, i) => <option key={name} value={String(i + 1)}>{name}</option>)}
              </SelectBox>
            )}
          </Field>
          <Field id={ids.rule('year-day')} label="On which day?" problem={part('bymonthday')}>
            {(control) => (
              <SelectBox {...control} name="year-day" value={rule.yearDay} disabled={readOnly} onChange={(e) => setRule((r) => ({ ...r, yearDay: e.target.value }))}>
                {rule.yearDay === '' && <option value="">Choose a day…</option>}
                {MONTH_DAYS.map((d) => <option key={d} value={String(d)}>{d}</option>)}
                <option value="-1">The last day</option>
              </SelectBox>
            )}
          </Field>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <FieldGroup id={ids.rule('time')} legend={rule.freq === 'hourly' ? 'First run at' : 'At'} hint="24-hour clock" problem={part('time')}>
          <div className="flex items-center gap-2">
            <SelectBox id={ids.rule('time-hour')} name="hour" aria-label="Hour, 24-hour clock" disabled={readOnly} value={hour} onChange={(e) => setTime(e.target.value, minute)} className="w-24" aria-invalid={part('time')?.tone === 'error' ? true : undefined} aria-describedby={timeDescribedBy}>
              <option value="">--</option>
              {HOURS.map((h) => <option key={h} value={h}>{h}</option>)}
            </SelectBox>
            <span aria-hidden="true" className="text-sm text-muted-foreground">:</span>
            <SelectBox id={ids.rule('time-minute')} name="minute" aria-label="Minute" disabled={readOnly} value={minute} onChange={(e) => setTime(hour, e.target.value)} className="w-24" aria-invalid={part('time')?.tone === 'error' ? true : undefined} aria-describedby={timeDescribedBy}>
              <option value="">--</option>
              {MINUTES.map((m) => <option key={m} value={m}>{m}</option>)}
            </SelectBox>
          </div>
        </FieldGroup>
        <Field id={ids.rule('start')} label={rule.freq === 'once' ? 'On this date' : 'Starting on'} required problem={part('start')}>
          {(control) => (
            <Input {...control} name="start" type="date" autoComplete="off" disabled={readOnly} value={rule.start} onChange={(e) => setRule((r) => ({ ...r, start: e.target.value }))} className={cn(CONTROL, NATIVE_COLOURS)} />
          )}
        </Field>
      </div>

      {f.ending && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={ids.rule('end')} label="Ends" problem={rule.endMode === 'never' ? (part('until') ?? part('count')) : undefined}>
            {(control) => (
              <SelectBox {...control} name="ends" value={rule.endMode} disabled={readOnly} onChange={(e) => setRule((r) => ({ ...r, endMode: e.target.value as EndMode }))}>
                <option value="never">Never</option>
                <option value="date">On a date</option>
                <option value="count">After a number of runs</option>
              </SelectBox>
            )}
          </Field>
          {rule.endMode === 'date' && (
            <Field id={ids.rule('until')} label="Last date" required problem={part('until')}>
              {(control) => (
                <Input {...control} name="until" type="date" autoComplete="off" disabled={readOnly} value={rule.until} onChange={(e) => setRule((r) => ({ ...r, until: e.target.value }))} className={cn(CONTROL, NATIVE_COLOURS)} />
              )}
            </Field>
          )}
          {rule.endMode === 'count' && (
            <Field id={ids.rule('count')} label="Number of runs" required problem={part('count')}>
              {(control) => (
                <Input {...control} name="count" type="number" inputMode="numeric" min={1} max={MAX_RUN_COUNT} step={1} autoComplete="off" disabled={readOnly} value={rule.count} onChange={(e) => setRule((r) => ({ ...r, count: e.target.value }))} className={cn(CONTROL, NATIVE_COLOURS)} />
              )}
            </Field>
          )}
        </div>
      )}

      <Field id={ids.rule('tz')} label="Time zone" hint="The first date, the time and the times below are all in this zone." problem={part('tz')}>
        {(control) => (
          <SelectBox {...control} name="time-zone" value={rule.tz} disabled={readOnly} onChange={(e) => setRule((r) => ({ ...r, tz: e.target.value }))}>
            {zones.map((z) => <option key={z} value={z}>{zoneLabel(z)}{z === registry.timezone ? ', your organisation’s' : ''}</option>)}
          </SelectBox>
        )}
      </Field>

      <NextRuns />
    </div>
  )
}

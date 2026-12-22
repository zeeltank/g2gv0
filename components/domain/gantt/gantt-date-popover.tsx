'use client'

import { useRef, useState, type FormEvent, type RefObject } from 'react'
import { Info, Lock, Minus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { addDaysToText, formatSpan, parseDay, type Day } from '@/lib/gantt/dates'
import type { DateWindow } from '@/lib/gantt/model'
import { cn } from '@/lib/utils'

/**
 * THE DATES POPOVER: the way to move or resize a task without dragging (WCAG 2.5.7), and the way to give a task its first start date (the approved mock-up's popover).
 *
 * Start and Due are typed or picked (native date fields: the segments can be typed, the picker is the browser's, the value is always `yyyy-MM-dd`, never a time-zone-dependent timestamp),
 * with a minus and a plus per field that move it one day. A task that has only a due date shows "Add a start date" in place of the Start field; pressing it reveals the field, filled with the
 * due date, so the bar is one day long and can be stretched. A task with no due date (it comes from the Unscheduled tray) is asked for one.
 *
 * Save asks the controller whether the dates are allowed. A refusal is written in the popover, in the server's own words, and the popover stays open with what was typed. A date cannot be
 * cleared here: the schedule route has no way to send "no date", so an emptied field is refused with a sentence that says what to do (Cancel keeps the date it has).
 *
 * A bar that cannot be moved (read-only, completed, locked) opens the same popover with the fields read-only and the reason beside a lock: the dates can always be read.
 */

export interface Measurable {
  getBoundingClientRect: () => DOMRect
}

export interface DatesTask {
  taskId: string
  title: string
  /** The dates as they are shown now (a move on its way counts). */
  window: DateWindow
  /** Why the dates cannot be changed, or null when they can. */
  blockedReason: string | null
  /** The window of the project the task is in, for the soft "outside the project dates" note (DT-21). */
  projectWindow: { start: string | null; due: string | null } | null
}

export interface SaveDates {
  start?: Day
  due?: Day
}

export interface DatePopoverProps {
  open: boolean
  task: DatesTask | null
  referenceYear: number
  anchor: RefObject<Measurable | null>
  /** Returns the sentence that refuses the dates, or null when they were taken (the popover closes). */
  onSave: (dates: SaveDates) => string | null
  onClose: () => void
  /** The host's own task editor, when the task has one. */
  onOpenTask?: () => void
  /** Give focus back to what opened the popover. */
  onReturnFocus: () => void
}

const FIELD =
  'h-8 w-full min-w-0 rounded-lg border border-input bg-background px-2 text-sm tabular-nums text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring read-only:bg-muted read-only:text-muted-foreground'
const STEP = 'grid size-7 place-items-center rounded-md border border-input text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50'

function outsideNote(task: DatesTask, start: string, due: string, referenceYear: number): string | null {
  const window = task.projectWindow
  if (!window) return null
  const first = parseDay(start === '' ? due : start)
  const last = parseDay(due === '' ? start : due)
  if (first === null || last === null) return null
  const from = window.start === null ? null : parseDay(window.start)
  const to = window.due === null ? null : parseDay(window.due)
  const outside = (from !== null && Math.min(first, last) < from) || (to !== null && Math.max(first, last) > to)
  if (!outside) return null
  const span = from !== null && to !== null ? ` (${formatSpan(from, to, referenceYear)})` : ''
  return `Outside the project dates${span}. You can still save it.`
}

function Stepper({
  id,
  label,
  value,
  onChange,
  onStep,
  readOnly,
  focusMe,
}: {
  id: string
  label: 'Start' | 'Due'
  value: string
  onChange: (value: string) => void
  onStep: (delta: number) => void
  readOnly: boolean
  focusMe?: boolean
}) {
  const word = label.toLowerCase()
  return (
    <div className="grid grid-cols-[40px_minmax(0,1fr)_28px_28px] items-center gap-2">
      <label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </label>
      <input
        id={id}
        type="date"
        value={value}
        readOnly={readOnly}
        autoFocus={focusMe}
        onChange={(event) => onChange(event.target.value)}
        className={FIELD}
        data-gantt-start={label === 'Start' ? '' : undefined}
        data-gantt-due={label === 'Due' ? '' : undefined}
      />
      <button type="button" className={STEP} aria-label={`Move the ${word} date one day earlier`} disabled={readOnly || value === ''} onClick={() => onStep(-1)}>
        <Minus className="size-4" strokeWidth={1.5} aria-hidden="true" />
      </button>
      <button type="button" className={STEP} aria-label={`Move the ${word} date one day later`} disabled={readOnly || value === ''} onClick={() => onStep(1)}>
        <Plus className="size-4" strokeWidth={1.5} aria-hidden="true" />
      </button>
    </div>
  )
}

function DatesForm({ task, referenceYear, onSave, onClose, onOpenTask }: Pick<DatePopoverProps, 'onSave' | 'onClose' | 'onOpenTask' | 'referenceYear'> & { task: DatesTask }) {
  const [start, setStart] = useState(task.window.start ?? '')
  const [due, setDue] = useState(task.window.due ?? '')
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const locked = task.blockedReason !== null
  const hadStart = task.window.start !== null
  const hadDue = task.window.due !== null
  const showStart = hadStart || adding || start !== ''
  const outside = locked ? null : outsideNote(task, start, due, referenceYear)

  const step = (field: 'start' | 'due', delta: number) => {
    const next = addDaysToText(field === 'start' ? start : due, delta)
    if (next === null) return
    if (field === 'start') setStart(next)
    else setDue(next)
    setError(null)
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (locked) return
    if (due === '') return setError(hadDue ? 'Pick a due date, or choose Cancel to keep the one it has.' : 'Add a due date to put this task on the plan.')
    if (start === '' && hadStart) return setError('Pick a start date, or choose Cancel to keep the one it has.')
    const dates: SaveDates = {}
    const startDay = start === '' ? null : parseDay(start)
    const dueDay = parseDay(due)
    if (dueDay === null || (start !== '' && startDay === null)) return setError('That is not a date. Type it as day, month and year, or pick it.')
    if (startDay !== null && start !== (task.window.start ?? '')) dates.start = startDay
    if (due !== (task.window.due ?? '')) dates.due = dueDay
    setError(onSave(dates))
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <p className="text-sm font-medium">{task.title}</p>
      {showStart ? (
        <Stepper id="gantt-dates-start" label="Start" value={start} onChange={(value) => { setStart(value); setError(null) }} onStep={(delta) => step('start', delta)} readOnly={locked} focusMe={adding} />
      ) : (
        <div className="grid grid-cols-[40px_minmax(0,1fr)_28px_28px] items-center gap-2">
          <span className="text-xs text-muted-foreground">Start</span>
          <button
            type="button"
            data-gantt-add-start
            disabled={locked}
            onClick={() => {
              setStart(due)
              setAdding(true)
            }}
            className="h-8 min-w-0 truncate rounded-lg border border-input px-2 text-left text-sm text-muted-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
          >
            Add a start date
          </button>
          <span className={cn(STEP, 'opacity-50')} aria-hidden="true">
            <Minus className="size-4" strokeWidth={1.5} />
          </span>
          <span className={cn(STEP, 'opacity-50')} aria-hidden="true">
            <Plus className="size-4" strokeWidth={1.5} />
          </span>
        </div>
      )}
      <Stepper id="gantt-dates-due" label="Due" value={due} onChange={(value) => { setDue(value); setError(null) }} onStep={(delta) => step('due', delta)} readOnly={locked} />
      {locked && (
        <p className="flex gap-2 text-xs text-muted-foreground">
          <Lock className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          <span>{task.blockedReason}</span>
        </p>
      )}
      {!locked && hadDue && !hadStart && !showStart && (
        <p className="flex gap-2 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          <span>Only a due date so far. Add a start to draw a bar.</span>
        </p>
      )}
      {!locked && !hadDue && (
        <p className="flex gap-2 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          <span>This task has no due date yet. Choose one to put it on the plan.</span>
        </p>
      )}
      {outside && (
        <p data-gantt-outside className="flex gap-2 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          <span>{outside}</span>
        </p>
      )}
      {error && (
        <p role="alert" data-gantt-dates-error className="text-xs text-destructive">
          {error}
        </p>
      )}
      <div className="flex items-center justify-between gap-2">
        {onOpenTask ? (
          <button type="button" onClick={onOpenTask} className="rounded-sm text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Open task
          </button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            {locked ? 'Close' : 'Cancel'}
          </Button>
          {!locked && (
            <Button type="submit" size="sm">
              Save dates
            </Button>
          )}
        </div>
      </div>
    </form>
  )
}

export function GanttDatePopover({ open, task, referenceYear, anchor, onSave, onClose, onOpenTask, onReturnFocus }: DatePopoverProps) {
  const contentRef = useRef<HTMLDivElement>(null)
  return (
    <Popover open={open} onOpenChange={(next) => !next && onClose()}>
      <PopoverAnchor virtualRef={anchor as RefObject<Measurable>} />
      <PopoverContent
        ref={contentRef}
        align="start"
        side="bottom"
        aria-label={task ? `Dates for ${task.title}` : 'Dates'}
        data-gantt-dates
        className="w-[300px] rounded-lg p-4"
        onOpenAutoFocus={(event) => {
          // The date that most often needs changing is the due date: focus goes there, not to the first control.
          event.preventDefault()
          contentRef.current?.querySelector<HTMLElement>('[data-gantt-due]')?.focus()
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          onReturnFocus()
        }}
      >
        {task && <DatesForm key={task.taskId} task={task} referenceYear={referenceYear} onSave={onSave} onClose={onClose} onOpenTask={onOpenTask} />}
      </PopoverContent>
    </Popover>
  )
}

/** A milestone is drawn, not dragged (CONTRACT A2, owner decision 6): its popover tells its name, date and state and says where it is changed. */
export function GanttMilestonePopover({
  open,
  title,
  date,
  status,
  anchor,
  onClose,
  onReturnFocus,
}: {
  open: boolean
  title: string
  date: string
  status: string
  anchor: RefObject<Measurable | null>
  onClose: () => void
  onReturnFocus: () => void
}) {
  return (
    <Popover open={open} onOpenChange={(next) => !next && onClose()}>
      <PopoverAnchor virtualRef={anchor as RefObject<Measurable>} />
      <PopoverContent
        align="start"
        side="bottom"
        aria-label={`Milestone ${title}`}
        data-gantt-milestone-popover
        className="w-[300px] space-y-2 rounded-lg p-4 text-sm"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          onReturnFocus()
        }}
      >
        <p className="font-medium">{title}</p>
        <p className="text-muted-foreground">
          Milestone, {date}, {status}
        </p>
        <p className="text-xs text-muted-foreground">A milestone is changed in the milestone form of the project, not on the timeline.</p>
        <div className="flex justify-end">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

/** An event is drawn, not dragged (CONTRACT section 3.4): its popover tells its name and its days, and says where they are changed. */
export function GanttEventPopover({
  open,
  title,
  date,
  reason,
  anchor,
  onClose,
  onReturnFocus,
}: {
  open: boolean
  title: string
  date: string
  /** Why it cannot be moved here, as a sentence: "Change it in Task Calendar". */
  reason: string
  anchor: RefObject<Measurable | null>
  onClose: () => void
  onReturnFocus: () => void
}) {
  return (
    <Popover open={open} onOpenChange={(next) => !next && onClose()}>
      <PopoverAnchor virtualRef={anchor as RefObject<Measurable>} />
      <PopoverContent
        align="start"
        side="bottom"
        aria-label={`Event ${title}`}
        data-gantt-event-popover
        className="w-[300px] space-y-2 rounded-lg p-4 text-sm"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          onReturnFocus()
        }}
      >
        <p className="font-medium">{title}</p>
        <p className="text-muted-foreground">Event, {date}</p>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Lock className="size-3 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          {reason}
        </p>
        <div className="flex justify-end">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

'use client'

import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/shared/scaffolds/form-field'
import type { CronFields, ScheduledTask } from '@/lib/platform/scheduler'
import { describeCron, type CronBoxes } from '@/lib/automation/cron-words'
import { HELD_HEADLINE, jobZoneWords } from '@/lib/automation/jobs'
import { cn } from '@/lib/utils'
import { BUTTON_TOUCH, NOTE_TONE } from './look'

const BOXES: ReadonlyArray<{ key: keyof CronFields; label: string }> = [
  { key: 'minute', label: 'Minute' },
  { key: 'hour', label: 'Hour' },
  { key: 'day', label: 'Day of the month' },
  { key: 'month', label: 'Month' },
  { key: 'day_of_week', label: 'Day of the week' },
]

/**
 * The five boxes of a job's schedule, for the two jobs an organisation may retime, with what they mean written underneath and the result said in words as the person types.
 *
 * The raw boxes stay: this is the screen for administrators, and "every 15 minutes" cannot be said by a menu of choices without losing the cases that need the boxes. What
 * changes is that nobody has to know the notation. A sentence says what each box is and what a star, a list, a range and a step look like; the line under it says what the
 * boxes ADD UP TO ("Runs at 02:30 every day"), in the zone the job is read in; and a number that no clock has (hour 25) is refused here with the reason, because the server
 * would store it and the job would simply never run.
 *
 * Saving sends what the server's own grammar accepts and shows its sentence if it refuses.
 *
 * "Save schedule" is never off without a sentence that says why (an impossible number, an empty box, nothing changed yet), and the button points at that sentence.
 * `headingLevel` is the level of this form's heading, one below the job's own name.
 */
export function ScheduleEditor({ task, headingLevel, busy, error, onSave, onReset, onCancel }: {
  task: ScheduledTask
  headingLevel: 4 | 5
  busy: boolean
  /** The server's sentence when it refused the last save. */
  error: string | null
  onSave: (boxes: CronFields) => void
  /** Go back to the schedule the system ships with; only offered when this organisation has its own. */
  onReset: () => void
  onCancel: () => void
}) {
  const [boxes, setBoxes] = useState<CronBoxes>(task.schedule)
  const reading = describeCron(boxes)
  const unchanged = BOXES.every(({ key }) => boxes[key].trim() === task.schedule[key])
  const ownSchedule = task.expression !== task.shipped_expression
  const canSave = (reading.kind === 'plain' || reading.kind === 'custom') && !unchanged && !busy
  const readingId = useId()
  const unchangedId = useId()
  const Heading = headingLevel === 4 ? 'h4' : 'h5'
  const unreadable = reading.kind === 'invalid' || reading.kind === 'incomplete'
  // Busy is its own explanation ("Saving…"). Otherwise the sentence that says why the button is off: the reading when the boxes cannot be read, else that nothing changed.
  const whyOff = busy ? undefined : unreadable ? readingId : unchanged ? unchangedId : undefined

  return (
    <form
      noValidate
      className="space-y-3 rounded-lg border border-border bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (canSave) onSave({ minute: boxes.minute.trim(), hour: boxes.hour.trim(), day: boxes.day.trim(), month: boxes.month.trim(), day_of_week: boxes.day_of_week.trim() })
      }}
    >
      <Heading className="text-sm font-medium text-foreground">Schedule for this organisation</Heading>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {BOXES.map(({ key, label }) => (
          <Field key={key} label={label}>
            {(control) => (
              <Input
                {...control}
                name={key}
                value={boxes[key]}
                autoComplete="off"
                spellCheck={false}
                maxLength={32}
                className="h-10 font-mono sm:h-8"
                onChange={(event) => setBoxes((current) => ({ ...current, [key]: event.target.value }))}
              />
            )}
          </Field>
        ))}
      </div>

      <p className="text-sm text-muted-foreground">
        The boxes are, in order, the minute, the hour, the day of the month, the month and the day of the week. A star means every one. 1,15 means the 1st and the 15th, 1-5
        means 1 to 5, and */10 means every 10. For the day of the week, 0 or 7 is Sunday and 1 is Monday.
      </p>

      <p
        id={readingId}
        aria-live="polite"
        className={cn('rounded-lg border px-3 py-2 text-sm text-foreground', reading.kind === 'invalid' ? NOTE_TONE.error : NOTE_TONE.info)}
      >
        {reading.kind === 'plain' ? `${reading.text} (${jobZoneWords(task)})` : reading.text}
      </p>

      {unchanged && !unreadable && !busy && <p id={unchangedId} className="text-sm text-muted-foreground">Nothing has changed yet. Change a box to save.</p>}

      {task.held === true && <p className="text-sm text-muted-foreground">{HELD_HEADLINE} A change saved here takes effect once it is released.</p>}

      {error && <p role="alert" className={cn('rounded-lg border px-3 py-2 text-sm text-foreground', NOTE_TONE.error)}>{error}</p>}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" className={BUTTON_TOUCH} disabled={!canSave} aria-describedby={whyOff}>{busy ? 'Saving…' : 'Save schedule'}</Button>
        <Button type="button" variant="outline" className={BUTTON_TOUCH} disabled={busy} onClick={onCancel}>Cancel</Button>
        {ownSchedule && <Button type="button" variant="ghost" className={BUTTON_TOUCH} disabled={busy} onClick={onReset}>Go back to the shipped schedule</Button>}
      </div>
    </form>
  )
}

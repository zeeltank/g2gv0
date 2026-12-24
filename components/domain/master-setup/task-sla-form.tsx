'use client'

/**
 * Master setup: "Task priorities and deadlines", the third area. Two groups, no tabs, and a third that holds one switch when the server lists it.
 *
 *   - "Working hours": when the working day opens and closes. A task is counted in these hours only; weekly offs and holidays come from the Holiday calendar and are not set here.
 *   - "Time to finish": for each of the four priorities (Urgent first), the working hours a task of that priority is meant to take. Empty means no automatic due time.
 *   - "Words for the priorities": one optional box for each of the four, the organisation's own word for it (Urgent can be called "P1"). An empty box keeps the standard word, which the box
 *     shows. The number of priorities, their order and the stored word are fixed: a word is only what people read. The rows of "Time to finish" and the examples use the word.
 *   - "Ticket response time": one switch, whether the time a ticket may wait for its first reply is counted in the same working hours. Off until it is turned on.
 *
 * A box the server does not list is not drawn (the server decides what can be set). What the server refuses comes back as a sentence for its field and is shown under that field.
 * "What this does" shows the server's own worked examples ("An Urgent task made on Mon 4 Jan at 4:00 PM is due on Tue 5 Jan at 11:00 AM.") and one for a ticket. The due date is never
 * worked out here: the server counts the working hours, so the screen and the tasks and tickets that get a due date can never disagree.
 */

import { useId, useState } from 'react'
import { Switch } from '@/components/ui/switch'
import {
  TASK_SLA_LEVELS,
  TICKETS_KEY,
  acceptDefaults,
  anyLevelListed,
  anyWordListed,
  cleanDraft,
  clockOf,
  clockText,
  dayText,
  levelWord,
  readDraft,
  readExamples,
  readTicketExample,
  sameDraft,
  withHours,
  withTickets,
  withWord,
  withWorkEnd,
  withWorkStart,
  wordLevels,
  wordPath,
  type TaskSlaDraft,
} from '@/lib/master-setup/task-sla'
import type { PolicyPayload } from '@/types/master-setup'
import { COPY } from './copy'
import type { PolicyFormProps, PolicyKind, PolicyPreviewProps } from './policy-kind'
import { DaysInput, RuleRow } from './rule-controls'

const WORD_BOX =
  'h-11 w-full max-w-xs rounded-lg border border-input bg-transparent px-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-primary/50 focus-visible:ring-4 focus-visible:ring-primary/10 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive sm:h-8'

const TIME_INPUT =
  'h-10 w-32 rounded-lg border border-input bg-transparent px-3 text-sm tabular-nums text-foreground outline-none transition-colors focus-visible:border-primary/50 focus-visible:ring-4 focus-visible:ring-primary/10 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive sm:h-8'

/**
 * A time of day. `value` is what the rule holds (`HH:MM`); what is typed is kept here until it is a time. A box that is cleared or half typed shows the rule's time again when it
 * loses focus, so the rule never holds a half-written time.
 */
function TimeInput({ label, value, onValue, disabled = false, invalid = false, describedBy, fieldPath }: {
  label: string
  value: string
  onValue: (value: string) => void
  disabled?: boolean
  invalid?: boolean
  describedBy?: string | undefined
  fieldPath: string
}) {
  const [text, setText] = useState(value)
  const [seen, setSeen] = useState(value)

  // The rule changed from outside ("Use this again", another group's rule): show its time, unless the box already says it.
  if (seen !== value) {
    setSeen(value)
    if (clockOf(text) !== value) setText(value)
  }

  const change = (next: string) => {
    setText(next)

    const time = clockOf(next)
    if (time !== null) onValue(time)
  }

  return (
    <input
      type="time"
      autoComplete="off"
      name={fieldPath}
      className={TIME_INPUT}
      aria-label={label}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      data-field={fieldPath}
      disabled={disabled}
      value={text}
      onChange={(event) => change(event.target.value)}
      onBlur={() => setText(value)}
    />
  )
}

export function TaskSlaForm({ draft, onChange, errors, disabled }: PolicyFormProps<TaskSlaDraft>) {
  const uid = useId()
  const hasHours = draft.listed.start || draft.listed.end
  const levels = TASK_SLA_LEVELS.filter((level) => draft.listed.levels[level])
  const wordBoxes = wordLevels(draft.listed)

  if (!hasHours && !anyLevelListed(draft.listed) && !anyWordListed(draft.listed) && !draft.listed.tickets) return <p className="text-sm text-muted-foreground">{COPY.taskSlaNothingToSet}</p>

  return (
    <div className="space-y-6">
      {draft.fromDefaults && (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">{COPY.taskSlaNothingSaved(clockText(draft.work_start), clockText(draft.work_end))}</p>
          {!disabled && (
            <button
              type="button"
              onClick={() => onChange(acceptDefaults(draft))}
              className="inline-flex min-h-10 items-center rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-8"
            >
              {COPY.useTheseValues}
            </button>
          )}
        </div>
      )}

      {hasHours && (
        <section aria-labelledby={`${uid}-work`} className="space-y-1">
          <h3 id={`${uid}-work`} className="text-sm font-semibold text-foreground">{COPY.taskSlaWorkGroup}</h3>
          <p className="text-sm text-muted-foreground">{COPY.taskSlaWorkHint}</p>
          <div className="divide-y divide-border border-y border-border">
            {draft.listed.start && (
              <RuleRow label={COPY.taskSlaOpens} error={errors.work_start}>
                {(ids) => (
                  <TimeInput
                    label={COPY.taskSlaOpensLabel}
                    value={draft.work_start}
                    onValue={(time) => onChange(withWorkStart(draft, time))}
                    disabled={disabled}
                    invalid={Boolean(errors.work_start)}
                    describedBy={ids.describedBy}
                    fieldPath="work_start"
                  />
                )}
              </RuleRow>
            )}
            {draft.listed.end && (
              <RuleRow label={COPY.taskSlaCloses} error={errors.work_end}>
                {(ids) => (
                  <TimeInput
                    label={COPY.taskSlaClosesLabel}
                    value={draft.work_end}
                    onValue={(time) => onChange(withWorkEnd(draft, time))}
                    disabled={disabled}
                    invalid={Boolean(errors.work_end)}
                    describedBy={ids.describedBy}
                    fieldPath="work_end"
                  />
                )}
              </RuleRow>
            )}
          </div>
        </section>
      )}

      {levels.length > 0 && (
        <section aria-labelledby={`${uid}-finish`} className="space-y-1">
          <h3 id={`${uid}-finish`} className="text-sm font-semibold text-foreground">{COPY.taskSlaFinishGroup}</h3>
          <p className="text-sm text-muted-foreground">{COPY.taskSlaFinishHint}</p>
          <div className="divide-y divide-border border-y border-border">
            {levels.map((level) => {
              const path = `levels.${level}.sla_hours`
              const message = errors[path] ?? errors[`levels.${level}`]
              // The row says the priority in the organisation's word (as typed, or the standard word); what is stored is not changed.
              const word = levelWord(draft, level)

              return (
                <RuleRow key={level} label={word} error={message}>
                  {(ids) => (
                    <DaysInput
                      label={COPY.taskSlaHoursLabel(word)}
                      value={draft.levels[level]}
                      integer
                      allowEmpty
                      placeholder={COPY.taskSlaNoDue}
                      onValue={(value) => onChange(withHours(draft, level, value))}
                      unit={COPY.taskSlaUnit}
                      disabled={disabled}
                      invalid={Boolean(message)}
                      describedBy={ids.describedBy}
                      fieldPath={path}
                    />
                  )}
                </RuleRow>
              )
            })}
          </div>
        </section>
      )}

      {wordBoxes.length > 0 && draft.words && (
        <section aria-labelledby={`${uid}-words`} className="space-y-1">
          <h3 id={`${uid}-words`} className="text-sm font-semibold text-foreground">{COPY.taskSlaWordsGroup}</h3>
          <p className="text-sm text-muted-foreground">{COPY.taskSlaWordsHint(draft.words.max)}</p>
          <p className="text-sm text-muted-foreground">{COPY.taskSlaWordsNote}</p>
          <div className="divide-y divide-border border-y border-border">
            {wordBoxes.map((level) => {
              const path = wordPath(level)
              const standard = draft.words?.standard[level] ?? COPY.taskSlaLevel[level]

              return (
                <RuleRow key={level} label={standard} error={errors[path]}>
                  {(ids) => (
                    <input
                      type="text"
                      autoComplete="off"
                      name={path}
                      className={WORD_BOX}
                      aria-label={COPY.taskSlaWordLabel(standard)}
                      aria-invalid={Boolean(errors[path]) || undefined}
                      aria-describedby={ids.describedBy}
                      data-field={path}
                      placeholder={standard}
                      maxLength={draft.words?.max}
                      disabled={disabled}
                      value={draft.words?.typed[level] ?? ''}
                      onChange={(event) => onChange(withWord(draft, level, event.target.value))}
                    />
                  )}
                </RuleRow>
              )
            })}
          </div>
        </section>
      )}

      {draft.listed.tickets && (
        <section aria-labelledby={`${uid}-tickets`} className="space-y-1">
          <h3 id={`${uid}-tickets`} className="text-sm font-semibold text-foreground">{COPY.taskSlaTicketsGroup}</h3>
          <p className="text-sm text-muted-foreground">{COPY.taskSlaTicketsHint}</p>
          <div className="divide-y divide-border border-y border-border">
            <RuleRow label={COPY.taskSlaTicketsRow} error={errors[TICKETS_KEY]} hint={COPY.taskSlaTicketsHelp}>
              {(ids) => (
                <label className="inline-flex min-h-10 items-center gap-3 sm:min-h-8">
                  <Switch
                    checked={draft.tickets === true}
                    disabled={disabled}
                    aria-label={COPY.taskSlaTicketsSwitch}
                    aria-invalid={Boolean(errors[TICKETS_KEY]) || undefined}
                    aria-describedby={ids.describedBy}
                    data-field={TICKETS_KEY}
                    onChange={(event) => onChange(withTickets(draft, event.target.checked))}
                  />
                  <span className="text-sm text-foreground">{COPY.taskSlaTicketsSwitch}</span>
                </label>
              )}
            </RuleRow>
          </div>
        </section>
      )}
    </div>
  )
}

/** "What this does" for this area: a task of each priority that has hours, made and due, for the person on screen, and one support ticket, in the server's own times. */
export function TaskSlaPreview({ result, today }: PolicyPreviewProps) {
  const { person, examples } = readExamples(result)
  const ticket = readTicketExample(result)

  if (examples.length === 0 && ticket === null) return null

  return (
    <div aria-live="polite" aria-atomic="true">
      <ul className="space-y-1.5 text-sm text-foreground">
        {examples.map((example) => {
          const made = COPY.taskSlaWhen(dayText(example.made.day, today), clockText(example.made.time))
          const due = COPY.taskSlaWhen(dayText(example.due.day, today), clockText(example.due.time))

          return <li key={example.level}>{person === null ? COPY.taskSlaExample(example.name, made, due) : COPY.taskSlaExampleFor(person, example.name, made, due)}</li>
        })}
        {ticket !== null && (
          <li key="ticket">
            {COPY.taskSlaTicketExample(
              ticket.hours,
              COPY.taskSlaWhen(dayText(ticket.made.day, today), clockText(ticket.made.time)),
              COPY.taskSlaWhen(dayText(ticket.due.day, today), clockText(ticket.due.time)),
            )}
          </li>
        )}
      </ul>
    </div>
  )
}

/** What the generic screen needs to know about this area. */
export const taskSlaKind: PolicyKind<TaskSlaDraft> = {
  read: (raw: PolicyPayload | null, detail) => readDraft(raw, detail.settings),
  clean: cleanDraft,
  same: sameDraft,
  firstView: () => null,
  viewOfPath: () => null,
  focus: () => ({ id: null, name: null, daysPerYear: null, hasRule: true }),
  cycleMonth: () => null,
  Form: TaskSlaForm,
  Preview: TaskSlaPreview,
  saveNote: COPY.taskSlaSaveNote,
}

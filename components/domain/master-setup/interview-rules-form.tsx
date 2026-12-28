'use client'

/**
 * Master setup: "Interview rules", the fifteenth area. Three groups, no tabs.
 *
 *   - "Scorecards": who may read the other interviewers' scorecards (the server's own words, as radio buttons; "Always" says in plain words what it does to what people write), how many hours a
 *     submitted scorecard can still be changed, and after how many hours a missing one is overdue.
 *   - "Reminders": how long after the interview ends the first reminder goes, how often after that, the most, the two times of day reminders may go out between, and how long HR's Remind button
 *     leaves the same person alone.
 *   - "Outside guests": how many days a guest can open an interview after it ends.
 *
 * The label and the help of each box are the server's own words for the setting. A box the server does not list is not drawn and not sent (the server decides what can be set). What the
 * server refuses (0 hours, 31 days, a time that is not a time) comes back as a sentence for its box and is shown under it.
 * "What this does" shows the server's own worked sentences about one typical interview ("A scorecard handed in on Wed 10 Mar at 11:30 AM can be changed until Thu 11 Mar at 11:30 AM.").
 * When a scorecard stops being changeable, from when it is overdue and when each reminder goes is never worked out here: the server's one reader answers for the programme and for this panel,
 * so the screen and the programme can never disagree. The rules are the organisation's, the same for everybody, so no person can be named in the panel.
 */

import { useId, useState } from 'react'
import {
  VISIBILITY_PATH,
  acceptDefaults,
  anyListed,
  cleanDraft,
  isOpenChoice,
  readDraft,
  readPreview,
  sameDraft,
  withNumber,
  withTime,
  withVisibility,
  type FieldKey,
  type InterviewRulesDraft,
  type NumberKey,
  type TimeKey,
} from '@/lib/master-setup/interview-rules'
import { clockOf } from '@/lib/master-setup/task-sla'
import type { AreaDetail, PolicyPayload } from '@/types/master-setup'
import { COPY } from './copy'
import { Notice } from './notice'
import type { PolicyFormProps, PolicyKind, PolicyPreviewProps } from './policy-kind'
import { DaysInput, RuleRow } from './rule-controls'

const BUTTON =
  'inline-flex min-h-10 items-center rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-8'

const TIME_INPUT =
  'h-10 w-32 rounded-lg border border-input bg-transparent px-3 text-sm tabular-nums text-foreground outline-none transition-colors focus-visible:border-primary/50 focus-visible:ring-4 focus-visible:ring-primary/10 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive sm:h-8'

/** The boxes of each group, in the order they are drawn. */
const GROUPS: ReadonlyArray<{ title: string; fields: readonly FieldKey[] }> = [
  { title: COPY.interviewGroupScorecards, fields: [VISIBILITY_PATH, 'edit_window_hours', 'overdue_after_hours'] },
  { title: COPY.interviewGroupReminders, fields: ['first_after_minutes', 'repeat_every_hours', 'max', 'window_start', 'window_end', 'manual_nudge_hours'] },
  { title: COPY.interviewGroupGuests, fields: ['guest_access_days'] },
]

const isTime = (key: FieldKey): key is TimeKey => key === 'window_start' || key === 'window_end'

/**
 * A time of day. `value` is what the rule holds (`HH:MM`); what is typed is kept here until it is a time. A box that is half typed leaves the rule alone and shows the rule's time again
 * when it loses focus.
 */
function ClockBox({ label, value, onValue, disabled = false, invalid = false, describedBy, fieldPath }: {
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

  // The rule changed from outside ("Use this again", Cancel): show its time, unless the box already says it.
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

export function InterviewRulesForm({ detail, draft, onChange, errors, disabled }: PolicyFormProps<InterviewRulesDraft>) {
  const uid = useId()

  if (!anyListed(draft.listed)) return <p className="text-sm text-muted-foreground">{COPY.interviewNothingToSet}</p>

  const label = (key: FieldKey): string => settingOf(detail, key)?.label ?? key
  const help = (key: FieldKey): string => settingOf(detail, key)?.help ?? ''
  const unit = (key: NumberKey): string | null => settingOf(detail, key)?.unit ?? null

  const row = (key: FieldKey) => {
    if (!draft.listed[key]) return null

    if (key === VISIBILITY_PATH) {
      return (
        <RuleRow key={key} label={label(key)} hint={help(key) || undefined} error={errors[key]}>
          {(ids) => (
            <div className="space-y-2">
              <fieldset aria-labelledby={ids.label} aria-describedby={ids.describedBy} disabled={disabled} className="min-w-0 space-y-1 border-0 p-0">
                {draft.choices.map((choice) => {
                  const chosen = choice.value === draft.scorecard_visibility

                  return (
                    <label key={choice.value} className="flex min-h-10 cursor-pointer items-start gap-2 py-1.5 text-sm text-foreground has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50 sm:min-h-8">
                      <input
                        type="radio"
                        name={`${uid}-visibility`}
                        value={choice.value}
                        checked={chosen}
                        disabled={disabled}
                        data-field={chosen ? key : undefined}
                        onChange={() => onChange(withVisibility(draft, choice.value))}
                        className="mt-0.5 size-4 shrink-0 accent-primary"
                      />
                      <span>{choice.label}</span>
                    </label>
                  )
                })}
              </fieldset>
              {isOpenChoice(draft) && <Notice tone="caution">{COPY.interviewAlwaysWarning}</Notice>}
            </div>
          )}
        </RuleRow>
      )
    }

    if (isTime(key)) {
      return (
        <RuleRow key={key} label={label(key)} hint={help(key) || undefined} error={errors[key]}>
          {(ids) => (
            <ClockBox label={label(key)} value={draft[key]} onValue={(time) => onChange(withTime(draft, key, time))} disabled={disabled} invalid={Boolean(errors[key])} describedBy={ids.describedBy} fieldPath={key} />
          )}
        </RuleRow>
      )
    }

    const numberKey = key as NumberKey
    const { min, max } = draft.bounds[numberKey]
    const hint = [COPY.interviewBoundsHint(min, max), help(key)].filter(Boolean).join(' ')

    return (
      <RuleRow key={key} label={label(key)} hint={hint} error={errors[key]}>
        {(ids) => (
          <DaysInput
            label={label(key)}
            value={draft[numberKey]}
            integer
            onValue={(value) => onChange(withNumber(draft, numberKey, value ?? draft[numberKey]))}
            unit={COPY.interviewUnit(unit(numberKey), draft[numberKey]) || undefined}
            disabled={disabled}
            invalid={Boolean(errors[key])}
            describedBy={ids.describedBy}
            fieldPath={key}
          />
        )}
      </RuleRow>
    )
  }

  return (
    <div className="space-y-6">
      {draft.fromDefaults && (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">{COPY.interviewNothingSaved}</p>
          {!disabled && (
            <button type="button" onClick={() => onChange(acceptDefaults(draft))} className={BUTTON}>
              {COPY.useTheseValues}
            </button>
          )}
        </div>
      )}

      {GROUPS.filter((group) => group.fields.some((key) => draft.listed[key])).map((group) => (
        <section key={group.title} aria-labelledby={`${uid}-${group.title}`} className="space-y-1">
          <h3 id={`${uid}-${group.title}`} className="text-sm font-semibold text-foreground">{group.title}</h3>
          <div className="divide-y divide-border border-y border-border">{group.fields.map(row)}</div>
        </section>
      ))}
    </div>
  )
}

function settingOf(detail: AreaDetail, key: string) {
  return detail.settings.find((setting) => setting.key === key)
}

/** "What this does" for this area: the server's worked sentences about one typical interview, as it wrote them. */
export function InterviewRulesPreview({ result }: PolicyPreviewProps) {
  const { examples } = readPreview(result)

  if (examples.length === 0) return null

  return (
    <div aria-live="polite" aria-atomic="true">
      <ul className="space-y-1.5 text-sm text-foreground">
        {examples.map((example, index) => (
          <li key={`${index}:${example.key}`}>{example.sentence}</li>
        ))}
      </ul>
    </div>
  )
}

/** What the generic screen needs to know about this area. */
export const interviewRulesKind: PolicyKind<InterviewRulesDraft> = {
  read: (raw: PolicyPayload | null, detail) => readDraft(raw, detail.settings),
  clean: cleanDraft,
  same: sameDraft,
  firstView: () => null,
  viewOfPath: () => null,
  focus: () => ({ id: null, name: null, daysPerYear: null, hasRule: true }),
  cycleMonth: () => null,
  Form: InterviewRulesForm,
  Preview: InterviewRulesPreview,
  byPerson: false,
  saveNote: COPY.interviewSaveNote,
}

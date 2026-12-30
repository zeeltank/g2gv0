'use client'

/**
 * Master setup: "Leaving the company", the Talent area for what happens to a person when they leave. Two groups, no tabs, the same for the whole organisation.
 *
 *   - "After the last working day": the days a person can still open their payslips and documents after their last working day (a whole number from 0 to 365). On their last working day they
 *     work as usual; the day after, only their own payslips and documents stay open; when the days are over their login is switched off, and payroll and the attendance grid stop listing them.
 *   - "Final dues": what one day of pay is a month's pay divided by, and what happens to a person who resigns and does not serve all their notice. Both are choices between the server's own words,
 *     drawn as radio buttons, and both only change the DRAFT final dues of an exit and leave cash-in: payroll itself is not changed.
 *
 * The label, the help and the words of every box are the server's own, with the words of copy.ts and the contract standing in only when it sends none (the same way the interview rules read who
 * may see a scorecard). A box the server does not list is not drawn and not sent; all three are sent on every save, because the server refuses a save that misses one and says which box.
 * What the server refuses comes back as a sentence for its box and is shown under it. Nothing saved yet shows one line and "Use these values", so an organisation can save the starting values as
 * its own choice. Which day a person's work access closes, which day their login goes and what a day of pay comes to are never worked out here: "What this does" shows the server's own
 * sentences and worked examples, the ones the daily job and the final dues run by, so the screen and what happens can never disagree. The rules are the same for everybody, so no person can
 * be named in the panel. Every box and button is 44 pixels high: a thumb can reach them.
 */

import { useId, useState } from 'react'
import {
  DAY_OF_PAY_PATH,
  GRACE_DAYS_PATH,
  NOTICE_PATH,
  acceptDefaults,
  anyListed,
  cleanDraft,
  daysFromText,
  isTyping,
  readDraft,
  readPreview,
  sameDraft,
  serverWords,
  withChoice,
  withGraceDays,
  type ChoiceKey,
  type FieldKey,
  type LeavingRulesDraft,
} from '@/lib/master-setup/leaving-rules'
import type { AreaDetail, PolicyPayload, SettingOption } from '@/types/master-setup'
import { COPY } from './copy'
import type { PolicyFormProps, PolicyKind, PolicyPreviewProps } from './policy-kind'
import { RuleRow } from './rule-controls'

const BUTTON =
  'inline-flex min-h-11 items-center rounded-lg border border-border bg-card px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50'

const INPUT =
  'h-11 w-28 rounded-lg border border-input bg-transparent px-3 text-right text-sm tabular-nums text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-primary/50 focus-visible:ring-4 focus-visible:ring-primary/10 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive'

/** The boxes of each group, in the order they are drawn. */
const GROUPS: ReadonlyArray<{ title: string; fields: readonly FieldKey[] }> = [
  { title: COPY.leavingGroup, fields: [GRACE_DAYS_PATH] },
  { title: COPY.leavingGroupDues, fields: [DAY_OF_PAY_PATH, NOTICE_PATH] },
]

function settingOf(detail: AreaDetail, key: FieldKey) {
  return detail.settings.find((setting) => setting.key === key)
}

/**
 * The number of days, as a box that is never empty. What is typed is kept here until it is a number; the rule's number is shown again when the rule changes from outside (the history, "Use
 * these values") and when the box loses focus ("007" shows "7", and an empty box goes back to the rule's own number).
 */
function GraceDaysBox({ label, value, onValue, disabled, invalid, describedBy }: {
  label: string
  value: number
  onValue: (value: number) => void
  disabled: boolean
  invalid: boolean
  describedBy: string | undefined
}) {
  const [text, setText] = useState(() => String(value))
  const [seen, setSeen] = useState(value)

  // The rule changed from outside: show its number, unless the box already says it.
  if (seen !== value) {
    setSeen(value)
    if (daysFromText(text) !== value) setText(String(value))
  }

  const change = (next: string) => {
    if (!isTyping(next)) return

    setText(next)

    const days = daysFromText(next)
    if (days !== null) onValue(days)
  }

  return (
    <span className="inline-flex items-center gap-2">
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        name={GRACE_DAYS_PATH}
        className={INPUT}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        data-field={GRACE_DAYS_PATH}
        disabled={disabled}
        value={text}
        onChange={(event) => change(event.target.value)}
        onBlur={() => setText(String(value))}
      />
      <span className="text-sm text-muted-foreground">{COPY.leavingUnit(value)}</span>
    </span>
  )
}

/** A choice between the server's words, one radio button each, the chosen one carrying the field's path so a refused save can put focus on it. */
function ChoiceRadios({ name, labelledBy, describedBy, fieldPath, options, value, onValue, disabled }: {
  name: string
  labelledBy: string
  describedBy: string | undefined
  fieldPath: ChoiceKey
  options: readonly SettingOption[]
  value: string
  onValue: (value: string) => void
  disabled: boolean
}) {
  return (
    <fieldset aria-labelledby={labelledBy} aria-describedby={describedBy} disabled={disabled} className="min-w-0 space-y-0.5 border-0 p-0">
      {options.map((option) => {
        const chosen = option.value === value

        return (
          <label key={option.value} className="flex min-h-11 cursor-pointer items-start gap-2 py-2.5 text-sm text-foreground has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={chosen}
              disabled={disabled}
              data-field={chosen ? fieldPath : undefined}
              onChange={() => onValue(option.value)}
              className="mt-0.5 size-4 shrink-0 accent-primary"
            />
            <span className="min-w-0 break-words">{option.label}</span>
          </label>
        )
      })}
    </fieldset>
  )
}

export function LeavingRulesForm({ detail, draft, onChange, errors, disabled }: PolicyFormProps<LeavingRulesDraft>) {
  const uid = useId()

  if (!anyListed(draft.listed)) return <p className="text-sm text-muted-foreground">{COPY.leavingNothingToSet}</p>

  const label = (key: FieldKey): string => serverWords(settingOf(detail, key)?.label) || COPY.leavingLabel[key]
  const help = (key: FieldKey): string => serverWords(settingOf(detail, key)?.help) || COPY.leavingHelp[key]

  const row = (key: FieldKey) => {
    if (!draft.listed[key]) return null

    if (key === GRACE_DAYS_PATH) {
      const hint = [COPY.leavingBoundsHint(draft.bounds.min, draft.bounds.max), help(key)].join(' ')

      return (
        <RuleRow key={key} label={label(key)} hint={hint} error={errors[key]}>
          {(ids) => (
            <GraceDaysBox
              label={label(key)}
              value={draft.access_grace_days}
              onValue={(value) => onChange(withGraceDays(draft, value))}
              disabled={disabled}
              invalid={Boolean(errors[key])}
              describedBy={ids.describedBy}
            />
          )}
        </RuleRow>
      )
    }

    return (
      <RuleRow key={key} label={label(key)} hint={help(key)} error={errors[key]}>
        {(ids) => (
          <ChoiceRadios
            name={`${uid}-${key}`}
            labelledBy={ids.label}
            describedBy={ids.describedBy}
            fieldPath={key}
            options={draft.choices[key]}
            value={draft[key]}
            onValue={(value) => onChange(withChoice(draft, key, value))}
            disabled={disabled}
          />
        )}
      </RuleRow>
    )
  }

  return (
    <div className="space-y-6">
      {draft.fromDefaults && (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">{COPY.leavingNothingSaved}</p>
          {!disabled && (
            <button type="button" onClick={() => onChange(acceptDefaults(draft))} className={BUTTON}>
              {COPY.useTheseValues}
            </button>
          )}
        </div>
      )}

      {GROUPS.filter((group) => group.fields.some((key) => draft.listed[key])).map((group) => (
        <section key={group.title} aria-labelledby={`${uid}-group-${group.fields[0]}`} className="space-y-1">
          <h3 id={`${uid}-group-${group.fields[0]}`} className="text-sm font-semibold text-foreground">{group.title}</h3>
          <div className="divide-y divide-border border-y border-border">{group.fields.map(row)}</div>
        </section>
      ))}
    </div>
  )
}

/** "What this does" for this area: the server's own worked sentences (when work access closes, when the login goes, what a day of pay is), as it wrote them. Nothing when it sent none: the sentences above the panel's body already say what the rules come to. */
export function LeavingRulesPreview({ result }: PolicyPreviewProps) {
  const { sentences } = readPreview(result)

  if (sentences.length === 0) return null

  return (
    <div aria-live="polite" aria-atomic="true">
      <ul className="space-y-1.5 text-sm text-foreground">
        {sentences.map((sentence) => (
          <li key={sentence}>{sentence}</li>
        ))}
      </ul>
    </div>
  )
}

/** What the generic screen needs to know about this area. */
export const leavingRulesKind: PolicyKind<LeavingRulesDraft> = {
  read: (raw: PolicyPayload | null, detail) => readDraft(raw, detail.settings),
  clean: cleanDraft,
  same: sameDraft,
  firstView: () => null,
  viewOfPath: () => null,
  focus: () => ({ id: null, name: null, daysPerYear: null, hasRule: true }),
  cycleMonth: () => null,
  Form: LeavingRulesForm,
  Preview: LeavingRulesPreview,
  byPerson: false,
  saveNote: COPY.leavingSaveNote,
}

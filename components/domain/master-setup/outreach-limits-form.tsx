'use client'

/**
 * Master setup: "Outreach limits", the eighth area. One group, no tabs.
 *
 *   - "Most messages in a day": a whole number, or empty to use the system's own number.
 *   - "Most messages per contact in 7 days": a whole number, or empty for no limit. Messages from Outreach and from CRM email are counted together.
 *   - "Do not send between": two times of day, both or neither (empty is "no quiet hours"), with "Clear" to empty them together. The hours follow the organisation's own clock and may
 *     go past midnight.
 *   - "Start from an example": the server's own example (`detail.presets`, the owner's recommended numbers) as a button. It fills the boxes and saves nothing; a box the example leaves
 *     empty is left as it is.
 *
 * A box the server does not list is not drawn (the server decides what can be set). What the server refuses (0 messages, 51 per contact, one time without the other, the same time
 * twice) comes back as a sentence for its box and is shown under it.
 * "What this does" shows the server's own sentences and its five worked times ("At 9:00 PM a message waits until 8:00 AM."). Whether a time is inside the quiet hours is never worked
 * out here: the server's one reader answers for the mailers and for this panel, so the screen and the mailers can never disagree. The limits are the organisation's, the same for
 * everybody, so no person can be named in the panel. Nothing on this screen sends a message or switches sending on.
 */

import { useId, useRef, useState } from 'react'
import {
  DAILY_PATH,
  PER_CONTACT_PATH,
  QUIET_FROM_PATH,
  QUIET_TO_PATH,
  anyListed,
  applyPreset,
  cleanDraft,
  clearQuiet,
  hasQuiet,
  heldUntil,
  readDraft,
  readPreview,
  sameDraft,
  showsExamples,
  withDaily,
  withPerContact,
  withQuietFrom,
  withQuietTo,
  type OutreachLimitsDraft,
} from '@/lib/master-setup/outreach-limits'
import { clockOf, clockText } from '@/lib/master-setup/task-sla'
import type { PolicyPayload } from '@/types/master-setup'
import { COPY } from './copy'
import type { PolicyFormProps, PolicyKind, PolicyPreviewProps } from './policy-kind'
import { DaysInput, RuleRow } from './rule-controls'

const BUTTON =
  'inline-flex min-h-10 items-center rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-8'

const TIME_INPUT =
  'h-10 w-32 rounded-lg border border-input bg-transparent px-3 text-sm tabular-nums text-foreground outline-none transition-colors focus-visible:border-primary/50 focus-visible:ring-4 focus-visible:ring-primary/10 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive sm:h-8'

/**
 * A time of day that may be left empty. `value` is what the rule holds (`HH:MM`, or null for none); what is typed is kept here until it is a time. Emptying the box empties the
 * rule's time (that is "no quiet hours"); a box that is half typed leaves the rule alone and shows the rule's time again when it loses focus.
 */
function TimeBox({ label, value, onValue, disabled = false, invalid = false, describedBy, fieldPath }: {
  label: string
  value: string | null
  onValue: (value: string | null) => void
  disabled?: boolean
  invalid?: boolean
  describedBy?: string | undefined
  fieldPath: string
}) {
  const [text, setText] = useState(value ?? '')
  const [seen, setSeen] = useState(value)

  // The rule changed from outside (an example, "Clear", "Use this again", Cancel): show its time, unless the box already says it.
  if (seen !== value) {
    setSeen(value)
    if (clockOf(text) !== value) setText(value ?? '')
  }

  const change = (next: string) => {
    setText(next)

    if (next.trim() === '') {
      onValue(null)
      return
    }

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
      onBlur={() => setText(value ?? '')}
    />
  )
}

export function OutreachLimitsForm({ detail, draft, onChange, errors, disabled }: PolicyFormProps<OutreachLimitsDraft>) {
  const uid = useId()
  const quiet = useRef<HTMLSpanElement>(null)

  if (!anyListed(draft.listed)) return <p className="text-sm text-muted-foreground">{COPY.outreachNothingToSet}</p>

  const presets = detail.presets

  // The button that was pressed is about to go (there is nothing left to clear): focus goes to the first box, not to the top of the page.
  const clear = () => {
    onChange(clearQuiet(draft))
    quiet.current?.querySelector<HTMLElement>(`[data-field="${QUIET_FROM_PATH}"]`)?.focus()
  }

  return (
    <div className="space-y-6">
      {draft.fromDefaults && <p className="text-sm text-muted-foreground">{COPY.outreachNothingSaved}</p>}

      {presets.length > 0 && !disabled && (
        <div className="space-y-3">
          {presets.map((preset) => {
            const hintId = `${uid}-example-${preset.key}`

            return (
              <div key={preset.key} className="space-y-1.5">
                <button type="button" aria-describedby={hintId} onClick={() => onChange(applyPreset(draft, preset))} className={BUTTON}>
                  {COPY.outreachStartFrom(preset.label)}
                </button>
                <p id={hintId} className="text-sm text-muted-foreground">{preset.hint}</p>
              </div>
            )
          })}
          <p className="text-sm text-muted-foreground">{COPY.examplesNote}</p>
        </div>
      )}

      <section aria-labelledby={`${uid}-group`} className="space-y-1">
        <h3 id={`${uid}-group`} className="text-sm font-semibold text-foreground">{COPY.outreachGroup}</h3>
        <div className="divide-y divide-border border-y border-border">
          {draft.listed.daily && (
            <RuleRow label={COPY.outreachDailyLabel} hint={COPY.outreachDailyHint(draft.bounds.daily.min, draft.bounds.daily.max)} error={errors[DAILY_PATH]}>
              {(ids) => (
                <DaysInput
                  label={COPY.outreachDailyLabel}
                  value={draft.daily_cap}
                  integer
                  allowEmpty
                  placeholder={COPY.outreachDailyEmpty}
                  onValue={(value) => onChange(withDaily(draft, value))}
                  unit={draft.daily_cap === null ? undefined : COPY.outreachUnit(draft.daily_cap)}
                  disabled={disabled}
                  invalid={Boolean(errors[DAILY_PATH])}
                  describedBy={ids.describedBy}
                  fieldPath={DAILY_PATH}
                />
              )}
            </RuleRow>
          )}

          {draft.listed.contact && (
            <RuleRow label={COPY.outreachContactLabel} hint={COPY.outreachContactHint(draft.bounds.contact.min, draft.bounds.contact.max)} error={errors[PER_CONTACT_PATH]}>
              {(ids) => (
                <DaysInput
                  label={COPY.outreachContactLabel}
                  value={draft.weekly_per_contact}
                  integer
                  allowEmpty
                  placeholder={COPY.outreachContactEmpty}
                  onValue={(value) => onChange(withPerContact(draft, value))}
                  unit={draft.weekly_per_contact === null ? undefined : COPY.outreachUnit(draft.weekly_per_contact)}
                  disabled={disabled}
                  invalid={Boolean(errors[PER_CONTACT_PATH])}
                  describedBy={ids.describedBy}
                  fieldPath={PER_CONTACT_PATH}
                />
              )}
            </RuleRow>
          )}

          {draft.listed.quiet && (
            <RuleRow label={COPY.outreachQuietLabel} hint={COPY.outreachQuietHint} error={[errors[QUIET_FROM_PATH], errors[QUIET_TO_PATH]]}>
              {(ids) => (
                <span ref={quiet} className="inline-flex flex-wrap items-center gap-2 text-sm text-foreground">
                  <TimeBox
                    label={COPY.outreachFromLabel}
                    value={draft.quiet_from}
                    onValue={(time) => onChange(withQuietFrom(draft, time))}
                    disabled={disabled}
                    invalid={Boolean(errors[QUIET_FROM_PATH])}
                    describedBy={ids.describedBy}
                    fieldPath={QUIET_FROM_PATH}
                  />
                  <span>{COPY.outreachAnd}</span>
                  <TimeBox
                    label={COPY.outreachToLabel}
                    value={draft.quiet_to}
                    onValue={(time) => onChange(withQuietTo(draft, time))}
                    disabled={disabled}
                    invalid={Boolean(errors[QUIET_TO_PATH])}
                    describedBy={ids.describedBy}
                    fieldPath={QUIET_TO_PATH}
                  />
                  {!disabled && hasQuiet(draft) && (
                    <button type="button" onClick={clear} aria-label={COPY.outreachClearLabel} className={BUTTON}>
                      {COPY.outreachClear}
                    </button>
                  )}
                </span>
              )}
            </RuleRow>
          )}
        </div>
      </section>
    </div>
  )
}

/** "What this does" for this area: five times of day on the next weekday, and which of them a message is held back at, in the server's own answer. */
export function OutreachLimitsPreview({ result }: PolicyPreviewProps) {
  const preview = readPreview(result)

  if (!showsExamples(preview)) return null

  return (
    <div aria-live="polite" aria-atomic="true">
      <ul className="space-y-1.5 text-sm text-foreground">
        {preview.examples.map((example, index) => {
          const until = heldUntil(preview, example)
          const time = clockText(example.time)

          return <li key={`${index}:${example.time}`}>{example.held ? COPY.outreachExampleHeld(time, until === null ? null : clockText(until)) : COPY.outreachExampleOpen(time)}</li>
        })}
      </ul>
    </div>
  )
}

/** What the generic screen needs to know about this area. */
export const outreachLimitsKind: PolicyKind<OutreachLimitsDraft> = {
  read: (raw: PolicyPayload | null, detail) => readDraft(raw, detail.settings),
  clean: cleanDraft,
  same: sameDraft,
  firstView: () => null,
  viewOfPath: () => null,
  focus: () => ({ id: null, name: null, daysPerYear: null, hasRule: true }),
  cycleMonth: () => null,
  Form: OutreachLimitsForm,
  Preview: OutreachLimitsPreview,
  byPerson: false,
  saveNote: COPY.outreachSaveNote,
}

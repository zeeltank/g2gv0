'use client'

/**
 * Master setup: "Credential reminders", the sixth area. One group, no tabs.
 *
 *   - "Show as expiring soon this many days before it lapses": the number of days inside which a credential reads as expiring soon.
 *   - "Remind people this many days before": one to four numbers, each smaller than the one before, with "Add a reminder" and "Remove". Each box has its own sentence from the server
 *     under it; a sentence about the list as a whole is shown under the list.
 *
 * A box the server does not list is not drawn (the server decides what can be set). What the server refuses (a day that is not smaller than the one above it, a first reminder later
 * than the expiring-soon day) comes back as a sentence for its field and is shown under that field.
 * "What this does" shows the server's own worked examples ("A credential with 45 days left reads as expiring soon. The 60-day reminder applies to it."). What a credential reads as, and
 * which reminder it is in, is never worked out here: the server's one reader answers for the register, the lists and the daily reminder run, so the screen and those can never
 * disagree. The days are the same for everybody, so no person can be named in the panel.
 */

import { useEffect, useId, useRef } from 'react'
import {
  EXPIRING_PATH,
  REMINDERS_MAX,
  REMINDERS_PATH,
  acceptDefaults,
  addReminder,
  canAddReminder,
  canRemoveReminder,
  cleanDraft,
  readDraft,
  readPreview,
  reminderPath,
  removeReminder,
  sameDraft,
  withExpiring,
  withReminder,
  type CredentialRemindersDraft,
} from '@/lib/master-setup/credential-reminders'
import type { PolicyPayload } from '@/types/master-setup'
import { COPY } from './copy'
import type { PolicyFormProps, PolicyKind, PolicyPreviewProps } from './policy-kind'
import { DaysInput, FieldMessage, RuleRow } from './rule-controls'

const BUTTON =
  'inline-flex min-h-10 items-center rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-8'

export function CredentialRemindersForm({ draft, onChange, errors, disabled }: PolicyFormProps<CredentialRemindersDraft>) {
  const uid = useId()
  const list = useRef<HTMLDivElement>(null)
  const focusAfter = useRef<number | null>(null)
  const count = draft.reminder_days.length

  // After a box is added or taken out, focus goes to the box the person is working on: the button they pressed may be off now, and focus must not fall to the top of the page.
  useEffect(() => {
    const index = focusAfter.current
    if (index === null) return

    focusAfter.current = null
    list.current?.querySelector<HTMLElement>(`[data-field="${reminderPath(index)}"]`)?.focus()
  }, [count])

  if (!draft.listed.expiring && !draft.listed.reminders) return <p className="text-sm text-muted-foreground">{COPY.credentialNothingToSet}</p>

  const add = () => {
    if (!canAddReminder(draft)) return

    focusAfter.current = count
    onChange(addReminder(draft))
  }

  const remove = (index: number) => {
    if (!canRemoveReminder(draft)) return

    focusAfter.current = Math.max(0, index - 1)
    onChange(removeReminder(draft, index))
  }

  return (
    <div className="space-y-6">
      {draft.fromDefaults && (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">{COPY.credentialNothingSaved(draft.expiring_days, draft.reminder_days)}</p>
          {!disabled && (
            <button type="button" onClick={() => onChange(acceptDefaults(draft))} className={BUTTON}>
              {COPY.useTheseValues}
            </button>
          )}
        </div>
      )}

      <section aria-labelledby={`${uid}-group`} className="space-y-1">
        <h3 id={`${uid}-group`} className="text-sm font-semibold text-foreground">{COPY.credentialGroup}</h3>
        <div className="divide-y divide-border border-y border-border">
          {draft.listed.expiring && (
            <RuleRow label={COPY.credentialExpiringLabel} hint={COPY.credentialExpiringHint(draft.bounds.expiring.min, draft.bounds.expiring.max)} error={errors[EXPIRING_PATH]}>
              {(ids) => (
                <DaysInput
                  label={COPY.credentialExpiringLabel}
                  value={draft.expiring_days}
                  integer
                  onValue={(value) => onChange(withExpiring(draft, value ?? draft.expiring_days))}
                  unit={COPY.credentialDaysUnit(draft.expiring_days)}
                  disabled={disabled}
                  invalid={Boolean(errors[EXPIRING_PATH])}
                  describedBy={ids.describedBy}
                  fieldPath={EXPIRING_PATH}
                />
              )}
            </RuleRow>
          )}

          {draft.listed.reminders && (
            <RuleRow
              label={COPY.credentialRemindersLabel}
              hint={COPY.credentialRemindersHint(draft.bounds.reminder.min, draft.bounds.reminder.max, REMINDERS_MAX)}
              error={errors[REMINDERS_PATH]}
            >
              {(ids) => (
                <div ref={list} className="space-y-2">
                  <ul className="space-y-2">
                    {draft.reminder_days.map((days, index) => {
                      const path = reminderPath(index)
                      const message = errors[path]
                      const messageId = `${uid}-reminder-${index}-error`

                      return (
                        <li key={index} className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <DaysInput
                              label={COPY.credentialReminderBox(index + 1)}
                              value={days}
                              integer
                              onValue={(value) => onChange(withReminder(draft, index, value ?? days))}
                              unit={COPY.credentialDaysUnit(days)}
                              disabled={disabled}
                              invalid={Boolean(message)}
                              describedBy={[ids.describedBy, message ? messageId : null].filter(Boolean).join(' ') || undefined}
                              fieldPath={path}
                            />
                            {!disabled && (
                              <button type="button" onClick={() => remove(index)} disabled={!canRemoveReminder(draft)} aria-label={COPY.credentialRemoveReminder(index + 1)} className={BUTTON}>
                                {COPY.credentialRemove}
                              </button>
                            )}
                          </div>
                          {message && <FieldMessage id={messageId}>{message}</FieldMessage>}
                        </li>
                      )
                    })}
                  </ul>
                  {!disabled && (
                    <button type="button" onClick={add} disabled={!canAddReminder(draft)} className={BUTTON}>
                      {COPY.credentialAddReminder}
                    </button>
                  )}
                </div>
              )}
            </RuleRow>
          )}
        </div>
      </section>
    </div>
  )
}

/** "What this does" for this area: what a credential with 100, 75, 45, 20 and 5 days left reads as and which reminder applies, in the server's own answer. */
export function CredentialRemindersPreview({ result }: PolicyPreviewProps) {
  const { examples } = readPreview(result)

  if (examples.length === 0) return null

  return (
    <div aria-live="polite" aria-atomic="true">
      <ul className="space-y-1.5 text-sm text-foreground">
        {examples.map((example) => (
          <li key={`${example.days_left}:${example.state}`}>{COPY.credentialExample(example.days_left, example.state, example.reminder)}</li>
        ))}
      </ul>
    </div>
  )
}

/** What the generic screen needs to know about this area. */
export const credentialRemindersKind: PolicyKind<CredentialRemindersDraft> = {
  read: (raw: PolicyPayload | null, detail) => readDraft(raw, detail.settings),
  clean: cleanDraft,
  same: sameDraft,
  firstView: () => null,
  viewOfPath: () => null,
  focus: () => ({ id: null, name: null, daysPerYear: null, hasRule: true }),
  cycleMonth: () => null,
  Form: CredentialRemindersForm,
  Preview: CredentialRemindersPreview,
  byPerson: false,
  saveNote: COPY.credentialSaveNote,
}

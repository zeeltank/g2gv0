'use client'

/**
 * Master setup: "Probation and notice", the second area. Two numbers in two groups, no tabs.
 *
 *   - "Probation": the months a new joiner is on probation. Empty means no default, and HR types the dates.
 *   - "Notice period": the days of notice, which fill in the last working day when an exit is registered.
 *
 * A group the server does not list is not drawn (the server decides what can be set). What the server refuses comes back as a sentence for its field and is shown under that field.
 * "What this does" shows two plain examples from the server's own answer, a typical joining day and a typical notice day (or the person searched by name), where leave shows a year.
 */

import { useId } from 'react'
import { formatDayFull } from '@/lib/master-setup/dates'
import {
  acceptDefaults,
  cleanDraft,
  readDraft,
  readExample,
  sameDraft,
  withNoticeDays,
  withProbationMonths,
  type ProbationNoticeDraft,
} from '@/lib/master-setup/probation-notice'
import type { PolicyPayload } from '@/types/master-setup'
import { COPY } from './copy'
import type { PolicyFormProps, PolicyKind, PolicyPreviewProps } from './policy-kind'
import { DaysInput, RuleRow } from './rule-controls'

export function ProbationNoticeForm({ draft, onChange, errors, disabled }: PolicyFormProps<ProbationNoticeDraft>) {
  const uid = useId()

  if (!draft.listed.probation && !draft.listed.notice) return <p className="text-sm text-muted-foreground">{COPY.probationNothingToSet}</p>

  return (
    <div className="space-y-6">
      {draft.fromDefaults && (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">{COPY.probationNothingSaved(draft.notice_days)}</p>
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

      {draft.listed.probation && (
        <section aria-labelledby={`${uid}-probation`} className="space-y-1">
          <h3 id={`${uid}-probation`} className="text-sm font-semibold text-foreground">{COPY.probationGroup}</h3>
          <div className="divide-y divide-border border-y border-border">
            <RuleRow label={COPY.probationMonthsLabel} hint={COPY.probationHint} error={errors.probation_months}>
              {(ids) => (
                <DaysInput
                  label={COPY.probationMonthsLabel}
                  value={draft.probation_months}
                  integer
                  allowEmpty
                  placeholder={COPY.probationNoDefault}
                  onValue={(value) => onChange(withProbationMonths(draft, value))}
                  unit={COPY.unitMonths}
                  disabled={disabled}
                  invalid={Boolean(errors.probation_months)}
                  describedBy={ids.describedBy}
                  fieldPath="probation_months"
                />
              )}
            </RuleRow>
          </div>
        </section>
      )}

      {draft.listed.notice && (
        <section aria-labelledby={`${uid}-notice`} className="space-y-1">
          <h3 id={`${uid}-notice`} className="text-sm font-semibold text-foreground">{COPY.noticeGroup}</h3>
          <div className="divide-y divide-border border-y border-border">
            <RuleRow label={COPY.noticeDaysLabel} hint={COPY.noticeHint} error={errors.notice_days}>
              {(ids) => (
                <DaysInput
                  label={COPY.noticeDaysLabel}
                  value={draft.notice_days}
                  integer
                  onValue={(value) => onChange(withNoticeDays(draft, value ?? draft.notice_days))}
                  unit={COPY.unitDays}
                  disabled={disabled}
                  invalid={Boolean(errors.notice_days)}
                  describedBy={ids.describedBy}
                  fieldPath="notice_days"
                />
              )}
            </RuleRow>
          </div>
        </section>
      )}
    </div>
  )
}

/** "What this does" for this area: when probation ends and when someone leaves, for the person on screen, in the server's own dates. */
export function ProbationNoticePreview({ result }: PolicyPreviewProps) {
  const example = readExample(result)
  const lines: Array<{ key: string; text: string }> = []

  if (example.probation) {
    const { months, joining, ends } = example.probation
    const joined = formatDayFull(joining)
    const named = example.name
    const text =
      months === null || ends === null
        ? named === null ? COPY.probationExampleNone(joined) : COPY.probationExampleNoneFor(named, joined)
        : named === null ? COPY.probationExample(joined, formatDayFull(ends)) : COPY.probationExampleFor(named, joined, formatDayFull(ends))

    lines.push({ key: 'probation', text })
  }

  if (example.notice) {
    const given = formatDayFull(example.notice.noticeDate)
    const last = formatDayFull(example.notice.lastWorkingDay)

    lines.push({ key: 'notice', text: example.name === null ? COPY.noticeExample(given, last) : COPY.noticeExampleFor(example.name, given, last) })
  }

  if (lines.length === 0) return null

  return (
    <div aria-live="polite" aria-atomic="true">
      <ul className="space-y-1.5 text-sm text-foreground">
        {lines.map((line) => (
          <li key={line.key}>{line.text}</li>
        ))}
      </ul>
    </div>
  )
}

/** What the generic screen needs to know about this area. */
export const probationNoticeKind: PolicyKind<ProbationNoticeDraft> = {
  read: (raw: PolicyPayload | null, detail) => readDraft(raw, detail.settings),
  clean: cleanDraft,
  same: sameDraft,
  firstView: () => null,
  viewOfPath: () => null,
  focus: () => ({ id: null, name: null, daysPerYear: null, hasRule: true }),
  cycleMonth: () => null,
  Form: ProbationNoticeForm,
  Preview: ProbationNoticePreview,
  saveNote: COPY.probationSaveNote,
}

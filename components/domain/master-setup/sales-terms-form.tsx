'use client'

/**
 * Master setup: "Quote and invoice terms", the tenth area. One group, no tabs.
 *
 *   - "Quotes are valid for": a whole number of days, or empty for no limit. A quote made without a date of its own gets its day plus this many days, and a quote that is past its date is marked
 *     Expired by the daily check. The one note under the box says so.
 *   - "Invoices are due after": a whole number of days after the invoice date, or empty for no due date. 0 is the invoice's own date.
 *
 * A box the server does not list is not drawn (the server decides what can be set). What the server refuses (0 days of validity, 366 days to pay, a word) comes back as a sentence for its box
 * and is shown under it. The area offers no example to start from, so there is no such button.
 * "What this does" shows the server's own sentences and the two example dates it worked out ("A quote made on 21 Dec 2026 is valid till 5 Jan 2027."), and, when the server counted any, one plain
 * line about the open quotes that are already past their date ("3 open quotes are already past their date. The daily check will mark them Expired after you save."), so the first save of a number
 * of days is never a silent change to quotes that already exist. Which day a date falls on, and which quotes those are, is never worked out here: the server's one reader answers for the quotes
 * and invoices, for the daily check and for this panel, so the screen and the documents can never disagree. The terms are the organisation's, the same for everybody, so no person can be named in
 * the panel. Nothing on this screen makes, sends or changes a document: saving only changes the dates new quotes and invoices get, and the daily check does the rest.
 */

import { useId } from 'react'
import { formatDayFull } from '@/lib/master-setup/dates'
import {
  PAYMENT_DAYS_PATH,
  QUOTE_DAYS_PATH,
  anyListed,
  cleanDraft,
  readDraft,
  readPreview,
  sameDraft,
  showsExamples,
  waitingQuotes,
  withPaymentDays,
  withQuoteDays,
  type SalesTermsDraft,
} from '@/lib/master-setup/sales-terms'
import type { PolicyPayload } from '@/types/master-setup'
import { COPY } from './copy'
import type { PolicyFormProps, PolicyKind, PolicyPreviewProps } from './policy-kind'
import { DaysInput, RuleRow } from './rule-controls'

export function SalesTermsForm({ draft, onChange, errors, disabled }: PolicyFormProps<SalesTermsDraft>) {
  const uid = useId()

  if (!anyListed(draft.listed)) return <p className="text-sm text-muted-foreground">{COPY.salesTermsNothingToSet}</p>

  return (
    <div className="space-y-6">
      {draft.fromDefaults && <p className="text-sm text-muted-foreground">{COPY.salesTermsNothingSaved}</p>}

      <section aria-labelledby={`${uid}-group`} className="space-y-1">
        <h3 id={`${uid}-group`} className="text-sm font-semibold text-foreground">{COPY.salesTermsGroup}</h3>
        <div className="divide-y divide-border border-y border-border">
          {draft.listed.quote && (
            <RuleRow
              label={COPY.salesTermsQuoteLabel}
              hint={`${COPY.salesTermsQuoteHint(draft.bounds.quote.min, draft.bounds.quote.max)} ${COPY.salesTermsExpiredNote}`}
              error={errors[QUOTE_DAYS_PATH]}
            >
              {(ids) => (
                <DaysInput
                  label={COPY.salesTermsQuoteBox}
                  value={draft.quote_valid_days}
                  integer
                  allowEmpty
                  placeholder={COPY.salesTermsQuoteEmpty}
                  onValue={(value) => onChange(withQuoteDays(draft, value))}
                  unit={draft.quote_valid_days === null ? undefined : COPY.salesTermsQuoteUnit(draft.quote_valid_days)}
                  disabled={disabled}
                  invalid={Boolean(errors[QUOTE_DAYS_PATH])}
                  describedBy={ids.describedBy}
                  fieldPath={QUOTE_DAYS_PATH}
                />
              )}
            </RuleRow>
          )}

          {draft.listed.payment && (
            <RuleRow label={COPY.salesTermsPaymentLabel} hint={COPY.salesTermsPaymentHint(draft.bounds.payment.min, draft.bounds.payment.max)} error={errors[PAYMENT_DAYS_PATH]}>
              {(ids) => (
                <DaysInput
                  label={COPY.salesTermsPaymentBox}
                  value={draft.payment_days}
                  integer
                  allowEmpty
                  placeholder={COPY.salesTermsPaymentEmpty}
                  onValue={(value) => onChange(withPaymentDays(draft, value))}
                  unit={draft.payment_days === null ? undefined : COPY.salesTermsPaymentUnit(draft.payment_days)}
                  disabled={disabled}
                  invalid={Boolean(errors[PAYMENT_DAYS_PATH])}
                  describedBy={ids.describedBy}
                  fieldPath={PAYMENT_DAYS_PATH}
                />
              )}
            </RuleRow>
          )}
        </div>
      </section>
    </div>
  )
}

/**
 * "What this does" for this area: the day a quote made today is valid till and the day an invoice dated today is due, in the server's own answer, and, when there are any, one plain line about the
 * open quotes that are already past their date and that the first daily check after a save would mark Expired (so a first save is never a silent mass change). Nothing for a box that is empty.
 */
export function SalesTermsPreview({ result }: PolicyPreviewProps) {
  const examples = readPreview(result)
  const waiting = waitingQuotes(result)
  const day = showsExamples(examples) && examples.asOf !== null ? formatDayFull(examples.asOf) : null

  if (day === null && waiting === null) return null

  return (
    <div aria-live="polite" aria-atomic="true" className="space-y-3">
      {day !== null && (
        <ul className="space-y-1.5 text-sm text-foreground">
          {examples.quoteValidTill !== null && <li>{COPY.salesTermsQuoteExample(day, formatDayFull(examples.quoteValidTill))}</li>}
          {examples.invoiceDue !== null && <li>{COPY.salesTermsInvoiceExample(day, formatDayFull(examples.invoiceDue))}</li>}
        </ul>
      )}
      {waiting !== null && <p className="text-sm text-foreground">{COPY.salesTermsWaiting(waiting)}</p>}
    </div>
  )
}

/** What the generic screen needs to know about this area. */
export const salesTermsKind: PolicyKind<SalesTermsDraft> = {
  read: (raw: PolicyPayload | null, detail) => readDraft(raw, detail.settings),
  clean: cleanDraft,
  same: sameDraft,
  firstView: () => null,
  viewOfPath: () => null,
  focus: () => ({ id: null, name: null, daysPerYear: null, hasRule: true }),
  cycleMonth: () => null,
  Form: SalesTermsForm,
  Preview: SalesTermsPreview,
  byPerson: false,
  saveNote: COPY.salesTermsSaveNote,
}

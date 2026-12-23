'use client'

/**
 * Master setup: "Document numbers", the ninth area. One group for each kind of document, then one for the separator. No tabs.
 *
 *   - "Invoices", "Quotes" and "Sales orders": each has "Numbering", a choice between a random code (what the system makes today) and a numbered series (the organisation's own count, like
 *     INV/2026-27/00042). Only a series has the three boxes under it: "Starts with" (the letters), "Number of digits" and a switch "Start again each financial year".
 *   - "Separator": a slash or a dash between the parts of a number. The same for the three kinds.
 *   - "Start from an example": the server's own example (`detail.presets`) as a button. It fills the boxes and saves nothing.
 *
 * A box the server does not list is not drawn (the server decides what can be set). What the server refuses (letters that another kind already starts with, 9 digits, a numbered series on
 * a system whose database has not had its one-time update yet) comes back as a sentence for its box and is shown under it; the one about the update is shown under the choice that asked
 * for the series.
 * "What this does" shows the server's own sentences and the number the next document of each kind would get ("Next invoice number: INV/2026-27/00001"). Which number comes next is never
 * worked out here: the server's one reader answers for the documents and for this panel, so the screen and the documents can never disagree. For a kind that is a random code the server
 * sends no next number, and nothing is drawn for it. The numbering is the organisation's, the same for everybody, so no person can be named in the panel. Nothing on this screen sends
 * anything: saving only changes the numbers new documents get.
 */

import { useId } from 'react'
import { Switch } from '@/components/ui/switch'
import {
  KINDS,
  KIND_NAMES,
  SEPARATOR_PATH,
  anyListed,
  applyPreset,
  cleanDraft,
  digitsPath,
  modePath,
  prefixPath,
  readDraft,
  readPreview,
  sameDraft,
  showsNext,
  withDigits,
  withMode,
  withPrefix,
  withSeparator,
  withYear,
  yearPath,
  type DocumentNumbersDraft,
} from '@/lib/master-setup/document-numbers'
import type { NumberSeparator, NumberedDocument, NumberingMode, PolicyPayload } from '@/types/master-setup'
import { COPY } from './copy'
import type { PolicyFormProps, PolicyKind, PolicyPreviewProps } from './policy-kind'
import { DaysInput, RuleRow, Segmented, type Choice } from './rule-controls'

const BUTTON =
  'inline-flex min-h-10 items-center rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-8'

const PREFIX_BOX =
  'h-10 w-40 max-w-full rounded-lg border border-input bg-transparent px-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-primary/50 focus-visible:ring-4 focus-visible:ring-primary/10 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive sm:h-8'

const MODES: ReadonlyArray<Choice<NumberingMode>> = [
  { value: 'random', label: COPY.numberingRandom },
  { value: 'series', label: COPY.numberingSeries },
]

const SEPARATORS: ReadonlyArray<Choice<NumberSeparator>> = [
  { value: '/', label: COPY.numberingSlash },
  { value: '-', label: COPY.numberingDash },
]

/** One kind of document: how it is numbered, and for a numbered series the letters, the digits and the year. */
function KindGroup({ kind, draft, onChange, errors, disabled }: {
  kind: NumberedDocument
  draft: DocumentNumbersDraft
  onChange: (next: DocumentNumbersDraft) => void
  errors: Record<string, string>
  disabled: boolean
}) {
  const base = useId()
  const headingId = `${base}-heading`
  const names = KIND_NAMES[kind]
  const own = draft.kinds[kind]
  const listed = draft.listed.kinds[kind]
  const series = own.mode === 'series'

  return (
    <section aria-labelledby={headingId} className="space-y-1">
      <h3 id={headingId} className="text-sm font-semibold text-foreground">{names.plural}</h3>
      <div className="divide-y divide-border border-y border-border">
        <RuleRow label={COPY.numberingModeLabel} hint={series ? COPY.numberingSeriesHint(names.noun) : COPY.numberingRandomHint(names.noun)} error={errors[modePath(kind)]}>
          {(ids) => (
            <Segmented
              name={`${base}-mode`}
              labelledBy={`${headingId} ${ids.label}`}
              describedBy={ids.describedBy}
              value={own.mode}
              choices={MODES}
              onChange={(mode) => onChange(withMode(draft, kind, mode))}
              disabled={disabled}
              fieldPath={modePath(kind)}
            />
          )}
        </RuleRow>

        {series && listed.prefix && (
          <RuleRow label={COPY.numberingPrefixLabel} hint={COPY.numberingPrefixHint(draft.bounds.prefixMax, draft.standard.kinds[kind].prefix)} error={errors[prefixPath(kind)]}>
            {(ids) => (
              <input
                type="text"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                name={prefixPath(kind)}
                className={PREFIX_BOX}
                aria-label={COPY.numberingPrefixBox(names.plural)}
                aria-invalid={Boolean(errors[prefixPath(kind)]) || undefined}
                aria-describedby={ids.describedBy}
                data-field={prefixPath(kind)}
                maxLength={draft.bounds.prefixMax}
                disabled={disabled}
                value={own.prefix}
                onChange={(event) => onChange(withPrefix(draft, kind, event.target.value))}
              />
            )}
          </RuleRow>
        )}

        {series && listed.digits && (
          <RuleRow label={COPY.numberingDigitsLabel} hint={COPY.numberingDigitsHint(draft.bounds.digits.min, draft.bounds.digits.max)} error={errors[digitsPath(kind)]}>
            {(ids) => (
              <DaysInput
                label={COPY.numberingDigitsBox(names.noun)}
                value={own.digits}
                integer
                onValue={(value) => onChange(withDigits(draft, kind, value ?? own.digits))}
                unit={COPY.numberingDigitsUnit(own.digits)}
                disabled={disabled}
                invalid={Boolean(errors[digitsPath(kind)])}
                describedBy={ids.describedBy}
                fieldPath={digitsPath(kind)}
              />
            )}
          </RuleRow>
        )}

        {series && listed.year && (
          <RuleRow label={COPY.numberingYearLabel} hint={own.withYear ? COPY.numberingYearOnHint : COPY.numberingYearOffHint} error={errors[yearPath(kind)]}>
            {(ids) => (
              <label className="inline-flex min-h-10 items-center gap-3 sm:min-h-8">
                <Switch
                  checked={own.withYear}
                  disabled={disabled}
                  aria-labelledby={`${headingId} ${ids.label}`}
                  aria-describedby={ids.describedBy}
                  data-field={yearPath(kind)}
                  onChange={(event) => onChange(withYear(draft, kind, event.target.checked))}
                />
                <span className="text-sm text-foreground">{own.withYear ? COPY.numberingYes : COPY.numberingNo}</span>
              </label>
            )}
          </RuleRow>
        )}
      </div>
    </section>
  )
}

export function DocumentNumbersForm({ detail, draft, onChange, errors, disabled }: PolicyFormProps<DocumentNumbersDraft>) {
  const uid = useId()

  if (!anyListed(draft.listed)) return <p className="text-sm text-muted-foreground">{COPY.numberingNothingToSet}</p>

  const presets = detail.presets
  const kinds = KINDS.filter((kind) => draft.listed.kinds[kind].mode)
  const separatorId = `${uid}-separator`

  return (
    <div className="space-y-6">
      {draft.fromDefaults && <p className="text-sm text-muted-foreground">{COPY.numberingNothingSaved}</p>}

      {presets.length > 0 && !disabled && (
        <div className="space-y-3">
          {presets.map((preset) => {
            const hintId = `${uid}-example-${preset.key}`

            return (
              <div key={preset.key} className="space-y-1.5">
                <button type="button" aria-describedby={hintId} onClick={() => onChange(applyPreset(draft, preset))} className={BUTTON}>
                  {COPY.numberingStartFrom(preset.label)}
                </button>
                <p id={hintId} className="text-sm text-muted-foreground">{preset.hint}</p>
              </div>
            )
          })}
          <p className="text-sm text-muted-foreground">{COPY.numberingExamplesNote}</p>
        </div>
      )}

      {kinds.map((kind) => (
        <KindGroup key={kind} kind={kind} draft={draft} onChange={onChange} errors={errors} disabled={disabled} />
      ))}

      {draft.listed.separator && (
        <section aria-labelledby={separatorId} className="space-y-1">
          <h3 id={separatorId} className="text-sm font-semibold text-foreground">{COPY.numberingSeparatorGroup}</h3>
          <div className="divide-y divide-border border-y border-border">
            <RuleRow label={COPY.numberingSeparatorLabel} hint={COPY.numberingSeparatorHint} error={errors[SEPARATOR_PATH]}>
              {(ids) => (
                <Segmented
                  name={`${uid}-separator-choice`}
                  labelledBy={`${separatorId} ${ids.label}`}
                  describedBy={ids.describedBy}
                  value={draft.separator}
                  choices={SEPARATORS}
                  onChange={(separator) => onChange(withSeparator(draft, separator))}
                  disabled={disabled}
                  fieldPath={SEPARATOR_PATH}
                />
              )}
            </RuleRow>
          </div>
        </section>
      )}
    </div>
  )
}

/** "What this does" for this area: the number the next document of each kind would get, and the financial year, in the server's own answer. Nothing for a kind that is a random code. */
export function DocumentNumbersPreview({ result }: PolicyPreviewProps) {
  const preview = readPreview(result)

  if (!showsNext(preview)) return null

  return (
    <div aria-live="polite" aria-atomic="true" className="space-y-1.5">
      <ul className="space-y-1.5 text-sm text-foreground">
        {preview.next.map(({ kind, number }) => (
          <li key={kind} className="break-words">{COPY.numberingNext(KIND_NAMES[kind].noun, number)}</li>
        ))}
      </ul>
      {preview.fy !== null && <p className="text-sm text-muted-foreground">{COPY.numberingFinancialYear(preview.fy)}</p>}
    </div>
  )
}

/** What the generic screen needs to know about this area. */
export const documentNumbersKind: PolicyKind<DocumentNumbersDraft> = {
  read: (raw: PolicyPayload | null, detail) => readDraft(raw, detail.settings),
  clean: cleanDraft,
  same: sameDraft,
  firstView: () => null,
  viewOfPath: () => null,
  focus: () => ({ id: null, name: null, daysPerYear: null, hasRule: true }),
  cycleMonth: () => null,
  Form: DocumentNumbersForm,
  Preview: DocumentNumbersPreview,
  byPerson: false,
  saveNote: COPY.numberingSaveNote,
}

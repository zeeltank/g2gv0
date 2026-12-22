'use client'

/**
 * Master setup: "Performance rating scale", the fifth area. One group, one number, no tabs.
 *
 *   - "Rating scale": how many points a NEW review cycle is rated on (3 to 10). A cycle can still choose its own scale, and a review already made keeps the scale it was made on.
 *
 * A box the server does not list is not drawn (the server decides what can be set). What the server refuses (a number outside what it takes) comes back as a sentence for its field
 * and is shown under that field.
 * "What this does" shows the server's own worked examples ("A rating of 4 out of 7 is Meets."). The word of a rating is never worked out here: the server words every rating, so the
 * screen and the screens that show a rating can never disagree. The scale is the same for everybody, so no person can be named in the panel.
 */

import { useId } from 'react'
import {
  POINTS_PATH,
  acceptDefaults,
  cleanDraft,
  ratingText,
  readDraft,
  readPreview,
  sameDraft,
  withPoints,
  type RatingScaleDraft,
} from '@/lib/master-setup/rating-scale'
import type { PolicyPayload } from '@/types/master-setup'
import { COPY } from './copy'
import type { PolicyFormProps, PolicyKind, PolicyPreviewProps } from './policy-kind'
import { DaysInput, RuleRow } from './rule-controls'

export function RatingScaleForm({ draft, onChange, errors, disabled }: PolicyFormProps<RatingScaleDraft>) {
  const uid = useId()

  if (!draft.listed.points) return <p className="text-sm text-muted-foreground">{COPY.ratingNothingToSet}</p>

  return (
    <div className="space-y-6">
      {draft.fromDefaults && (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">{COPY.ratingNothingSaved(draft.default_points)}</p>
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

      <section aria-labelledby={`${uid}-scale`} className="space-y-1">
        <h3 id={`${uid}-scale`} className="text-sm font-semibold text-foreground">{COPY.ratingGroup}</h3>
        <div className="divide-y divide-border border-y border-border">
          <RuleRow label={COPY.ratingPointsLabel} hint={COPY.ratingPointsHint(draft.bounds.min, draft.bounds.max)} error={errors[POINTS_PATH]}>
            {(ids) => (
              <DaysInput
                label={COPY.ratingPointsLabel}
                value={draft.default_points}
                integer
                onValue={(value) => onChange(withPoints(draft, value ?? draft.default_points))}
                unit={COPY.ratingPointsUnit(draft.default_points)}
                disabled={disabled}
                invalid={Boolean(errors[POINTS_PATH])}
                describedBy={ids.describedBy}
                fieldPath={POINTS_PATH}
              />
            )}
          </RuleRow>
        </div>
      </section>
    </div>
  )
}

/** "What this does" for this area: what the middle and the top rating of the scale on screen come to, in the server's own words. */
export function RatingScalePreview({ result }: PolicyPreviewProps) {
  const { examples, points } = readPreview(result)

  if (examples.length === 0) return null

  return (
    <div aria-live="polite" aria-atomic="true">
      <ul className="space-y-1.5 text-sm text-foreground">
        {examples.map((example) => (
          <li key={`${example.rating}:${example.label}`}>
            {points === null ? COPY.ratingExample(ratingText(example.rating), example.label) : COPY.ratingExampleOutOf(ratingText(example.rating), points, example.label)}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** What the generic screen needs to know about this area. */
export const ratingScaleKind: PolicyKind<RatingScaleDraft> = {
  read: (raw: PolicyPayload | null, detail) => readDraft(raw, detail.settings),
  clean: cleanDraft,
  same: sameDraft,
  firstView: () => null,
  viewOfPath: () => null,
  focus: () => ({ id: null, name: null, daysPerYear: null, hasRule: true }),
  cycleMonth: () => null,
  Form: RatingScaleForm,
  Preview: RatingScalePreview,
  byPerson: false,
  saveNote: COPY.ratingSaveNote,
}

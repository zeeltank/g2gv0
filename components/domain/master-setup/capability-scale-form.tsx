'use client'

/**
 * Master setup: "Capability scale and scoring", the fourth area. One group, no tabs.
 *
 *   - "Score to level": the lowest score (in percent) that gives each of Levels 5, 4, 3 and 2, a line that says everything below Level 2 is Level 1, and how many scored questions
 *     are needed before a level is proposed. The scale is five levels and that is fixed; the level WORDS are not set here, and a quiet link goes to where they are.
 *
 * A box the server does not list is not drawn (the server decides what can be set). What the server refuses (a score that is not below the one above it, a minimum of 0) comes back
 * as a sentence for its field and is shown under that field.
 * "What this does" shows the server's own worked examples ("A score of 95% is Level 5."). The level of a score is never worked out here: the server scores a test, so the screen
 * and the tests that get a level can never disagree.
 */

import { useId } from 'react'
import Link from 'next/link'
import {
  BAND_LEVELS,
  LEVEL_NAMES_HREF,
  MIN_QUESTIONS_PATH,
  acceptDefaults,
  bandPath,
  cleanDraft,
  percentText,
  readDraft,
  readPreview,
  sameDraft,
  withBand,
  withMinQuestions,
  type CapabilityScaleDraft,
} from '@/lib/master-setup/capability-scale'
import type { PolicyPayload } from '@/types/master-setup'
import { COPY, joinWords } from './copy'
import type { PolicyFormProps, PolicyKind, PolicyPreviewProps } from './policy-kind'
import { DaysInput, RuleRow } from './rule-controls'

export function CapabilityScaleForm({ draft, onChange, errors, disabled }: PolicyFormProps<CapabilityScaleDraft>) {
  const uid = useId()
  const levels = BAND_LEVELS.filter((level) => draft.listed.bands[level])

  if (levels.length === 0 && !draft.listed.minQuestions) return <p className="text-sm text-muted-foreground">{COPY.capabilityNothingToSet}</p>

  return (
    <div className="space-y-6">
      {draft.fromDefaults && (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">
            {COPY.capabilityNothingSaved(joinWords(BAND_LEVELS.map((level) => percentText(draft.bands[level]))), draft.min_questions)}
          </p>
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

      <section aria-labelledby={`${uid}-score`} className="space-y-1">
        <h3 id={`${uid}-score`} className="text-sm font-semibold text-foreground">{COPY.capabilityScoreGroup}</h3>
        {levels.length > 0 && <p className="text-sm text-muted-foreground">{COPY.capabilityScoreHint}</p>}
        <div className="divide-y divide-border border-y border-border">
          {levels.map((level, index) => {
            const path = bandPath(level)
            // A sentence about the bands as a whole ("bands") is shown under the first box.
            const messages = [errors[path], index === 0 ? errors.bands : undefined]

            return (
              <RuleRow key={level} label={COPY.capabilityLevelFrom(level)} error={messages}>
                {(ids) => (
                  <DaysInput
                    label={COPY.capabilityPercentLabel(level)}
                    value={draft.bands[level]}
                    onValue={(value) => onChange(withBand(draft, level, value ?? draft.bands[level]))}
                    unit={COPY.capabilityUnitPercent}
                    disabled={disabled}
                    invalid={messages.some(Boolean)}
                    describedBy={ids.describedBy}
                    fieldPath={path}
                  />
                )}
              </RuleRow>
            )
          })}

          {levels.length > 0 && <p className="py-3 text-sm text-muted-foreground">{COPY.capabilityBelow}</p>}

          {draft.listed.minQuestions && (
            <RuleRow label={COPY.capabilityMinLabel} hint={COPY.capabilityMinHint} error={errors[MIN_QUESTIONS_PATH]}>
              {(ids) => (
                <DaysInput
                  label={COPY.capabilityMinLabel}
                  value={draft.min_questions}
                  integer
                  onValue={(value) => onChange(withMinQuestions(draft, value ?? draft.min_questions))}
                  unit={COPY.capabilityMinUnit(draft.min_questions)}
                  disabled={disabled}
                  invalid={Boolean(errors[MIN_QUESTIONS_PATH])}
                  describedBy={ids.describedBy}
                  fieldPath={MIN_QUESTIONS_PATH}
                />
              )}
            </RuleRow>
          )}
        </div>
      </section>

      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">{COPY.capabilityNamesNote}</p>
        <Link
          href={LEVEL_NAMES_HREF}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-10 items-center text-sm font-medium text-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-8"
        >
          {COPY.capabilityNamesOpen}
        </Link>
      </div>
    </div>
  )
}

/** "What this does" for this area: what a score of 95, 80, 65, 45 and 20 percent comes to, and what happens with too few questions, in the server's own answer. */
export function CapabilityScalePreview({ result }: PolicyPreviewProps) {
  const { examples, minQuestions } = readPreview(result)

  if (examples.length === 0 && minQuestions === null) return null

  return (
    <div aria-live="polite" aria-atomic="true">
      <ul className="space-y-1.5 text-sm text-foreground">
        {examples.map((example) => (
          <li key={`${example.percent}:${example.level}`}>{COPY.capabilityExample(percentText(example.percent), example.level)}</li>
        ))}
        {minQuestions !== null && <li>{COPY.capabilityExampleMin(minQuestions)}</li>}
      </ul>
    </div>
  )
}

/** What the generic screen needs to know about this area. */
export const capabilityScaleKind: PolicyKind<CapabilityScaleDraft> = {
  read: (raw: PolicyPayload | null, detail) => readDraft(raw, detail.settings),
  clean: cleanDraft,
  same: sameDraft,
  firstView: () => null,
  viewOfPath: () => null,
  focus: () => ({ id: null, name: null, daysPerYear: null, hasRule: true }),
  cycleMonth: () => null,
  Form: CapabilityScaleForm,
  Preview: CapabilityScalePreview,
  byPerson: false,
  saveNote: COPY.capabilitySaveNote,
}

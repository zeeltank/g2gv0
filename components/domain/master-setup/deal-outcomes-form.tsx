'use client'

/**
 * Master setup: "Won and lost stages", the twelfth area. One group, no tabs.
 *
 *   - "Counts as won": a drop-down of the stages of the shared stage list. A deal that moves into the chosen stage makes the company a customer.
 *   - "Counts as lost": a second drop-down of the same stages. A deal that moves into it needs a reason. It cannot be the stage that counts as won; the server says so under the box.
 *   - "Use these values": until something is saved the boxes hold today's two words; the button saves them as the organisation's own choice without changing a box.
 *
 * The stages in both boxes are the server's list (`detail.pickers.stages`), in its order, with the words people read for each: nothing is typed and no stage is named here. A box that holds a
 * stage the list has dropped since it was chosen shows it under its own words and says it is no longer in the list, so a box never shows a stage it does not hold. What the server refuses (a
 * stage that is not in the list, the same stage twice) comes back as a sentence for its box and is shown under it.
 * "What this does" shows the server's own sentences about the two stages and about the deals that would count differently, with the three counts. Which stage means what, and how many deals
 * are in a stage, is never worked out here: the server's one reader answers for the pipeline, the reports, the automations and this panel, so the screen and the pipeline can never disagree.
 * The stages are the organisation's, the same for everybody, so no person can be named in the panel. The line beside Save says that reports and automations made before the change keep their
 * own words. Nothing on this screen moves a deal.
 */

import { useId } from 'react'
import {
  LOST_PATH,
  WON_PATH,
  acceptDefaults,
  anyListed,
  choicesFor,
  cleanDraft,
  readDraft,
  readPreview,
  sameDraft,
  withLost,
  withWon,
  type DealOutcomesDraft,
} from '@/lib/master-setup/deal-outcomes'
import type { PolicyPayload } from '@/types/master-setup'
import { COPY } from './copy'
import type { PolicyFormProps, PolicyKind, PolicyPreviewProps } from './policy-kind'
import { ChoiceSelect, RuleRow } from './rule-controls'

const BUTTON =
  'inline-flex min-h-10 items-center rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-8'

/** The note under a box: what the box is for, and, when it holds a stage the server's list does not, that it is no longer in it. */
function hintOf(draft: DealOutcomesDraft, stage: string, hint: string): string {
  const listed = draft.stages.some((choice) => choice.value === stage)

  return listed || draft.stages.length === 0 ? hint : `${hint} ${COPY.outcomesGone(stage)}`
}

export function DealOutcomesForm({ draft, onChange, errors, disabled }: PolicyFormProps<DealOutcomesDraft>) {
  const uid = useId()

  if (!anyListed(draft.listed)) return <p className="text-sm text-muted-foreground">{COPY.outcomesNothingToSet}</p>

  const wonLabel = draft.stages.find((choice) => choice.value === draft.won_stage)?.label ?? draft.won_stage
  const lostLabel = draft.stages.find((choice) => choice.value === draft.lost_stage)?.label ?? draft.lost_stage

  return (
    <div className="space-y-6">
      {draft.fromDefaults && (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">{COPY.outcomesNothingSaved(wonLabel, lostLabel)}</p>
          {!disabled && (
            <button type="button" onClick={() => onChange(acceptDefaults(draft))} className={BUTTON}>
              {COPY.useTheseValues}
            </button>
          )}
        </div>
      )}

      <section aria-labelledby={`${uid}-group`} className="space-y-1">
        <h3 id={`${uid}-group`} className="text-sm font-semibold text-foreground">{COPY.outcomesGroup}</h3>
        <div className="divide-y divide-border border-y border-border">
          {draft.listed.won && (
            <RuleRow label={COPY.outcomesWonLabel} hint={hintOf(draft, draft.won_stage, COPY.outcomesWonHint)} error={errors[WON_PATH]}>
              {(ids) => (
                <ChoiceSelect
                  label={COPY.outcomesWonBox}
                  value={draft.won_stage}
                  options={choicesFor(draft, draft.won_stage)}
                  onValue={(stage) => onChange(withWon(draft, stage))}
                  disabled={disabled}
                  invalid={Boolean(errors[WON_PATH])}
                  describedBy={ids.describedBy}
                  fieldPath={WON_PATH}
                  className="min-w-48"
                />
              )}
            </RuleRow>
          )}

          {draft.listed.lost && (
            <RuleRow label={COPY.outcomesLostLabel} hint={hintOf(draft, draft.lost_stage, COPY.outcomesLostHint)} error={errors[LOST_PATH]}>
              {(ids) => (
                <ChoiceSelect
                  label={COPY.outcomesLostBox}
                  value={draft.lost_stage}
                  options={choicesFor(draft, draft.lost_stage)}
                  onValue={(stage) => onChange(withLost(draft, stage))}
                  disabled={disabled}
                  invalid={Boolean(errors[LOST_PATH])}
                  describedBy={ids.describedBy}
                  fieldPath={LOST_PATH}
                  className="min-w-48"
                />
              )}
            </RuleRow>
          )}
        </div>
        <p className="pt-1 text-sm text-muted-foreground">{COPY.outcomesOpenNote}</p>
      </section>
    </div>
  )
}

/** "What this does" for this area: the server's sentences about the deals that would count differently, and the three counts, in the server's own answer. */
export function DealOutcomesPreview({ result }: PolicyPreviewProps) {
  const { counts, notes } = readPreview(result)

  if (counts === null && notes.length === 0) return null

  const changes = counts !== null && (counts.toWon > 0 || counts.toLost > 0 || counts.toOpen > 0)

  return (
    <div aria-live="polite" aria-atomic="true" className="space-y-3">
      {notes.length > 0 && (
        <ul className="space-y-1.5 text-sm text-foreground">
          {notes.map((note, index) => (
            <li key={`${index}:${note}`}>{note}</li>
          ))}
        </ul>
      )}

      {counts !== null && (
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-foreground">{COPY.outcomesCountsTitle}</p>
          {changes ? (
            <ul className="space-y-1 text-sm text-foreground tabular-nums">
              <li>{COPY.outcomesCountWon(counts.toWon)}</li>
              <li>{COPY.outcomesCountLost(counts.toLost)}</li>
              <li>{COPY.outcomesCountOpen(counts.toOpen)}</li>
            </ul>
          ) : (
            <p className="text-sm text-foreground">{COPY.outcomesNoChange}</p>
          )}
        </div>
      )}
    </div>
  )
}

/** What the generic screen needs to know about this area. */
export const dealOutcomesKind: PolicyKind<DealOutcomesDraft> = {
  read: (raw: PolicyPayload | null, detail) => readDraft(raw, detail.settings, detail.pickers),
  clean: cleanDraft,
  same: sameDraft,
  firstView: () => null,
  viewOfPath: () => null,
  focus: () => ({ id: null, name: null, daysPerYear: null, hasRule: true }),
  cycleMonth: () => null,
  Form: DealOutcomesForm,
  Preview: DealOutcomesPreview,
  byPerson: false,
  saveNote: COPY.outcomesSaveNote,
}

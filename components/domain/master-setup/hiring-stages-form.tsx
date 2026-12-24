'use client'

/**
 * Master setup: "Hiring stages", the seventh area. One group, no tabs.
 *
 *   - "Words for each step": seven rows in the fixed order (Applied, Screened, Assessment, Interview, Offer, Hired, Rejected). Each row names the step, says in one plain line what the
 *     step means, and has ONE box for the organisation's word for it. An empty box keeps the standard word, which the box shows. The steps, their order and their meaning are fixed:
 *     nothing here adds, removes or reorders a step.
 *
 * A box the server does not list is not drawn (the server decides what can be set). What the server refuses (a word that is too long, one with a `<` or `>`, the same word on two
 * steps) comes back as a sentence for its box and is shown under that box.
 * "What this does" shows the server's own answer: the seven words in order, and where a stored status falls ("A candidate marked Shortlisted is in Screened."). Which step a status is
 * in is never worked out here: the server's one reader answers for the board, the reports and the candidate's own page, so the screen and those can never disagree. The words are the
 * same for everybody, so no person can be named in the panel.
 */

import { useId } from 'react'
import {
  LABELS_PATH,
  STAGE_KEYS,
  acceptDefaults,
  cleanDraft,
  labelPath,
  readDraft,
  readPreview,
  sameDraft,
  withLabel,
  type HiringStagesDraft,
} from '@/lib/master-setup/hiring-stages'
import type { PolicyPayload } from '@/types/master-setup'
import { COPY, joinWords } from './copy'
import type { PolicyFormProps, PolicyKind, PolicyPreviewProps } from './policy-kind'
import { RuleRow } from './rule-controls'

const WORD_BOX =
  'h-10 w-full max-w-xs rounded-lg border border-input bg-transparent px-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-primary/50 focus-visible:ring-4 focus-visible:ring-primary/10 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive sm:h-8'

export function HiringStagesForm({ draft, onChange, errors, disabled }: PolicyFormProps<HiringStagesDraft>) {
  const uid = useId()
  const stages = STAGE_KEYS.filter((stage) => draft.listed[stage])

  if (stages.length === 0) return <p className="text-sm text-muted-foreground">{COPY.hiringNothingToSet}</p>

  return (
    <div className="space-y-6">
      {draft.fromDefaults && (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">{COPY.hiringNothingSaved(joinWords(stages.map((stage) => draft.defaults[stage])))}</p>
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

      <section aria-labelledby={`${uid}-words`} className="space-y-1">
        <h3 id={`${uid}-words`} className="text-sm font-semibold text-foreground">{COPY.hiringGroup}</h3>
        <p className="text-sm text-muted-foreground">{COPY.hiringGroupHint(draft.max)}</p>
        <div className="divide-y divide-border border-y border-border">
          {stages.map((stage, index) => {
            const path = labelPath(stage)
            // A sentence about the words as a whole ("labels") is shown under the first box.
            const messages = [errors[path], index === 0 ? errors[LABELS_PATH] : undefined]

            return (
              <RuleRow key={stage} label={draft.defaults[stage]} hint={COPY.hiringMeaning[stage]} error={messages}>
                {(ids) => (
                  <input
                    type="text"
                    autoComplete="off"
                    name={path}
                    className={WORD_BOX}
                    aria-label={COPY.hiringWordLabel(draft.defaults[stage])}
                    aria-invalid={messages.some(Boolean) || undefined}
                    aria-describedby={ids.describedBy}
                    data-field={path}
                    placeholder={draft.defaults[stage]}
                    maxLength={draft.max}
                    disabled={disabled}
                    value={draft.labels[stage]}
                    onChange={(event) => onChange(withLabel(draft, stage, event.target.value))}
                  />
                )}
              </RuleRow>
            )
          })}
        </div>
      </section>
    </div>
  )
}

/** "What this does" for this area: the seven words in order, and where a stored status falls, in the server's own answer. */
export function HiringStagesPreviewBody({ result }: PolicyPreviewProps) {
  const { words, examples } = readPreview(result)

  if (words.length === 0 && examples.length === 0) return null

  return (
    <div aria-live="polite" aria-atomic="true" className="space-y-3">
      {words.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-foreground">{COPY.hiringOrderTitle}</p>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-foreground">
            {words.map(({ stage, word }) => (
              <li key={stage}>{word}</li>
            ))}
          </ol>
        </div>
      )}
      {examples.length > 0 && (
        <ul className="space-y-1.5 text-sm text-foreground">
          {examples.map((example, index) => (
            <li key={index}>{'sentence' in example ? example.sentence : COPY.hiringExample(example.status, example.word)}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** What the generic screen needs to know about this area. */
export const hiringStagesKind: PolicyKind<HiringStagesDraft> = {
  read: (raw: PolicyPayload | null, detail) => readDraft(raw, detail.settings),
  clean: cleanDraft,
  same: sameDraft,
  firstView: () => null,
  viewOfPath: () => null,
  focus: () => ({ id: null, name: null, daysPerYear: null, hasRule: true }),
  cycleMonth: () => null,
  Form: HiringStagesForm,
  Preview: HiringStagesPreviewBody,
  byPerson: false,
  saveNote: COPY.hiringSaveNote,
}

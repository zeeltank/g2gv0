'use client'

import { useProficiencyNames } from '@/hooks/use-proficiency-names'
import type { CandidateAssessmentCompetencyApi } from '@/types/recruitment'
import { FIT_HELP, competencyReading, fitText } from './assessment-format'

/**
 * WHAT A CANDIDATE'S PAPER SAYS ABOUT EACH COMPETENCY THE ROLE ASKS FOR (Talent round 2, 25 Dec 2026).
 *
 * One row per competency of the paper: the level the candidate reached against the level the role requires, on the same one-to-five scale Competency Management uses and in the
 * organisation's own words for the levels (`useProficiencyNames`). The bar is never the only thing that says it: every row also says, in words, whether the requirement is met, below,
 * or not measured yet. A competency that could not be measured (an answer still waits for a mark) is "not measured yet", never a zero and never a short bar.
 *
 * Draws nothing for a paper with no competency (written from the skills catalogue, or a server that does not send them).
 */
export function AssessmentCompetencyBars({
  competencies,
  fitPercent,
  awaiting,
  names: givenNames,
  detail = 'full',
  hideFit = false,
}: {
  competencies: CandidateAssessmentCompetencyApi[]
  fitPercent: number | null | undefined
  /** Answers still waiting for a mark: the levels are not final while there are any. */
  awaiting: number
  /**
   * The words for the levels, when the caller already has them. Without it the organisation's own words are read through `useProficiencyNames`, which needs a signed-in context: a page with
   * none (an outside interviewer's) passes the words it was given, or nothing, and gets the five default words.
   */
  names?: Record<number, string>
  /** `band` leaves out the percent of marks beside each competency: an interviewer reads levels and gaps, never marks. Anything else (the default) is the full result. */
  detail?: 'full' | 'band'
  /** Leaves out "Fit to the role", a figure an interviewer is not given. */
  hideFit?: boolean
}) {
  const fetchedNames = useProficiencyNames()
  const names = givenNames ?? fetchedNames

  if (competencies.length === 0) return null

  return (
    <section aria-label="Competency result" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-sm font-medium text-foreground">Competencies</h3>
        {!hideFit && (
          <p className="text-xs text-muted-foreground" title={FIT_HELP}>
            Fit to the role <span className="font-medium tabular-nums text-foreground">{fitText(fitPercent)}</span>
            <span className="sr-only">. {FIT_HELP}.</span>
          </p>
        )}
      </div>

      <ul className="space-y-3">
        {competencies.map((competency) => {
          const reading = competencyReading(competency, names)

          return (
            <li key={competency.competency_id} className="space-y-1.5" data-testid="competency-row">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <span className="text-sm text-foreground">
                  {competency.name}
                  {competency.is_mandatory && <span className="ml-2 text-xs text-muted-foreground">Mandatory</span>}
                </span>
                {detail !== 'band' && (
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {competency.score_percent === null ? 'No marks yet' : `${Math.round(competency.score_percent)}% of the marks`}
                  </span>
                )}
              </div>

              <div
                role="meter"
                aria-label={`${competency.name}: ${reading.levelText}. ${reading.requiredText}.`}
                aria-valuemin={0}
                aria-valuemax={5}
                aria-valuenow={competency.level ?? 0}
                aria-valuetext={`${reading.levelText}. ${reading.verdict}.`}
                className="relative h-2 w-full rounded-full bg-muted"
              >
                {reading.levelWidth !== null && <div className="h-full rounded-full bg-primary" style={{ width: `${reading.levelWidth}%` }} />}
                {reading.requiredMarker !== null && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1 h-4 w-0.5 rounded-full bg-foreground"
                    style={{ left: `calc(${reading.requiredMarker}% - 1px)` }}
                  />
                )}
              </div>

              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs">
                <span className="text-foreground">
                  {reading.levelText}. {reading.verdict}.
                </span>
                <span className="text-muted-foreground">{reading.requiredText}</span>
              </div>
            </li>
          )
        })}
      </ul>

      {awaiting > 0 && (
        <p className="text-xs text-muted-foreground">
          {awaiting === 1 ? '1 answer still needs' : `${awaiting} answers still need`} marking, so these levels are not final.
        </p>
      )}
    </section>
  )
}

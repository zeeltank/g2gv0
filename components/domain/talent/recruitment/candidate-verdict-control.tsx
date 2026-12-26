'use client'

import { useId, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { recruitmentService } from '@/services/talent/recruitment'
import type { CandidateReportVerdictApi, LaravelId, ShortlistDecision, ShortlistDecisionResultApi } from '@/types/recruitment'
import { DECISION_CHOICES, decisionState } from './candidate-report-format'

/** The longest reason the server keeps. */
export const REASON_LIMIT = 500

/**
 * THE SHORTLIST DECISION OF A CANDIDATE (Talent interviewer programme, wave 1, 26 Dec 2026): Move to interview, Hold or Do not move forward, with an optional reason, and a way to take
 * the decision back.
 *
 * Drawn for HR, a recruiter and the administrator only: the server refuses everybody else, and the screen that holds this control hides the whole report from a person it refuses.
 *
 * What it says on purpose, in one plain sentence under the choice: "Move to interview" moves the candidate to Interview Scheduled only when they are in Assessment, and "Do not move
 * forward" does NOT reject the candidate (Reject stays a button of the board). Nothing here is ever sent without a person pressing Save or Clear.
 *
 * The parent gives this control a `key` made from the saved decision, so what a person sees always starts from what is stored.
 */
export function CandidateVerdictControl({
  applicationId,
  verdict,
  onSaved,
}: {
  applicationId: LaravelId
  verdict: CandidateReportVerdictApi
  /** Called after the server accepted the change, with its sentence for the person. */
  onSaved: (result: ShortlistDecisionResultApi, message: string) => void
}) {
  const name = useId()
  const reasonId = useId()
  const helpId = useId()
  const [choice, setChoice] = useState<ShortlistDecision | null>(verdict.value)
  const [reason, setReason] = useState(verdict.reason ?? '')
  const [busy, setBusy] = useState<'save' | 'clear' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { canSave, canClear } = decisionState(verdict, choice, reason)

  async function send(decision: ShortlistDecision | null, kind: 'save' | 'clear') {
    setBusy(kind)
    setError(null)

    try {
      const response = await recruitmentService.setShortlistDecision(applicationId, { decision, reason: decision ? reason : undefined })
      onSaved(response.data, response.message)
    } catch (cause) {
      // the server's own sentence ("This needs a database update that has not been applied yet.", "The reason can be at most 500 characters.") is what a person can act on
      setError(cause instanceof Error ? cause.message : 'The decision could not be saved. Try again.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <form
      className="flex flex-col gap-4"
      aria-label="Shortlist decision"
      onSubmit={(event) => {
        event.preventDefault()
        if (canSave && busy === null) void send(choice, 'save')
      }}
    >
      <fieldset className="flex flex-col gap-2" disabled={busy !== null}>
        <legend className="sr-only">Choose what happens next with this candidate</legend>
        {DECISION_CHOICES.map((option) => {
          const id = `${name}-${option.value}`

          return (
            <label
              key={option.value}
              htmlFor={id}
              className="flex min-h-6 cursor-pointer items-start gap-3 rounded-md border border-border bg-card p-3 focus-within:ring-2 focus-within:ring-ring"
            >
              <input
                id={id}
                type="radio"
                name={name}
                value={option.value}
                checked={choice === option.value}
                onChange={() => setChoice(option.value)}
                className="mt-0.5 size-4 shrink-0 accent-primary"
              />
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm font-medium text-foreground">{option.label}</span>
                <span className="text-xs text-muted-foreground">{option.help}</span>
              </span>
            </label>
          )
        })}
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={reasonId} className="text-sm font-medium text-foreground">
          Reason <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <Textarea
          id={reasonId}
          value={reason}
          maxLength={REASON_LIMIT}
          rows={3}
          disabled={busy !== null}
          aria-describedby={helpId}
          onChange={(event) => setReason(event.target.value)}
        />
        <p id={helpId} className="text-xs text-muted-foreground tabular-nums">
          {reason.length} of {REASON_LIMIT} characters.
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded-md border border-destructive/40 bg-card px-3 py-2 text-sm text-foreground">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={!canSave || busy !== null}>
          {busy === 'save' && <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          {busy === 'save' ? 'Saving' : 'Save decision'}
        </Button>
        {canClear && (
          <Button type="button" size="sm" variant="outline" disabled={busy !== null} onClick={() => void send(null, 'clear')}>
            {busy === 'clear' && <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
            {busy === 'clear' ? 'Clearing' : 'Clear decision'}
          </Button>
        )}
      </div>
    </form>
  )
}

'use client'

/**
 * THE SCORECARD FORM: what an interviewer fills in for ONE interview (Talent interviewer programme, wave 2, 26 Dec 2026, slice S4).
 *
 * The same component serves every door: it is given the form as the server proposes it (`MyScorecard`) and an `InterviewTransport` to save and submit through, and knows nothing of tokens,
 * routes or who is calling. The employee's own "My interviews" passes `myInterviewsService.transport(id)`; HR on behalf of somebody and an outside guest pass theirs.
 *
 *   - the criteria are the server's (at most five, a competency of the role or the default five); each is rated in the organisation's OWN five words or left "Not assessed", with an optional
 *     short note. The name of a criterion is never typed here;
 *   - the overall recommendation is four labelled choices (nothing is pre-chosen), then a comment of at least ten characters, then optional strengths and concerns;
 *   - a DRAFT saves by itself a moment after the last change and says so ("Saving", then "Saved"); Submit sends the whole form once. A submitted scorecard can be changed for a while
 *     ("You can still change it"), says "Edited" once it has been, and after that is locked;
 *   - "I did not attend" is a separate, quiet action and takes back with "I did attend". It never opens anybody else's scorecard (the server decides that).
 * Nothing here is shown by colour alone, every control has a visible label, and every failure is the server's own plain sentence.
 */

import * as React from 'react'
import { Check } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { describeMyTalentFailure } from '@/services/talent/me'
import type { InterviewTransport, MyScorecard, RecommendationValue, ScorecardAnswer, ScorecardInput } from '@/types/my-interviews'
import { levelOption, levelWords, recommendationWords, unavailableSentence } from './scorecard-format'

/** What is on the screen: the ratings by criterion, the overall and the three texts. Kept apart from what the server last said so typing is never overwritten by an answer. */
interface Draft {
  levels: Record<string, number | null>
  notes: Record<string, string>
  recommendation: RecommendationValue | null
  comments: string
  strengths: string
  concerns: string
}

function draftOf(card: MyScorecard): Draft {
  return {
    levels: Object.fromEntries(card.criteria.map((criterion) => [criterion.key, criterion.level])),
    notes: Object.fromEntries(card.criteria.map((criterion) => [criterion.key, criterion.note])),
    recommendation: card.recommendation,
    comments: card.comments,
    strengths: card.strengths,
    concerns: card.concerns,
  }
}

/** What goes to the server: the keys and the words typed, never a name or a requirement (those are the server's). */
export function scorecardInputOf(card: MyScorecard, draft: Draft): ScorecardInput {
  return {
    ratings: card.criteria.map((criterion) => ({ key: criterion.key, level: draft.levels[criterion.key] ?? null, note: (draft.notes[criterion.key] ?? '').trim() })),
    recommendation: draft.recommendation,
    comments: draft.comments.trim(),
    strengths: draft.strengths.trim(),
    concerns: draft.concerns.trim(),
  }
}

/** What stops a submission, in one plain sentence, or null: the same three rules the server checks, so a person is told before they press. */
export function scorecardProblem(input: ScorecardInput, minComment: number): string | null {
  if (!input.ratings.some((rating) => rating.level !== null)) return 'Rate at least one criterion before you submit.'
  if (input.recommendation === null) return 'Choose your overall recommendation before you submit.'
  if (input.comments.length < minComment) return `Write a comment of at least ${minComment} characters before you submit.`
  return null
}

const FIELD = 'w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

export interface InterviewScorecardFormProps {
  scorecard: MyScorecard
  transport: InterviewTransport
  /** Called once a submission was accepted, so the brief can reload: the others' scorecards and the decision's reason open up. */
  onSubmitted?: () => void
  /** Called with the form as the server says it stands, after every answer. */
  onChange?: (scorecard: MyScorecard) => void
  /** A draft saves itself after a pause (default). HR typing for somebody turns it off and presses the buttons. */
  autosave?: boolean
  /** The pause after the last change, in milliseconds. */
  autosaveMs?: number
}

export function InterviewScorecardForm({ scorecard, transport, onSubmitted, onChange, autosave = true, autosaveMs = 1500 }: InterviewScorecardFormProps) {
  const [card, setCard] = React.useState(scorecard)
  const [draft, setDraft] = React.useState<Draft>(() => draftOf(scorecard))
  const [phase, setPhase] = React.useState<'idle' | 'saving' | 'saved' | 'failed'>('idle')
  const [said, setSaid] = React.useState<string | null>(null)
  const [problem, setProblem] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const draftRef = React.useRef(draft)
  const cardRef = React.useRef(card)
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null)

  React.useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  const accept = (answer: ScorecardAnswer, resetTexts: boolean) => {
    if (!answer.scorecard) return
    cardRef.current = answer.scorecard
    setCard(answer.scorecard)
    onChange?.(answer.scorecard)

    if (resetTexts) {
      const next = draftOf(answer.scorecard)
      draftRef.current = next
      setDraft(next)
    }
  }

  const fail = (cause: unknown, fallback: string) => describeMyTalentFailure(cause, fallback).message

  const persist = async () => {
    timer.current = null
    setPhase('saving')

    try {
      accept(await transport.save(scorecardInputOf(cardRef.current, draftRef.current)), false)
      setPhase('saved')
    } catch (cause) {
      setPhase('failed')
      setProblem(fail(cause, 'Your changes could not be saved. They are still on this page.'))
    }
  }

  const change = (patch: Partial<Draft>) => {
    const next = { ...draftRef.current, ...patch }
    draftRef.current = next
    setDraft(next)
    setProblem(null)
    setSaid(null)

    // a submitted scorecard is changed on purpose, with its own button; only a draft saves by itself
    if (autosave && cardRef.current.status !== 'submitted') {
      if (timer.current) clearTimeout(timer.current)
      setPhase('idle')
      timer.current = setTimeout(() => void persist(), Math.max(0, autosaveMs))
    }
  }

  const send = async (kind: 'submit' | 'amend') => {
    const input = scorecardInputOf(cardRef.current, draftRef.current)
    const refusal = scorecardProblem(input, card.min_comment)

    if (refusal) {
      setProblem(refusal)
      return
    }

    if (timer.current) clearTimeout(timer.current)
    setBusy(true)
    setProblem(null)
    setSaid(null)

    try {
      const answer = kind === 'submit' ? await transport.submit(input) : await transport.save(input)
      accept(answer, true)
      setPhase('idle')
      setSaid(answer.message)
      if (kind === 'submit') onSubmitted?.()
    } catch (cause) {
      setProblem(fail(cause, kind === 'submit' ? 'Your scorecard could not be submitted. It is still on this page.' : 'Your changes could not be saved. They are still on this page.'))
    } finally {
      setBusy(false)
    }
  }

  const attend = async (attended: boolean) => {
    if (!transport.attendance) return
    if (timer.current) clearTimeout(timer.current)
    setBusy(true)
    setProblem(null)

    try {
      const answer = await transport.attendance(attended)
      accept(answer, true)
      setSaid(answer.message)
      if (answer.scorecard === null) setCard((current) => ({ ...current, available: attended, reason: attended ? null : 'did_not_attend' }))
    } catch (cause) {
      setProblem(fail(cause, 'That could not be saved. Try again.'))
    } finally {
      setBusy(false)
    }
  }

  const submitted = card.status === 'submitted'
  const editable = card.available && (!submitted || card.can_amend)

  // the person cannot write now: say why in a sentence, and (for "did not attend") let them take it back
  if (!editable && !submitted) {
    return (
      <div className="space-y-3">
        <p role="status" className="rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground">{unavailableSentence(card)}</p>
        {card.reason === 'did_not_attend' && transport.attendance ? (
          <Button variant="outline" size="sm" onClick={() => void attend(true)} disabled={busy}>I did attend</Button>
        ) : null}
        <p role="alert" className="text-sm text-foreground empty:hidden">{problem}</p>
      </div>
    )
  }

  // submitted and locked: what they wrote, as words, and nothing to press
  if (submitted && !card.can_amend) {
    return (
      <div className="space-y-4">
        <p role="status" className="rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground">
          Your scorecard is in{card.edited ? ' (Edited)' : ''}. It is locked: it was submitted more than {card.edit_window_hours} hours ago. Ask HR to send it back if it needs to change.
        </p>
        <ReadOnlyCard card={card} />
      </div>
    )
  }

  return (
    <form
      className="space-y-5"
      aria-label="Your scorecard"
      onSubmit={(event) => {
        event.preventDefault()
        void send(submitted ? 'amend' : 'submit')
      }}
    >
      {submitted ? (
        <p role="status" className="rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground">
          Your scorecard is in{card.edited ? ' (Edited)' : ''}. You can still change it. It locks {card.edit_window_hours} hours after you submitted it.
        </p>
      ) : null}
      {card.entered_by_hr ? <p className="text-sm text-muted-foreground">This scorecard was entered for you by HR.</p> : null}

      <div className="space-y-4">
        {card.criteria.map((criterion) => (
          <fieldset key={criterion.key} className="space-y-2 rounded-lg border border-border p-4">
            <legend className="px-1 text-sm font-medium text-foreground">{criterion.name}</legend>
            {criterion.required_level !== null ? (
              <p className="text-xs text-muted-foreground">The role asks for level {criterion.required_level}: {levelWords(criterion.required_level, card.scale)}.</p>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor={`rate-${criterion.key}`} className="text-xs text-muted-foreground">Rating</label>
                <select
                  id={`rate-${criterion.key}`}
                  className={`${FIELD} h-9`}
                  value={draft.levels[criterion.key] ?? ''}
                  onChange={(event) => change({ levels: { ...draftRef.current.levels, [criterion.key]: event.target.value === '' ? null : Number(event.target.value) } })}
                >
                  <option value="">Not assessed</option>
                  {card.scale.map((entry) => (
                    <option key={entry.level} value={entry.level}>{levelOption(entry.level, card.scale)}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor={`note-${criterion.key}`} className="text-xs text-muted-foreground">Note (optional)</label>
                <input
                  id={`note-${criterion.key}`}
                  type="text"
                  maxLength={300}
                  className={`${FIELD} h-9`}
                  value={draft.notes[criterion.key] ?? ''}
                  onChange={(event) => change({ notes: { ...draftRef.current.notes, [criterion.key]: event.target.value } })}
                />
              </div>
            </div>
            {draft.levels[criterion.key] != null && criterion.anchors?.[draft.levels[criterion.key] as number] ? (
              <p className="text-xs text-muted-foreground">At this level: {criterion.anchors[draft.levels[criterion.key] as number]}</p>
            ) : null}
          </fieldset>
        ))}
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-foreground">Your overall recommendation</legend>
        <div className="flex flex-wrap gap-2">
          {card.recommendations.map((choice) => (
            <label key={choice.value} className="inline-flex min-h-8 cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-1.5 text-sm text-foreground has-[:checked]:border-primary has-[:checked]:bg-muted">
              <input
                type="radio"
                name="overall-recommendation"
                value={choice.value}
                checked={draft.recommendation === choice.value}
                onChange={() => change({ recommendation: choice.value })}
                className="size-4 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              {choice.label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-1.5">
        <label htmlFor="scorecard-comments" className="text-sm font-medium text-foreground">Your comment (at least {card.min_comment} characters)</label>
        <Textarea id="scorecard-comments" rows={4} value={draft.comments} onChange={(event) => change({ comments: event.target.value })} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="scorecard-strengths" className="text-sm text-foreground">Strengths (optional)</label>
          <Textarea id="scorecard-strengths" rows={3} value={draft.strengths} onChange={(event) => change({ strengths: event.target.value })} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="scorecard-concerns" className="text-sm text-foreground">Concerns (optional)</label>
          <Textarea id="scorecard-concerns" rows={3} value={draft.concerns} onChange={(event) => change({ concerns: event.target.value })} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={busy}>{busy ? 'Sending' : submitted ? 'Save changes' : 'Submit scorecard'}</Button>
        {!submitted && transport.attendance ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => void attend(false)} disabled={busy}>I did not attend</Button>
        ) : null}
        <span aria-live="polite" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground empty:hidden">
          {phase === 'saving' ? 'Saving' : null}
          {phase === 'saved' ? (
            <>
              <Check className="size-4" aria-hidden="true" />
              Saved
            </>
          ) : null}
        </span>
      </div>
      <div aria-live="polite" className="empty:hidden">
        {said && !problem ? <p className="text-sm text-foreground">{said}</p> : null}
      </div>
      <p role="alert" className="text-sm text-foreground empty:hidden">{problem}</p>
    </form>
  )
}

/** A scorecard that is locked, as words: each rating in the organisation's own word, the overall, the comment. */
function ReadOnlyCard({ card }: { card: MyScorecard }) {
  return (
    <div className="space-y-3 text-sm text-foreground">
      <ul className="space-y-1">
        {card.criteria.map((criterion) => (
          <li key={criterion.key}>
            {criterion.name}: {levelWords(criterion.level, card.scale)}
            {criterion.note ? <span className="text-muted-foreground"> ({criterion.note})</span> : null}
          </li>
        ))}
      </ul>
      <p>Overall: {recommendationWords(card.recommendation)}</p>
      {card.comments ? <p className="whitespace-pre-line">{card.comments}</p> : null}
    </div>
  )
}

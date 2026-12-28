'use client'

import { useEffect, useRef } from 'react'
import { Clock3, FileText, Loader2, Save, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ANSWERS_NOTICE, formatDeadline, questionCountOf, testPlace, type CandidateAssessment } from '@/lib/careers-api'
import { minutesWord } from '@/lib/talent/assessment-clock'

/**
 * THE START SCREEN of the candidate's page (Talent interviewer programme, wave 4, slice S7b, 28 Dec 2026).
 *
 * Shown when the server says the test has NOT been started (`started: false`): what the test is, how long it is, what happens when the time is up, what the page records and why, and one
 * button. The clock starts when the candidate presses Start, and the server keeps it. The questions are not drawn here (and a timed test does not even send them until Start is pressed).
 *
 * Plain words, no exclamation marks. Focus lands on the heading when the screen appears (a keyboard or screen-reader user starts reading from the top); the page moves it to the first
 * question after Start. An older server never says `started`, and then this screen is never drawn.
 *
 * What the page records is told in plain words BEFORE anything is recorded: leaving the page and pasting are counted as a hint for the hiring team, and a hint is never a reason to fail
 * anybody by itself.
 */

/** What the candidate is told is recorded, and that it is a hint. */
export const RECORDED_SENTENCE =
  'We note how many times you leave this page and whether you paste text into an answer. This is a hint for the hiring team and is never a reason to fail you by itself.'

/** What happens to the answers, for a timed and an untimed test. */
export const TIMED_HAPPENS_SENTENCE = 'Your answers save as you type. When the time is up, what you have answered is submitted. Nothing you saved is lost.'
export const UNTIMED_HAPPENS_SENTENCE = 'Your answers save as you type. You can close this page and come back to the same link until you submit. Nothing you saved is lost.'

/** The time, in a sentence: the limit and who keeps it, or that there is none. */
export function startTimeSentence(minutes: number | null | undefined, totalMarks: number): string {
  return typeof minutes === 'number' && minutes > 0
    ? `You have ${minutesWord(minutes)}. The clock starts when you press Start and the server keeps the time.`
    : `${totalMarks} marks in total. There is no time limit.`
}

export function AssessmentStartScreen({
  paper,
  starting,
  error,
  onStart,
}: {
  paper: CandidateAssessment
  starting: boolean
  /** What went wrong when Start was pressed, in the server's own words. */
  error: string | null
  onStart: () => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    heading.current?.focus()
  }, [])

  const place = testPlace(paper.round)
  const timed = typeof paper.time_limit_minutes === 'number' && paper.time_limit_minutes > 0
  // the server's own count: a timed test sends no question before Start (they are asked for when Start is pressed)
  const count = questionCountOf(paper)
  const open = formatDeadline(paper.expires_at)

  return (
    <div className="flex flex-col gap-6" data-testid="start-screen">
      <header className="flex flex-col gap-1">
        {paper.organisation && <p className="text-sm text-muted-foreground">{paper.organisation}</p>}
        {place && (
          <p className="text-sm font-medium text-foreground" data-testid="test-place">
            {place}
            {paper.round?.name ? ` · ${paper.round.name}` : ''}
          </p>
        )}
        <h1 ref={heading} tabIndex={-1} className="text-xl font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {paper.candidate_name ? `${paper.candidate_name}, here is your assessment` : 'Your assessment'}
        </h1>
      </header>

      <div className="flex flex-col gap-4 rounded-xl border border-border bg-background p-5">
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium text-foreground" data-testid="start-title">
            {paper.title ?? 'Assessment'}
          </p>
          <p className="text-sm text-muted-foreground" data-testid="start-facts">
            {count} {count === 1 ? 'question' : 'questions'} · {paper.total_marks} marks in total
            {open ? ` · open until ${open}` : ''}
          </p>
          {paper.instructions && <p className="mt-1 text-sm text-muted-foreground">{paper.instructions}</p>}
        </div>

        <ul className="flex flex-col gap-3 text-sm text-foreground">
          <li className="flex items-start gap-2.5">
            <Clock3 className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span data-testid="start-time">{startTimeSentence(paper.time_limit_minutes, paper.total_marks)}</span>
          </li>
          <li className="flex items-start gap-2.5">
            <Save className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span data-testid="start-happens">{timed ? TIMED_HAPPENS_SENTENCE : UNTIMED_HAPPENS_SENTENCE}</span>
          </li>
          <li className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span data-testid="start-recorded">{RECORDED_SENTENCE}</span>
          </li>
          <li className="flex items-start gap-2.5">
            <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span data-testid="answers-notice">{ANSWERS_NOTICE}</span>
          </li>
        </ul>

        {error && (
          <p role="alert" className="rounded-md border border-destructive/40 bg-card px-3 py-2 text-sm text-foreground" data-testid="start-error">
            {error}
          </p>
        )}

        <div>
          <Button onClick={onStart} disabled={starting} data-testid="start-button">
            {starting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Starting…
              </>
            ) : (
              'Start'
            )}
          </Button>
        </div>
      </div>
    </div>
  )
}

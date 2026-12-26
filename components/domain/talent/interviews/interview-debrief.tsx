'use client'

/**
 * THE HR DEBRIEF OF ONE INTERVIEW (Talent interviewer programme, wave 2, 26 Dec 2026, slice S4): opened from the Interviews tab, "Open brief and scorecards".
 *
 * Top to bottom: who the candidate is and how the interview is held; how many scorecards are in ("2 of 3 scorecards are in"); every person on the interview with where they stand and what HR
 * may do about it (send a submitted scorecard back, excuse somebody, ask somebody again); the scorecards side by side (the matrix); and the feedback from before scorecards had an author,
 * read-only, as "Author not recorded".
 *
 * HR reads everything here, and that is a different door from an interviewer's own "My interviews" (an HR person who is also on the panel is as blind there as anyone). A draft is private to
 * its author: HR sees that one is saved and never what is in it. Every block fails on its own with its own sentence; a server that has not run the two database updates says so once and
 * shows the candidate and the facts. Nothing is sent to anybody from here.
 */

import * as React from 'react'

import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import { interviewDebriefService } from '@/services/talent/interview-debrief'
import { describeMyTalentFailure } from '@/services/talent/me'
import type { DebriefParticipant, InterviewDebrief, ParticipantAction } from '@/types/my-interviews'
import { MyEmpty, MyError, MyFacts, MyLoading, MySection } from '../my-talent-shared'
import { durationWords, interviewWords, isWebAddress, modeWords, whenWords } from './interview-format'
import { ScorecardMatrix } from './scorecard-matrix'
import { feedbackStateWords, recommendationWords } from './scorecard-format'
import { useInterviewDebrief } from './use-my-interviews'

/** The words of "N of M scorecards are in", for the line under the heading and the soft line of the hiring decision. */
export function scorecardsInWords(submitted: number, expected: number): string {
  if (expected <= 0) return 'Nobody has been asked for a scorecard yet.'
  return `${submitted} of ${expected} ${expected === 1 ? 'scorecard is' : 'scorecards are'} in.`
}

const STATE_VARIANT: Record<string, 'success' | 'warning' | 'inactive' | 'primary'> = {
  submitted: 'success',
  pending: 'primary',
  did_not_attend: 'inactive',
  waived: 'inactive',
  removed: 'inactive',
}

/** What HR can do about this person, as the buttons to draw: each with the words on it and the sentence that asks before it is done. */
function actionsFor(person: DebriefParticipant): Array<{ action: ParticipantAction; label: string; ask: string | null }> {
  if (person.state === 'removed') return []
  if (person.scorecard === 'submitted') {
    return [{ action: 'send-back', label: 'Send back', ask: `Send this scorecard back to ${person.name}? They can change it and submit it again, and they will not see the others until they do.` }]
  }
  if (person.state === 'did_not_attend' || person.state === 'waived') return [{ action: 'resolve', label: 'Ask again', ask: null }]
  return [{ action: 'waive', label: 'Excuse', ask: null }]
}

function PeopleSection({ debrief, onDone }: { debrief: InterviewDebrief; onDone: () => void }) {
  const [asking, setAsking] = React.useState<{ person: DebriefParticipant; action: ParticipantAction; ask: string } | null>(null)
  const [busy, setBusy] = React.useState<string | null>(null)
  const [notice, setNotice] = React.useState<{ tone: 'ok' | 'error'; message: string } | null>(null)

  const run = async (person: DebriefParticipant, action: ParticipantAction) => {
    setBusy(`${person.id}-${action}`)
    setNotice(null)
    setAsking(null)

    try {
      const result = await interviewDebriefService.act(debrief.interview.id, person.id, action)
      setNotice({ tone: 'ok', message: result.message })
      onDone()
    } catch (cause) {
      setNotice({ tone: 'error', message: describeMyTalentFailure(cause, 'That could not be done. Try again.').message })
    } finally {
      setBusy(null)
    }
  }

  if (debrief.participants.length === 0) {
    return <MyEmpty title="Nobody is on this interview yet." hint="Add the panel when you schedule or reschedule the interview." />
  }

  return (
    <div className="space-y-3">
      <ul className="divide-y divide-border rounded-lg border border-border">
        {debrief.participants.map((person) => {
          const stateText = person.scorecard === 'draft' && person.feedback_state !== 'submitted' ? 'Draft saved' : feedbackStateWords(person.feedback_state, person.overdue)

          return (
            <li key={person.id} className="flex flex-wrap items-center justify-between gap-3 p-3" data-testid="debrief-person">
              <div className="min-w-0">
                <p className="text-sm text-foreground">
                  {person.name}
                  {person.kind === 'guest' ? <span className="text-muted-foreground"> (outside guest)</span> : null}
                </p>
                {person.state_note && person.state !== 'active' ? <p className="text-xs text-muted-foreground">{person.state_note}</p> : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge variant={person.overdue ? 'warning' : (STATE_VARIANT[person.feedback_state] ?? 'inactive')}>{stateText}</StatusBadge>
                {person.edited ? <span className="text-xs text-muted-foreground">Edited</span> : null}
                {actionsFor(person).map((item) => (
                  <Button
                    key={item.action}
                    variant="outline"
                    size="sm"
                    disabled={busy !== null}
                    aria-label={`${item.label}: ${person.name}`}
                    onClick={() => (item.ask ? setAsking({ person, action: item.action, ask: item.ask }) : void run(person, item.action))}
                  >
                    {item.label}
                  </Button>
                ))}
              </div>
            </li>
          )
        })}
      </ul>

      {asking ? (
        <div role="alertdialog" aria-label="Please confirm" className="space-y-3 rounded-lg border border-border bg-card p-4">
          <p className="text-sm text-foreground">{asking.ask}</p>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void run(asking.person, asking.action)}>Send back</Button>
            <Button size="sm" variant="outline" onClick={() => setAsking(null)}>Keep it</Button>
          </div>
        </div>
      ) : null}

      <div aria-live="polite" className="empty:hidden">
        {notice ? <p role={notice.tone === 'error' ? 'alert' : 'status'} className="text-sm text-foreground">{notice.message}</p> : null}
      </div>
    </div>
  )
}

function LegacySection({ debrief }: { debrief: InterviewDebrief }) {
  if (debrief.legacy_feedback.length === 0) return null

  return (
    <MySection title="Earlier feedback" description="Written before scorecards had an author. It is kept as it was and is not counted as a scorecard.">
      <ul className="space-y-3">
        {debrief.legacy_feedback.map((item) => (
          <li key={item.id} className="rounded-lg border border-border p-4 text-sm text-foreground" data-testid="legacy-feedback">
            <p className="text-xs text-muted-foreground">{item.author}{item.written_on ? `, ${item.written_on}` : ''}</p>
            <p className="mt-1">Overall: {recommendationWords(item.recommendation, item.recommendation_label)}</p>
            {item.criteria.length > 0 ? <p className="text-muted-foreground">{item.criteria.map((entry) => `${entry.name} ${entry.score ?? '-'} of ${entry.scale}`).join(', ')}</p> : null}
            {item.comments ? <p className="mt-1 whitespace-pre-line">{item.comments}</p> : null}
          </li>
        ))}
      </ul>
    </MySection>
  )
}

function DebriefBody({ debrief, onDone }: { debrief: InterviewDebrief; onDone: () => void }) {
  const { interview } = debrief
  const mode = modeWords(interview.mode)
  const duration = durationWords(interview.duration_minutes)
  const link = interview.meeting_link && isWebAddress(interview.meeting_link) ? interview.meeting_link : null
  const facts: Array<{ term: string; value: React.ReactNode }> = [{ term: 'When', value: whenWords(interview.date, interview.time) }]
  if (duration) facts.push({ term: 'How long', value: duration })
  if (interview.location) facts.push({ term: 'Where', value: interview.location })
  if (mode) facts.push({ term: 'How', value: mode })
  if (link) {
    facts.push({ term: 'Meeting link', value: <a href={link} target="_blank" rel="noopener noreferrer" className="break-all text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{link}</a> })
  }
  facts.push({ term: 'Which interview', value: interviewWords(interview.interview_no) })

  return (
    <div className="space-y-6">
      <header>
        <h2 className="text-lg font-medium text-foreground">{debrief.candidate.name}</h2>
        <p className="text-sm text-muted-foreground">{[debrief.candidate.job_title, interviewWords(interview.interview_no)].filter(Boolean).join(', ')}</p>
      </header>

      <MySection title="The interview">
        <MyFacts facts={facts} />
        {interview.instructions ? (
          <div className="mt-4">
            <p className="text-xs text-muted-foreground">Instructions for the panel</p>
            <p className="mt-0.5 whitespace-pre-line text-sm text-foreground">{interview.instructions}</p>
          </div>
        ) : null}
      </MySection>

      {!debrief.ready ? (
        <p role="status" className="rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground">Scorecards need a database update that has not been applied on this server yet. The interview and the candidate are shown above.</p>
      ) : (
        <>
          <MySection title="Scorecards" description={scorecardsInWords(debrief.counts.submitted, debrief.counts.expected)}>
            {debrief.counts.overdue > 0 ? <p className="mb-3 text-sm text-foreground">{debrief.counts.overdue === 1 ? '1 scorecard is' : `${debrief.counts.overdue} scorecards are`} more than a day late.</p> : null}
            <PeopleSection debrief={debrief} onDone={onDone} />
          </MySection>

          <MySection title="Side by side" description="Each person's own words, ratings and recommendation. A draft shows that one is saved and never what it says.">
            <ScorecardMatrix participants={debrief.participants} scorecards={debrief.scorecards} criteria={debrief.criteria} scale={debrief.scale} />
          </MySection>

          <LegacySection debrief={debrief} />
        </>
      )}
    </div>
  )
}

/** The debrief of one interview. Mount it with `key={interviewId}`. */
export function InterviewDebriefPanel({ interviewId }: { interviewId: number }) {
  const { data, loading, failure, retry } = useInterviewDebrief(interviewId)

  if (loading) return <MyLoading label="Loading the interview" rows={5} />

  if (failure && data === undefined) {
    return failure.kind === 'missing' ? (
      <MyEmpty title="This interview was not found." hint="It may have been removed, or it belongs to another organisation." />
    ) : (
      <MyError failure={failure} what="this interview" onRetry={retry} />
    )
  }

  if (!data) return null

  return <DebriefBody debrief={data} onDone={retry} />
}

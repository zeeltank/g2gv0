'use client'

/**
 * The "Submit Feedback" tab of the interview drawer, on a server that keeps scorecards (Talent interviewer programme, wave 2, 26 Dec 2026, slice S4).
 *
 *   - given an interview (the row menu's "Submit feedback"): the SHARED scorecard form for that interview, the same one an interviewer fills in under My interviews;
 *   - otherwise: a picker of the interviews that have somebody who still owes a scorecard, each with who owes it. A row that is the person's own opens the shared form.
 *
 * It answers for itself which of two worlds it is in. A server that cannot say who owes what (an older one, or one that has not run the two database updates) sends the old kind of list; the
 * panel then draws the form the tab has always had (`legacy`, handed in by the drawer, unchanged) and tells the drawer so (`onWorld`), so its own Submit button is drawn only for that form.
 * It never throws: every load that fails ends in the old form or in a sentence.
 *
 * The scorecard is the person's OWN (the employee door). HR typing one for somebody else is a different form of the same door and is not drawn here.
 */

import * as React from 'react'

import { Button } from '@/components/ui/button'
import { getLaravelContext } from '@/lib/laravel-context'
import { recruitmentService } from '@/services/talent'
import { describeMyTalentFailure, myInterviewsService } from '@/services/talent/me'
import type { MyInterviewBrief } from '@/types/my-interviews'
import type { PendingInterviewApi } from '@/types/recruitment'
import { InterviewScorecardForm } from './interview-scorecard-form'
import { scorecardsInWords } from './interview-debrief'

export type FeedbackWorld = 'checking' | 'scorecards' | 'legacy'

/** The sentence an interview that is not the person's gets; the server's own words are used when it sends them. */
const NOT_ON_PANEL = 'You are not on the panel of this interview, so you cannot fill in its scorecard here. Open "Open brief and scorecards" from the row to read what the interviewers wrote.'

/** One interview's scorecard form, loaded from the person's own brief. */
function OwnScorecard({ interviewId, onBack, onDone }: { interviewId: number; onBack?: () => void; onDone: () => void }) {
  const [brief, setBrief] = React.useState<MyInterviewBrief | null | undefined>(undefined)
  const [failure, setFailure] = React.useState<string | null>(null)
  const [round, setRound] = React.useState(0)
  const transport = React.useMemo(() => myInterviewsService.transport(interviewId), [interviewId])

  React.useEffect(() => {
    let current = true
    queueMicrotask(() => {
      myInterviewsService.brief(interviewId).then(
        (next) => {
          if (current) setBrief(next)
        },
        (cause: unknown) => {
          if (!current) return
          const known = describeMyTalentFailure(cause, 'This interview could not be loaded. Try again.')
          setFailure(known.kind === 'missing' ? NOT_ON_PANEL : known.message)
        },
      )
    })
    return () => {
      current = false
    }
  }, [interviewId, round])

  return (
    <div className="space-y-4">
      {onBack ? <Button variant="ghost" size="sm" className="-ml-2" onClick={onBack}>Back to the list</Button> : null}
      {failure ? (
        <div className="space-y-3">
          <p role="alert" className="rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground">{failure}</p>
          <Button variant="outline" size="sm" onClick={() => { setFailure(null); setBrief(undefined); setRound((n) => n + 1) }}>Try again</Button>
        </div>
      ) : brief === undefined ? (
        <p className="text-sm text-muted-foreground">Loading the scorecard</p>
      ) : brief?.my_scorecard ? (
        <>
          <header>
            <h3 className="text-sm font-medium text-foreground">{brief.candidate_pack.application.name}</h3>
            <p className="text-xs text-muted-foreground">{brief.candidate_pack.application.job_title ?? 'Role not named'}</p>
          </header>
          <InterviewScorecardForm scorecard={brief.my_scorecard} transport={transport} onSubmitted={onDone} />
        </>
      ) : (
        <p className="text-sm text-muted-foreground">Scorecards are not available on this server yet.</p>
      )}
    </div>
  )
}

function Picker({ rows, myId, onPick }: { rows: PendingInterviewApi[]; myId: number | null; onPick: (interviewId: number) => void }) {
  if (rows.length === 0) {
    return <p className="rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground">Nobody owes a scorecard right now.</p>
  }

  return (
    <ul className="space-y-3">
      {rows.map((row) => {
        const mine = myId !== null && row.pending_interviewers.some((person) => person.user_id === myId)
        const names = row.pending_interviewers.map((person) => `${person.name}${person.overdue ? ' (overdue)' : ''}`).join(', ')

        return (
          <li key={String(row.id)} className="space-y-1 rounded-lg border border-border p-4" data-testid="pending-interview">
            <p className="text-sm font-medium text-foreground">{row.candidate_name || 'Candidate'}</p>
            <p className="text-xs text-muted-foreground">{[row.job_title, row.round_no ? `Interview ${row.round_no}` : null, row.interview_date?.slice(0, 10)].filter(Boolean).join(', ')}</p>
            <p className="text-sm text-foreground">Waiting for {names}.</p>
            {mine ? <Button size="sm" variant="outline" aria-label={`Give my feedback on the interview with ${row.candidate_name || 'the candidate'}`} onClick={() => onPick(Number(row.id))}>Give my feedback</Button> : null}
          </li>
        )
      })}
    </ul>
  )
}

export function FeedbackSubmitPanel({ interviewId, legacy, onWorld, onSaved }: { interviewId: string | null; legacy: React.ReactNode; onWorld: (world: FeedbackWorld) => void; onSaved: () => Promise<void> | void }) {
  const [rows, setRows] = React.useState<PendingInterviewApi[] | null | undefined>(undefined)
  const [picked, setPicked] = React.useState<number | null>(null)
  const myId = React.useMemo(() => {
    const id = Number(getLaravelContext().userId)
    return Number.isInteger(id) && id > 0 ? id : null
  }, [])
  const wanted = interviewId !== null && /^\d+$/.test(interviewId) ? Number(interviewId) : null

  React.useEffect(() => {
    let current = true
    queueMicrotask(() => {
      recruitmentService.getPendingScorecards().then(
        (next) => {
          if (!current) return
          setRows(next)
          onWorld(next === null ? 'legacy' : 'scorecards')
        },
        () => {
          // the list could not be read at all: the tab keeps the form it always had
          if (!current) return
          setRows(null)
          onWorld('legacy')
        },
      )
    })
    return () => {
      current = false
    }
  }, [onWorld])

  if (rows === undefined) return <p className="text-sm text-muted-foreground">Loading the interviews that need feedback</p>
  if (rows === null) return <>{legacy}</>

  const open = picked ?? wanted

  if (open !== null) return <OwnScorecard key={open} interviewId={open} onBack={picked !== null ? () => setPicked(null) : undefined} onDone={() => void onSaved()} />

  return <Picker rows={rows} myId={myId} onPick={setPicked} />
}

/**
 * The soft line of the hiring decision: how many scorecards are in. A WARNING and never a block: the decision can be recorded either way. Nothing is drawn when the server cannot say
 * (an older one) or when the interview is not in the list.
 */
export function ScorecardsInLine({ interviewId }: { interviewId: string }) {
  const [counts, setCounts] = React.useState<{ submitted: number; total: number } | null>(null)

  React.useEffect(() => {
    let current = true
    queueMicrotask(() => {
      recruitmentService.getInterviews().then(
        (list) => {
          if (!current) return
          const row = list.find((item) => String(item.id) === interviewId)
          const people = Array.isArray(row?.participants) ? row.participants : null
          setCounts(people ? { submitted: people.filter((person) => person.feedback_state === 'submitted').length, total: people.filter((person) => person.feedback_state === 'submitted' || person.feedback_state === 'pending').length } : null)
        },
        () => undefined,
      )
    })
    return () => {
      current = false
    }
  }, [interviewId])

  if (counts === null || counts.total === 0) return null

  const missing = counts.submitted < counts.total

  return (
    <p role="status" className="rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground" data-testid="scorecards-in">
      {scorecardsInWords(counts.submitted, counts.total)}
      {missing ? ' You can still record the decision.' : ''}
    </p>
  )
}

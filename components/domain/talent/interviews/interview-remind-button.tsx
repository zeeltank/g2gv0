'use client'

/**
 * "REMIND" NEXT TO A PERSON WHO STILL OWES A SCORECARD (Talent interviewer programme, wave 3, 26 Dec 2026, slice S6).
 *
 * One small text button beside a participant's line in the Interviews tab. It is drawn ONLY for a person who is pending (`feedbackState` is `pending`: their scorecard is asked for and not in) on an
 * interview that was not cancelled; for anybody else it draws nothing at all. Pressing it asks the server to remind that one person (an employee gets an in-app notice, an outside guest an
 * e-mail with their details, only while e-mail is on) and says in plain words what happened, right beside the button:
 *
 *   "Reminder sent."
 *   "A reminder was sent less than 6 hours ago."
 *   "E-mail is off for this organisation, so the reminder was not sent. Copy the details instead."
 *   the server's own sentence for anything else (this person owes nothing, the interview was not found), or one plain sentence when there is no connection.
 *
 * One request at a time per button (it is disabled while it is on its way). Nothing is sent but the two numbers in the address. The sentence is text, never a colour alone, and is announced
 * (`role="status"`). The screens that draw participants mount it with ONE line: `<InterviewRemindButton interviewId={...} participantId={person.id} name={person.name} feedbackState={person.feedbackState} interviewStatus={interview.status} />`.
 */

import * as React from 'react'

import { Button } from '@/components/ui/button'
import { interviewRemindService, REMIND_UNREADABLE } from '@/services/talent/interview-remind'
import { describeMyTalentFailure } from '@/services/talent/me'

export interface InterviewRemindButtonProps {
  interviewId: number | string
  /** The person's number on the interview (the row of the interview's roster), not their account number. */
  participantId: number | string
  /** The person's name, for the button's accessible name ("Remind Meera Shah"). */
  name: string
  /** Where the person stands: only `pending` is a person who owes a scorecard. */
  feedbackState: string | null | undefined
  /** The interview's own word for its status: a cancelled interview asks nobody for anything. */
  interviewStatus?: string | null
}

export function InterviewRemindButton({ interviewId, participantId, name, feedbackState, interviewStatus }: InterviewRemindButtonProps) {
  const [busy, setBusy] = React.useState(false)
  const [said, setSaid] = React.useState<string | null>(null)
  const sending = React.useRef(false)

  const interview = Number(interviewId)
  const participant = Number(participantId)
  const cancelled = (interviewStatus ?? '').trim().toLowerCase() === 'cancelled'

  const send = React.useCallback(async () => {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    setSaid(null)

    try {
      const answer = await interviewRemindService.remind(interview, participant)
      setSaid(answer.message)
    } catch (error) {
      setSaid(describeMyTalentFailure(error, REMIND_UNREADABLE).message)
    } finally {
      sending.current = false
      setBusy(false)
    }
  }, [interview, participant])

  if (feedbackState !== 'pending' || cancelled || !Number.isInteger(interview) || !Number.isInteger(participant) || interview <= 0 || participant <= 0) return null

  return (
    <span className="ml-2 inline-flex flex-wrap items-center gap-1.5 align-middle">
      <Button type="button" variant="link" size="xs" disabled={busy} aria-busy={busy} aria-label={`Remind ${name}`} onClick={() => void send()}>
        {busy ? 'Sending' : 'Remind'}
      </Button>
      {/* always on the page (empty until there is something to say), so a screen reader that watches it announces the sentence when it arrives */}
      <span role="status" className="text-xs text-muted-foreground">
        {said}
      </span>
    </span>
  )
}

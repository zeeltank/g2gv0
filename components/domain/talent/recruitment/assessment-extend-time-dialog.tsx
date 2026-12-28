'use client'

import * as React from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ApiError } from '@/services/core/api-client'
import { recruitmentService } from '@/services/talent/recruitment'
import { endTimeText } from './assessment-time-format'
import { BulkDialogFrame, FailureAlert } from './bulk-dialog-parts'

/**
 * "GIVE MORE TIME" (Talent interviewer programme, wave 4, slice S7b, 28 Dec 2026): HR, a recruiter or the administrator gives a candidate more minutes on a test that has started.
 *
 * The candidate keeps the SAME link; the server moves their clock later by the minutes given (from the later of now and the old end), lengthens the link when it would end first, and writes
 * an audit line with the minutes and the REASON. So the reason is required (1 to 200 characters) and the dialog never sends without one; the minutes are a whole number from 5 to 240, and
 * start at 15. Both are checked here with the server's own sentences, and the server checks them again.
 *
 * The server refuses a test that was handed in, was replaced by a retake, has no time limit, has not started, or on a host that has not been updated (HTTP 409, each with a sentence of its
 * own): that sentence is shown, word for word, and nothing is changed. The screen is told (`onStale`) so the list can be read again, because the row it was opened from is out of date.
 *
 * Opened from state (a button on a row of Results), so it hands focus back through `onCloseAutoFocus` (hooks/use-return-focus.ts). Plain words; no exclamation marks.
 */

export const EXTEND_MIN_MINUTES = 5
export const EXTEND_MAX_MINUTES = 240
export const EXTEND_DEFAULT_MINUTES = 15
export const EXTEND_REASON_MAX = 200

/** The sentence of the dialog: what "more time" means for the candidate. */
export const EXTEND_EXPLAINER = 'The candidate keeps the same link. Their clock moves later by this many minutes.'

/** What is wrong with the minutes, in the server's own words, or null when they are fine. */
export function checkMinutes(raw: string): string | null {
  const text = raw.trim()
  if (text === '') return 'Say how many minutes to give.'
  if (!/^\d+$/.test(text)) return `Give a whole number of minutes, from ${EXTEND_MIN_MINUTES} to ${EXTEND_MAX_MINUTES}.`

  const minutes = Number(text)
  if (minutes < EXTEND_MIN_MINUTES) return `Give at least ${EXTEND_MIN_MINUTES} minutes.`
  if (minutes > EXTEND_MAX_MINUTES) return `Give at most ${EXTEND_MAX_MINUTES} minutes at a time.`

  return null
}

/** What is wrong with the reason, in the server's own words, or null when it is fine. */
export function checkReason(raw: string): string | null {
  const text = raw.trim()
  if (text === '') return 'Say why more time is being given.'
  if (text.length > EXTEND_REASON_MAX) return `Keep the reason to ${EXTEND_REASON_MAX} characters.`

  return null
}

/** A plain sentence from whatever a call threw: the server's own words when it wrote some, and a plain one when there was no answer at all. */
function sentenceOf(error: unknown): string {
  // `fetch` itself rejects with a TypeError when there is no connection
  if (error instanceof TypeError) return 'The server could not be reached. Check your connection and try again.'
  if (error instanceof Error && error.message && !/^API Error:\s*\d{3}/.test(error.message.trim())) return error.message

  return 'More time could not be given. Nothing was changed.'
}

export interface ExtendTarget {
  /** The id of the SITTING (a row of Results), not of the application. */
  id: number
  candidate: string
  roundNo?: number | null
  /** When the test now ends (ISO 8601), when the list knows. */
  deadlineAt?: string | null
}

export interface ExtendDone {
  /** The server's sentence: "The candidate now has 15 more minutes." */
  message: string
  /** When the test now ends (ISO 8601). */
  deadlineAt: string | null
}

export function AssessmentExtendTimeDialog({
  target,
  onClose,
  onDone,
  onStale,
  onCloseAutoFocus,
}: {
  target: ExtendTarget
  onClose: () => void
  /** The time was given: the screen closes the dialog, says so, and reads the list again. */
  onDone: (done: ExtendDone) => void
  /** The server refused (409): the row this was opened from is out of date, so the list is read again. */
  onStale?: () => void
  onCloseAutoFocus?: (event: Event) => void
}) {
  const ids = React.useId()
  const [minutes, setMinutes] = React.useState(String(EXTEND_DEFAULT_MINUTES))
  const [reason, setReason] = React.useState('')
  const [shown, setShown] = React.useState<{ minutes: string | null; reason: string | null }>({ minutes: null, reason: null })
  const [busy, setBusy] = React.useState(false)
  const [failure, setFailure] = React.useState<string | null>(null)
  const sending = React.useRef(false)
  const minutesBox = React.useRef<HTMLInputElement>(null)
  const reasonBox = React.useRef<HTMLTextAreaElement>(null)

  const ends = endTimeText(target.deadlineAt)
  const who = `${target.candidate}${target.roundNo ? `, Test ${target.roundNo}` : ''}`

  async function give() {
    if (sending.current) return

    const problems = { minutes: checkMinutes(minutes), reason: checkReason(reason) }
    if (problems.minutes || problems.reason) {
      // the sentences are shown beside their boxes, and the first box that is wrong is where the person goes next
      setShown(problems)
      ;(problems.minutes ? minutesBox.current : reasonBox.current)?.focus()
      return
    }

    sending.current = true
    setBusy(true)
    setFailure(null)
    try {
      const answer = await recruitmentService.extendSittingTime(target.id, Number(minutes.trim()), reason.trim())
      onDone({ message: answer.message, deadlineAt: answer.data?.deadline_at ?? null })
    } catch (cause) {
      setFailure(sentenceOf(cause))
      if (cause instanceof ApiError && cause.status === 409) onStale?.()
    } finally {
      sending.current = false
      setBusy(false)
    }
  }

  return (
    <BulkDialogFrame
      title="Give more time"
      description={EXTEND_EXPLAINER}
      busy={busy}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
      footer={
        <>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" disabled={busy} onClick={() => void give()}>
            {busy ? 'Giving time' : 'Give more time'}
          </Button>
        </>
      }
    >
      <p className="text-sm text-foreground" data-testid="extend-who">
        {who}
        {ends ? `. The test now ends at ${ends}.` : ''}
      </p>

      <FailureAlert sentence={failure} />

      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${ids}-minutes`} className="text-sm font-medium text-foreground">
          Minutes to add
        </label>
        <Input
          id={`${ids}-minutes`}
          ref={minutesBox}
          type="number"
          inputMode="numeric"
          min={EXTEND_MIN_MINUTES}
          max={EXTEND_MAX_MINUTES}
          step={1}
          value={minutes}
          disabled={busy}
          autoFocus
          aria-invalid={shown.minutes ? true : undefined}
          aria-describedby={`${ids}-minutes-help`}
          onChange={(event) => {
            setMinutes(event.target.value)
            if (shown.minutes) setShown({ ...shown, minutes: null })
            if (failure) setFailure(null)
          }}
        />
        <p id={`${ids}-minutes-help`} className={shown.minutes ? 'text-xs text-foreground' : 'text-xs text-muted-foreground'} data-testid="extend-minutes-help">
          {shown.minutes ?? `From ${EXTEND_MIN_MINUTES} to ${EXTEND_MAX_MINUTES} minutes.`}
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${ids}-reason`} className="text-sm font-medium text-foreground">
          Reason
        </label>
        <Textarea
          id={`${ids}-reason`}
          ref={reasonBox}
          rows={3}
          maxLength={EXTEND_REASON_MAX}
          value={reason}
          disabled={busy}
          aria-invalid={shown.reason ? true : undefined}
          aria-describedby={`${ids}-reason-help`}
          onChange={(event) => {
            setReason(event.target.value)
            if (shown.reason) setShown({ ...shown, reason: null })
            if (failure) setFailure(null)
          }}
        />
        <p id={`${ids}-reason-help`} className={shown.reason ? 'text-xs text-foreground' : 'text-xs text-muted-foreground'} data-testid="extend-reason-help">
          {shown.reason ?? `Required, up to ${EXTEND_REASON_MAX} characters. It is written to the audit log.`}
        </p>
      </div>
    </BulkDialogFrame>
  )
}

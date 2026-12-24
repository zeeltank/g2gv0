'use client'

/**
 * "Cancel interview" (finish run D2, 24 Dec 2026): HR calls off an interview that has not started, and says why.
 *
 * The reason is required, 3 to 500 characters as the server counts them (edges trimmed), with a live count; the button stays off outside that range, so a refusal for length is
 * never the server's to give. The interview is not deleted: it stays in the lists as Cancelled with the reason, and the candidate goes back to Shortlisted when this was their only
 * interview. The server refuses an interview that has started, is completed or is already cancelled with one plain sentence (422), and this dialog shows that sentence as it is and
 * stays open. After a success the screen asks for the interviews and the application again (`onCancelled`), then the dialog closes.
 *
 * It is opened from state (a menu item, a button in the candidate's panel), so Radix has no trigger to give focus back to: the screen passes `onCloseAutoFocus` from
 * hooks/use-return-focus.ts.
 */

import * as React from 'react'

import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { recruitmentService } from '@/services/talent'
import { BulkDialogFrame, FailureAlert } from './bulk-dialog-parts'

export const REASON_MIN = 3
export const REASON_MAX = 500

/** The sentence under the box: what the interview becoming Cancelled does to the candidate. */
export const CANDIDATE_GOES_BACK = 'The candidate goes back to Shortlisted if this was their only interview.'

/** How long the reason is for the server: its edges trimmed, counted in characters (a letter outside the basic alphabet is one, not two). */
export function reasonLength(value: string): number {
  return Array.from(value.trim()).length
}

/** The one sentence that says why a reason cannot be sent yet, or null when it can. An empty box says nothing: the label and the count already do. */
export function reasonProblem(value: string): string | null {
  const length = reasonLength(value)
  if (length === 0) return null
  if (length < REASON_MIN) return `The reason must be at least ${REASON_MIN} characters.`
  if (length > REASON_MAX) return `The reason must not be longer than ${REASON_MAX} characters.`
  return null
}

/** The interview this dialog is about, in words: nothing here is an id a person would have to read. */
export interface CancelInterviewTarget {
  id: string
  /** The candidate's name. */
  who: string
  /** "Round 2, 30 Dec 2026, 10:00": which interview of theirs. */
  when: string
}

export function CancelInterviewDialog({
  interview,
  onClose,
  onCancelled,
  onCloseAutoFocus,
}: {
  interview: CancelInterviewTarget
  onClose: () => void
  /** The interview is cancelled on the server: the screen asks again for the interviews and the application. The dialog closes when this has finished. */
  onCancelled: () => Promise<void> | void
  onCloseAutoFocus?: (event: Event) => void
}) {
  const ids = React.useId()
  const boxId = `${ids}-reason`
  const noteId = `${ids}-reason-note`
  const [reason, setReason] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [failure, setFailure] = React.useState<string | null>(null)
  /** A second press while the first is on its way must not send a second request. */
  const sending = React.useRef(false)

  const length = reasonLength(reason)
  const inRange = length >= REASON_MIN && length <= REASON_MAX
  const problem = reasonProblem(reason)

  async function submit() {
    if (!inRange || sending.current) return
    sending.current = true
    setBusy(true)
    setFailure(null)
    try {
      await recruitmentService.cancelInterview(interview.id, reason.trim())
    } catch (cause) {
      setFailure(cause instanceof Error && cause.message ? cause.message : 'The interview could not be cancelled. Nothing was changed.')
      sending.current = false
      setBusy(false)
      return
    }
    // It is cancelled. Whatever the lists do next, the dialog has nothing more to say.
    try {
      await onCancelled()
    } finally {
      onClose()
    }
  }

  return (
    <BulkDialogFrame
      title="Cancel interview"
      description={`${interview.who}, ${interview.when}`}
      busy={busy}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
      footer={
        <>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            Keep interview
          </Button>
          <Button type="button" variant="destructive" disabled={busy || !inRange} onClick={() => void submit()}>
            {busy ? 'Cancelling…' : 'Cancel interview'}
          </Button>
        </>
      }
    >
      <p className="text-sm text-muted-foreground">{CANDIDATE_GOES_BACK}</p>
      <FailureAlert sentence={failure} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={boxId} className="text-sm font-medium text-foreground">
          Reason
        </label>
        <Textarea
          id={boxId}
          value={reason}
          rows={4}
          disabled={busy}
          aria-describedby={noteId}
          aria-invalid={problem !== null && length > REASON_MAX ? true : undefined}
          placeholder="Why is this interview being cancelled?"
          onChange={(event) => {
            setReason(event.target.value)
            if (failure) setFailure(null)
          }}
        />
        <div id={noteId} className="flex items-start justify-between gap-3 text-xs">
          <span className={problem ? 'text-destructive' : 'text-muted-foreground'}>{problem ?? `${REASON_MIN} to ${REASON_MAX} characters.`}</span>
          <span className={length > REASON_MAX ? 'tabular-nums text-destructive' : 'tabular-nums text-muted-foreground'}>
            {length}/{REASON_MAX}
          </span>
        </div>
      </div>
    </BulkDialogFrame>
  )
}

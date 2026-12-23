'use client'

/**
 * "Send email" to the ticked candidates: a subject, a message with "Insert a detail", a live count, a confirm, then the answer for every candidate.
 *
 * The e-mail goes out ONE CANDIDATE AT A TIME and cannot be taken back, so the person is asked once, in those words, before anything is sent. The answer lists
 * every candidate: Sent, Not sent with the reason, or Could not be sent. When the organisation's e-mail is switched off the server sends nothing and says so
 * (`mail_open: false`): the dialog says that in plain words and goes back to the form with the subject and message exactly as they were, so nothing is lost.
 * A selection that is empty or over 50 is refused with a sentence before anything is asked of the server.
 */

import * as React from 'react'

import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useCheckBulkEmail, useSendBulkEmail } from '@/hooks/use-recruitment-bulk'
import { useReturnFocus } from '@/hooks/use-return-focus'
import {
  EMAIL_BODY_MAX,
  EMAIL_DETAILS,
  EMAIL_SUBJECT_MAX,
  MAIL_SWITCHED_OFF_SENTENCE,
  candidatesIn,
  newBatchId,
  selectionSentence,
  type EmailNotAttempted,
  type EmailOutcome,
  type EmailResult,
} from '@/services/talent/recruitment-bulk'
import { insertAtCursor } from '@/components/domain/talent/administration/offer-templates-format'
import { BulkDialogFrame, BulkRefusal, FailureAlert, failureSentence, fieldRule, selectedSentence, type BulkDialogProps } from './bulk-dialog-parts'

export const EMAIL_REFUSED = 'You do not have permission to send e-mail to candidates.'
export const SUBJECT_REQUIRED = 'Write a subject.'
export const MESSAGE_REQUIRED = 'Write a message.'
export const MESSAGE_TOO_LONG = `The message can have at most ${EMAIL_BODY_MAX.toLocaleString('en-IN')} characters.`
export const NOT_LOGGED_SENTENCE = 'The e-mails went out, but the record of them could not be saved. Tell your administrator.'
const UNSURE_NOTE = 'The answer did not arrive, so some e-mails may already have gone out. Check what was sent before you send again.'
export const CHECK_NOT_FOUND_SENTENCE = 'Nothing was recorded for this e-mail, so none of it was sent. You can send it again.'
export const CHECK_RUNNING_SENTENCE = 'The e-mail is still being sent. Check again in a moment.'
export const CHECK_UNAVAILABLE_SENTENCE = 'This server cannot tell what was sent yet, so do not send again. Ask your administrator to check the e-mails that went out.'
export const REPLAYED_SENTENCE = 'This e-mail had already been sent, so nothing was sent again.'
const HELP = 'Plain text. A detail in curly brackets, like {candidate_name}, is filled in for each person. Each candidate gets their own e-mail.'

/**
 * Which box a refusal sentence of the server is about. A sentence about the subject (and not the message) is the subject's; one about the number of candidates
 * is neither (null, so it goes on top); everything else (the message, an unknown detail, a company name that is missing) is the message's.
 */
export function aboutWhichBox(sentence: string): string | null {
  // The details written in curly brackets are the person's own words (a mistyped {candidate_nmae} still has "candidate" in it): they say nothing about which box.
  if (/candidates?/i.test(sentence.replace(/\{[^}]*\}/g, ''))) return null
  return /subject/i.test(sentence) && !/message/i.test(sentence) ? 'subject' : 'body'
}

/** One line per candidate, in words. */
export function resultSentence(result: EmailResult): string {
  if (result.result === 'sent') return 'Sent'
  if (result.result === 'failed') return result.reason ? `Could not be sent: ${result.reason}` : 'Could not be sent'
  return `Not sent: ${result.reason ?? 'no reason was given'}`
}

/** "Ravi Menon, Tara Joshi and 3 others": the people a sentence is about, never a long list in the middle of it. */
export function namesIn(people: ReadonlyArray<EmailNotAttempted>): string {
  const names = people.map((person) => person.name)
  if (names.length <= 3) return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} others`
}

/** A batch that stopped after three failed sends in a row: who was left alone, and what to do about it. */
export function stoppedSentence(outcome: EmailOutcome): string | null {
  if (!outcome.mail_open || outcome.not_attempted.length === 0) return null
  const left = outcome.not_attempted.length
  return `Sending stopped after three failed sends in a row, so ${candidatesIn(left)} ${left === 1 ? 'was' : 'were'} not tried: ${namesIn(outcome.not_attempted)}. Tick them and send again later to try them again.`
}

/** A batch that was cut off: how far it got, and the one thing to do. */
export function interruptedSentence(outcome: EmailOutcome): string {
  const left = outcome.not_attempted.length
  const parts = [`It stopped part-way: ${outcome.counts.sent} sent`]
  if (outcome.counts.failed > 0) parts.push(`${outcome.counts.failed} could not be sent`)
  if (left > 0) parts.push(`${left} not yet tried`)
  return `${parts.join(', ')}. Press "Review and send" to carry on with the rest: nobody who has already received it receives it twice. Keep the subject and the message as they are, or it is sent as a new e-mail to everyone.`
}

/** The line above the list: how many went out of how many. */
export function summarySentence(outcome: EmailOutcome): string {
  const total = outcome.results.length
  const parts = [`Sent to ${outcome.counts.sent} of ${candidatesIn(total)}.`]
  if (outcome.counts.not_sent > 0) parts.push(`${outcome.counts.not_sent} not sent.`)
  if (outcome.counts.failed > 0) parts.push(`${outcome.counts.failed} could not be sent.`)
  return parts.join(' ')
}

export function BulkEmailDialog(props: BulkDialogProps) {
  const refusal = selectionSentence('email', props.candidates.length)
  if (refusal) return <BulkRefusal title="Send e-mail" sentence={refusal} onClose={props.onClose} onCloseAutoFocus={props.onCloseAutoFocus} />
  return <EmailForm {...props} />
}

function EmailForm({ candidates, onClose, onCloseAutoFocus }: BulkDialogProps) {
  const ids = React.useId()
  const subjectId = `${ids}-subject`
  const bodyId = `${ids}-body`
  const detailId = `${ids}-detail`
  const subjectErrorId = `${ids}-subject-error`
  const bodyErrorId = `${ids}-body-error`
  const send = useSendBulkEmail()
  const check = useCheckBulkEmail()
  const [checkNote, setCheckNote] = React.useState<string | null>(null)
  const [subject, setSubject] = React.useState('')
  const [body, setBody] = React.useState('')
  const [fieldErrors, setFieldErrors] = React.useState<{ subject?: string; body?: string }>({})
  const [confirming, setConfirming] = React.useState(false)
  const confirmFocus = useReturnFocus()
  const [mailOff, setMailOff] = React.useState(false)
  const [outcome, setOutcome] = React.useState<EmailOutcome | null>(null)
  const textRef = React.useRef<HTMLTextAreaElement>(null)
  const pendingSelection = React.useRef<{ start: number; end: number } | null>(null)
  const count = candidates.length
  // ONE REFERENCE PER MESSAGE: the same people, subject and text always carry the same one, so a double press or a retry after a lost answer cannot send twice (the server answers a
  // repeat from its record); another subject, text or list is another message and gets its own. Kept in a ref: it must survive a failed request and must not redraw anything.
  const batch = React.useRef<{ key: string; id: string } | null>(null)
  const batchId = () => {
    const key = JSON.stringify([candidates.map((candidate) => candidate.id), subject.trim(), body.trim()])
    if (!batch.current || batch.current.key !== key) batch.current = { key, id: newBatchId() }
    return batch.current.id
  }

  // After a detail is put into the text, the cursor goes back to just after it (a controlled text box would otherwise jump to the end).
  React.useLayoutEffect(() => {
    const wanted = pendingSelection.current
    const box = textRef.current
    if (!wanted || !box) return
    pendingSelection.current = null
    box.focus()
    box.setSelectionRange(wanted.start, wanted.end)
  }, [body])

  const insertDetail = (key: string) => {
    const detail = EMAIL_DETAILS.find((candidate) => candidate.key === key)
    const box = textRef.current
    if (!detail || !box || send.busy) return
    if (box.value.length + detail.token.length > EMAIL_BODY_MAX) {
      setFieldErrors((errors) => ({ ...errors, body: MESSAGE_TOO_LONG }))
      return
    }
    const result = insertAtCursor({ text: box.value, start: box.selectionStart ?? box.value.length, end: box.selectionEnd ?? box.value.length }, detail.token)
    pendingSelection.current = { start: result.start, end: result.end }
    setBody(result.text)
    setFieldErrors((errors) => ({ ...errors, body: undefined }))
    send.clearFailure()
  }

  /** Both boxes must hold something before the person is asked to confirm. */
  const review = (event: React.MouseEvent<HTMLButtonElement>) => {
    const missing = {
      subject: subject.trim() === '' ? SUBJECT_REQUIRED : undefined,
      body: body.trim() === '' ? MESSAGE_REQUIRED : undefined,
    }
    setFieldErrors(missing)
    setMailOff(false)
    if (missing.subject || missing.body) return
    confirmFocus.remember(event.currentTarget)
    setConfirming(true)
  }

  /** For a person whose answer never arrived: asks the server what the batch has done. Never sends anything. */
  const checkWhatWasSent = async () => {
    const id = batch.current?.id
    if (!id) return
    setCheckNote(null)
    const answer = await check.run(id)
    if (!answer) return
    const found = answer.outcome
    if (!found) {
      send.clearFailure()
      setCheckNote(CHECK_NOT_FOUND_SENTENCE)
    } else if (found.state === 'running') {
      setCheckNote(CHECK_RUNNING_SENTENCE)
    } else if (found.state === 'interrupted') {
      send.clearFailure()
      setCheckNote(interruptedSentence(found))
    } else {
      send.clearFailure()
      setOutcome(found)
    }
  }

  const submit = async () => {
    setCheckNote(null)
    const answer = await send.run(candidates.map((candidate) => candidate.id), { subject, body, batchId: batchId() })
    // A second press while the first is on its way did nothing, so it must not close the confirm the first press is waiting behind.
    if (answer === undefined) return
    setConfirming(false)
    if (!answer) return
    if (!answer.mail_open) {
      // Nothing went out. The form comes back with the text as it was. The next try is a new message (a new reference): the server keeps this answer for 24 hours and would
      // otherwise repeat "switched off" after an administrator has switched e-mail on.
      batch.current = null
      setMailOff(true)
      return
    }
    setOutcome(answer)
  }

  // The server's 422 is one sentence with no field name: "The subject cannot contain line breaks." is about the subject, "These details are not known: ..." and
  // "Write a message." are about the message, and anything about the number of candidates goes on top.
  const rule = fieldRule(send.failure, ['subject', 'body'], aboutWhichBox)
  const subjectError = fieldErrors.subject ?? (rule?.field === 'subject' ? rule.sentence : null)
  const bodyError = fieldErrors.body ?? (rule?.field === 'body' ? rule.sentence : null)
  const formError = failureSentence(send.failure, { refused: EMAIL_REFUSED, rule, unsureNote: UNSURE_NOTE })

  return (
    <BulkDialogFrame
      title="Send e-mail"
      description={selectedSentence(count)}
      busy={send.busy}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
      footer={
        outcome ? (
          <Button type="button" onClick={onClose}>
            Close
          </Button>
        ) : (
          <>
            <Button type="button" variant="outline" disabled={send.busy} onClick={onClose}>
              Cancel
            </Button>
            <Button type="button" disabled={send.busy} onClick={review}>
              Review and send
            </Button>
          </>
        )
      }
    >
      {outcome ? (
        <div className="flex flex-col gap-3">
          <p role="status" className="text-sm font-medium text-foreground">
            {summarySentence(outcome)}
          </p>
          {outcome.replayed && <p className="text-sm text-muted-foreground">{REPLAYED_SENTENCE}</p>}
          {stoppedSentence(outcome) && (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {stoppedSentence(outcome)}
            </p>
          )}
          {!outcome.logged && (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {NOT_LOGGED_SENTENCE}
            </p>
          )}
          <ul aria-label="What happened to each candidate" className="flex max-h-72 flex-col gap-1 overflow-y-auto text-sm">
            {outcome.results.map((row, index) => (
              <li key={`${row.application_id}-${index}`} className="flex flex-wrap gap-x-2 border-b border-border/60 py-1.5 last:border-b-0">
                <span className="font-medium text-foreground">{row.name}</span>{' '}
                <span className={row.result === 'sent' ? 'text-foreground' : 'text-destructive'}>{resultSentence(row)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <>
          {mailOff && (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {MAIL_SWITCHED_OFF_SENTENCE} Your subject and message are kept below. Ask an administrator to switch e-mail on, then send again.
            </p>
          )}
          <FailureAlert sentence={formError} />
          {send.failure?.unsure && (
            <div>
              <Button type="button" variant="outline" size="sm" disabled={send.busy || check.busy} onClick={() => void checkWhatWasSent()}>
                {check.busy ? 'Checking…' : 'Check what was sent'}
              </Button>
            </div>
          )}
          <FailureAlert sentence={check.failure?.kind === 'missing' ? CHECK_UNAVAILABLE_SENTENCE : failureSentence(check.failure, { refused: EMAIL_REFUSED, rule: null })} />
          {checkNote && (
            <p role="status" className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm text-foreground">
              {checkNote}
            </p>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor={subjectId} className="text-sm font-medium text-foreground">
              Subject
            </label>
            <Input
              id={subjectId}
              value={subject}
              maxLength={EMAIL_SUBJECT_MAX}
              readOnly={send.busy}
              aria-invalid={subjectError ? true : undefined}
              aria-describedby={subjectError ? subjectErrorId : undefined}
              onChange={(event) => {
                setSubject(event.target.value.replace(/[\r\n]+/g, ' '))
                setFieldErrors((errors) => ({ ...errors, subject: undefined }))
                send.clearFailure()
              }}
            />
            {subjectError && (
              <p id={subjectErrorId} role="alert" className="text-sm text-destructive">
                {subjectError}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={bodyId} className="text-sm font-medium text-foreground">
              Message
            </label>
            <Textarea
              id={bodyId}
              ref={textRef}
              value={body}
              maxLength={EMAIL_BODY_MAX}
              readOnly={send.busy}
              aria-invalid={bodyError ? true : undefined}
              aria-describedby={bodyError ? `${bodyErrorId} ${detailId}-help` : `${detailId}-help`}
              className="min-h-40 text-sm leading-6"
              onChange={(event) => {
                setBody(event.target.value)
                setFieldErrors((errors) => ({ ...errors, body: undefined }))
                send.clearFailure()
              }}
            />
            {bodyError && (
              <p id={bodyErrorId} role="alert" className="text-sm text-destructive">
                {bodyError}
              </p>
            )}
            <p id={`${detailId}-help`} className="text-xs text-muted-foreground">
              {HELP}
            </p>
          </div>

          <div className="flex flex-col gap-1.5 sm:max-w-xs">
            <label htmlFor={detailId} className="text-sm font-medium text-foreground">
              Insert a detail
            </label>
            <Select
              id={detailId}
              aria-label="Insert a detail"
              value=""
              placeholder="Choose a detail"
              options={EMAIL_DETAILS.map((detail) => ({ label: detail.label, value: detail.key }))}
              disabled={send.busy}
              onChange={insertDetail}
            />
          </div>

          <p aria-live="polite" className="text-sm font-medium text-foreground">
            {`This will go to ${candidatesIn(count)}.`}
          </p>
        </>
      )}

      <ConfirmDialog
        open={confirming}
        onOpenChange={(open) => {
          if (!open && !send.busy) setConfirming(false)
        }}
        title={`Send this e-mail to ${candidatesIn(count)}?`}
        description="It is sent to each candidate one by one, and it cannot be undone."
        confirmLabel="Send e-mail"
        tone="default"
        busy={send.busy}
        onConfirm={() => void submit()}
        onCloseAutoFocus={confirmFocus.onCloseAutoFocus}
      />
    </BulkDialogFrame>
  )
}

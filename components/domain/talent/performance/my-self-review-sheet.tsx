'use client'

/**
 * "Your self-review": the side sheet where an employee rates their own work for one review cycle, writes their comments and sends them to their manager (Talent > Performance > My performance).
 *
 * What it shows: a sentence about the cycle, Your rating (one choice for each whole point of the cycle's scale, "1 (lowest)" to "N (highest)"; a saved rating that is
 * not a whole point is a choice of its own), Your comments (5,000 characters, with a live count), and three buttons: Cancel, Save (the quiet one) and Send to my manager (the main
 * action). Nothing is required: a rating alone or comments alone is fine. Save is off until something has changed, and nothing at all is sent until a button is pressed.
 *
 * Saving keeps the words and the manager cannot read them yet; "Send to my manager" is what hands the review over. It is on when the form holds a rating or some comments (the comments
 * within 5,000 characters) and nothing is on its way, and it asks first ("Send your self-review to your manager?"), because afterwards the person can no longer change it. On confirm,
 * words that are not saved yet are saved first (the same request as Save, and a refusal of it is said the same way, beside its box), and only when that took does the review go to the
 * manager; a refused save sends nothing. While all of that is on its way the button says "Sending…", the form is locked and Escape does not close the sheet. A refused send is said at
 * the top in the server's own words, every word stays on the sheet, words that were saved first stay saved (the screen is told, so Save is off and closing asks nothing), and focus
 * goes back to the button. After a send the screen closes the sheet and says so.
 *
 * What the server says is shown where it belongs. A sentence about the rating or the comments (a rating beyond the scale, comments that are too long) sits beside that
 * box; anything else, a lost connection or a fault, sits at the top; and what was typed is never lost. A 403 on a save (the manager has the review now) is different: nothing can
 * be saved or sent any more, so the sheet says so at the top and shows what IS saved, read only, with a Close button. The words that were typed and can no longer be saved stay
 * below it in a read-only box, so they can still be copied.
 *
 * Closing with something unsaved asks "Discard your changes?" first, and a question opened from state has no trigger to give focus back to (hooks/use-return-focus.ts):
 * the sheet's own button is remembered by the screen, and each question inside the sheet remembers the button that asked it. While a save or a send is on its way the sheet does not close.
 */

import * as React from 'react'

import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Select } from '@/components/ui/select'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import { useSaveSelfReview, useSendSelfReview } from '@/hooks/use-my-performance'
import { useReturnFocus } from '@/hooks/use-return-focus'
import {
  COMMENTS_TOO_LONG,
  SELF_COMMENTS_MAX,
  commentsAreTooLong,
  countWords,
  draftOf,
  hasChanges,
  hasSomethingToSend,
  isClosedBy,
  normalComments,
  payloadOf,
  pointsOf,
  ratingChoices,
  savedRatingWords,
  sentencesOf,
  type SelfReviewPayload,
  type SelfReviewSentences,
  type SentReview,
} from '@/lib/talent/my-self-review'
import type { PerfReview } from '@/services/talent/performance'
import type { MyTalentFailure } from '@/types/my-talent'

export interface MySelfReviewSheetProps {
  /** The review as the list holds it now: its cycle, its scale and what is saved. */
  review: PerfReview
  /** The sheet is to close: nothing was unsaved, or the person chose to discard it. */
  onClose: () => void
  /** The server took what Save sent. `saved` is what it stored. The screen says so and closes the sheet. */
  onSaved: (saved: SelfReviewPayload) => void
  /** The server took the words as the first step of sending. The sheet stays open, so the screen only puts them on the row: what the sheet calls "saved" follows the row. */
  onStored: (saved: SelfReviewPayload) => void
  /** The server took the review to the manager (or had taken it already). The screen patches the row, says so and closes the sheet. */
  onSent: (sent: SentReview) => void
  /** The server said the self-review is closed: the list behind should be asked again, so the row says where the review stands now. */
  onRefused: () => void
  /** Focus goes back to the button that opened the sheet (hooks/use-return-focus.ts). */
  onCloseAutoFocus?: (event: Event) => void
}

const NOT_GIVEN = 'Not given'

export function MySelfReviewSheet({ review, onClose, onSaved, onStored, onSent, onRefused, onCloseAutoFocus }: MySelfReviewSheetProps) {
  const ids = React.useId()
  const ratingId = `${ids}-rating`
  const commentsId = `${ids}-comments`
  const ratingErrorId = `${ids}-rating-error`
  const commentsErrorId = `${ids}-comments-error`
  const countId = `${ids}-count`
  const lostId = `${ids}-lost`

  const points = pointsOf(review)
  const choices = React.useMemo(() => ratingChoices(points, review.self_rating), [points, review.self_rating])

  const { save, saving } = useSaveSelfReview()
  const { send } = useSendSelfReview()
  const [draft, setDraft] = React.useState(() => draftOf(review))
  const [sentences, setSentences] = React.useState<SelfReviewSentences>({})
  // True once the server has said the self-review is not the caller's to write any more: the sheet then only shows what is saved.
  const [closed, setClosed] = React.useState(false)
  const [discarding, setDiscarding] = React.useState(false)
  // "Discard your changes?" is a question inside the sheet: when it is answered Cancel, focus goes back to where the person was.
  const discardFocus = useReturnFocus()
  // "Send your self-review to your manager?" is another, and it gives focus back to the Send button that asked it.
  const [asking, setAsking] = React.useState(false)
  const askFocus = useReturnFocus()
  // True from the moment the person confirms until the answer is in: the save that may come first AND the send. The save and the send each have a flag of their own, and each is off for
  // an instant between the two; the form must not unlock in that instant.
  const [handing, setHanding] = React.useState(false)
  const going = React.useRef(false)
  const sendButton = React.useRef<HTMLButtonElement>(null)
  const [tryAgain, setTryAgain] = React.useState(0)

  const busy = saving || handing
  const changed = hasChanges(draft, review)
  const tooLong = commentsAreTooLong(draft.comments)
  const canSend = hasSomethingToSend(draft) && !tooLong && !busy
  const commentsSentence = tooLong ? COMMENTS_TOO_LONG : sentences.comments
  // Once the self-review is closed, what the person wrote and never saved stays on the sheet (read only, so it can be copied) instead of vanishing with the form.
  const lostWords = normalComments(draft.comments) === normalComments(review.self_comments) ? '' : normalComments(draft.comments)

  // After a send that did not go through the button is on again, and focus goes back to it. The question that came before gave focus to a button that was off by then, and a
  // browser cannot focus a button that is off, so focus would be on the page behind the sheet.
  React.useEffect(() => {
    if (tryAgain > 0) sendButton.current?.focus()
  }, [tryAgain])

  const requestClose = (opener?: Element | null) => {
    if (busy) return
    if (changed && !closed) {
      discardFocus.remember(opener)
      setDiscarding(true)
    } else onClose()
  }

  // A refused save, wherever it came from (Save, or the save that comes before a send): beside its box, or, when the manager has the review, the read-only view.
  const refuse = (failure: MyTalentFailure) => {
    if (isClosedBy(failure)) {
      setClosed(true)
      setSentences({ top: failure.message })
      onRefused()
      return
    }
    setSentences(sentencesOf(failure))
  }

  const submit = async () => {
    if (busy || closed || !changed || tooLong) return
    setSentences({})
    const result = await save(review.id, payloadOf(draft))
    if (result.ok) {
      onSaved(result.saved)
      return
    }
    refuse(result.failure)
  }

  const askToSend = (opener: Element) => {
    askFocus.remember(opener)
    setAsking(true)
  }

  // The words that are not saved yet go first, with the request Save sends, and only when that took does the review go to the manager. Null when either step did not go through:
  // what the server said is on the sheet by then.
  const handOver = async (): Promise<SentReview | null> => {
    if (changed) {
      const kept = await save(review.id, payloadOf(draft))
      if (!kept.ok) {
        refuse(kept.failure)
        return null
      }
      onStored(kept.saved)
    }
    const answer = await send(review.id)
    if (!answer.ok) {
      setSentences({ top: answer.failure.message })
      return null
    }
    return answer.sent
  }

  const sendIt = async () => {
    // The question fades out for a moment and its button can be pressed again (a double click): only the first press starts a send. A ref and not state, because a second press can
    // arrive before the page has drawn again, and then it still holds the closure of the first.
    if (going.current) return
    going.current = true
    setAsking(false)
    setHanding(true)
    setSentences({})
    const sent = await handOver()
    going.current = false
    setHanding(false)
    if (sent === null) setTryAgain((count) => count + 1)
    else onSent(sent)
  }

  const cycle = String(review.cycle ?? '').trim()

  return (
    <>
      <Sheet
        open
        onOpenChange={(open) => {
          if (!open) requestClose()
        }}
      >
        <SheetContent
          side="right"
          className="flex w-full max-w-full flex-col gap-0 p-0 sm:max-w-md"
          // Escape belongs to the open rating list first (it is not a Radix layer, so Radix would close the whole sheet): the sheet stands aside, and the list closes itself.
          onEscapeKeyDown={(event) => { if (document.querySelector('[role="combobox"][aria-expanded="true"]')) event.preventDefault() }}
          onCloseAutoFocus={onCloseAutoFocus}
        >
          <SheetHeader className="mb-0 border-b border-border px-4 py-4 pr-14 sm:px-6">
            <SheetTitle>Your self-review</SheetTitle>
            <SheetDescription>
              Rate your own work for {cycle === '' ? 'this review' : cycle}. You can save it as you go; your manager reads it only after you send it.
            </SheetDescription>
          </SheetHeader>

          <div className="grid min-h-0 flex-1 grid-cols-1 content-start gap-5 overflow-y-auto px-4 py-4 sm:px-6">
            {sentences.top ? (
              <p role="alert" className="min-w-0 rounded-lg border border-destructive/30 px-3 py-2 text-sm text-destructive">
                {sentences.top}
              </p>
            ) : null}

            {closed ? (
              <>
                <dl className="grid min-w-0 grid-cols-1 gap-4">
                  <div className="flex min-w-0 flex-col gap-1">
                    <dt className="text-sm font-medium text-foreground">Your rating</dt>
                    <dd className="text-sm text-foreground">{savedRatingWords(points, review.self_rating) ?? NOT_GIVEN}</dd>
                  </div>
                  <div className="flex min-w-0 flex-col gap-1">
                    <dt className="text-sm font-medium text-foreground">Your comments</dt>
                    <dd className="whitespace-pre-wrap break-words text-sm text-foreground">{String(review.self_comments ?? '').trim() === '' ? NOT_GIVEN : review.self_comments}</dd>
                  </div>
                </dl>
                {lostWords !== '' ? (
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <label htmlFor={lostId} className="text-sm font-medium text-foreground">
                      What you wrote, which was not saved
                    </label>
                    <Textarea id={lostId} value={lostWords} readOnly rows={6} className="min-h-32 text-base leading-6" />
                  </div>
                ) : null}
              </>
            ) : (
              <>
                <div className="flex min-w-0 flex-col gap-1.5">
                  <label htmlFor={ratingId} className="text-sm font-medium text-foreground">
                    Your rating
                  </label>
                  <Select
                    id={ratingId}
                    aria-label="Your rating"
                    value={draft.rating}
                    placeholder="Choose a rating"
                    options={choices}
                    disabled={busy}
                    className={sentences.rating ? 'border-destructive' : undefined}
                    onChange={(value) => {
                      setDraft((current) => ({ ...current, rating: value }))
                      setSentences((current) => ({ ...current, rating: undefined }))
                    }}
                  />
                  {sentences.rating ? (
                    <p id={ratingErrorId} role="alert" className="text-sm text-destructive">
                      {sentences.rating}
                    </p>
                  ) : null}
                </div>

                <div className="flex min-w-0 flex-col gap-1.5">
                  <label htmlFor={commentsId} className="text-sm font-medium text-foreground">
                    Your comments
                  </label>
                  <Textarea
                    id={commentsId}
                    value={draft.comments}
                    maxLength={SELF_COMMENTS_MAX}
                    rows={8}
                    readOnly={busy}
                    aria-invalid={commentsSentence ? true : undefined}
                    aria-describedby={commentsSentence ? `${countId} ${commentsErrorId}` : countId}
                    className="min-h-40 text-base leading-6"
                    onChange={(event) => {
                      setDraft((current) => ({ ...current, comments: event.target.value }))
                      setSentences((current) => ({ ...current, comments: undefined }))
                    }}
                  />
                  <p id={countId} className="text-sm text-muted-foreground">
                    {countWords(draft.comments)}
                  </p>
                  {commentsSentence ? (
                    <p id={commentsErrorId} role="alert" className="text-sm text-destructive">
                      {commentsSentence}
                    </p>
                  ) : null}
                </div>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border px-4 py-3 sm:px-6">
            {closed ? (
              <Button type="button" variant="outline" onClick={() => onClose()}>
                Close
              </Button>
            ) : (
              <>
                <Button type="button" variant="outline" disabled={busy} onClick={(event) => requestClose(event.currentTarget)}>
                  Cancel
                </Button>
                <Button type="button" variant="secondary" disabled={busy || !changed || tooLong} onClick={() => void submit()}>
                  {saving && !handing ? 'Saving…' : 'Save'}
                </Button>
                <Button ref={sendButton} type="button" aria-haspopup="dialog" disabled={!canSend} onClick={(event) => askToSend(event.currentTarget)}>
                  {handing ? 'Sending…' : 'Send to my manager'}
                </Button>
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={discarding}
        onOpenChange={setDiscarding}
        title="Discard your changes?"
        description="What you changed in your self-review has not been saved."
        confirmLabel="Discard changes"
        onConfirm={() => {
          setDiscarding(false)
          onClose()
        }}
        onCloseAutoFocus={discardFocus.onCloseAutoFocus}
      />

      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="Send your self-review to your manager?"
        description="Your manager can read it as soon as you send it, and you can no longer change it."
        confirmLabel="Send to my manager"
        tone="default"
        onConfirm={() => void sendIt()}
        onCloseAutoFocus={askFocus.onCloseAutoFocus}
      />
    </>
  )
}

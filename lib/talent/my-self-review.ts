/**
 * The self-review on "My performance": the pure parts of the form, so what is offered, what counts as a change and what is sent can be tested without a browser.
 *
 * The server decides everything that matters. It says whether a review is open to the rating of the person it is about (`can_self_review`), how many points the
 * review's cycle is rated on (`rating_scale`), and it refuses what is not allowed with a sentence of its own. This file only turns what it sent into the choices on
 * the screen, and what the person wrote into the two fields the server takes:
 *
 *   - `can_self_review` is the one switch. A row that does not say `true` (an older server sends no flag at all) offers nothing.
 *   - The rating is a list of whole points, 1 up to the scale of the cycle. A rating that is already saved and is not one of them (3.4, keyed by HR from a paper form)
 *     is offered as a choice of its own, so opening the sheet and saving it never rounds it.
 *   - Nothing is required. A rating alone or comments alone is a self-review. The only thing the form itself refuses is more than 5,000 characters of comments.
 *   - What is sent is exactly `self_rating` and `self_comments`: never a manager's, overall or potential rating, never a status or a draft flag, never a person or an
 *     organisation. Who is writing is the bearer token's business, not the body's.
 *   - Saving and sending are two things. Save keeps the words for the person; "Send to my manager" is what hands the review over. It is on when the form holds a rating or
 *     some comments (`hasSomethingToSend`), and what the row says in between is "Saved, not sent to your manager yet" (`reviewPillWords`): only for a review the server marks
 *     open to the person (`can_self_review`), so an older server's rows read as they always did. The send itself sends no body; after it the row is patched with the stage the
 *     server answered with and no more self-review (`sentPatch`).
 */

import { ratingText, scaleOf } from '@/lib/master-setup/rating-scale'
import { reviewStageWords, type MyWords } from '@/lib/talent/my-format'
import type { PerfReview, ReviewStage, SelfReviewPayload } from '@/services/talent/performance'
import type { MyTalentFailure } from '@/types/my-talent'

export type { SelfReviewPayload }

/** The most characters of comments the server takes (`max:5000`). */
export const SELF_COMMENTS_MAX = 5000

/** What the screen says once the server has taken a self-review that the person saved. */
export const SAVED_NOTICE = 'Saved. Press Send to my manager when it is ready.'

/** What the screen says once the server has taken the self-review to the manager (and when it had taken it already). */
export const SENT_NOTICE = 'Sent. Your manager can read your self-review now.'

/** What a review's status pill says while its words are saved and the manager does not have them yet. */
export const SAVED_NOT_SENT = 'Saved, not sent to your manager yet'

/** "5,000" for 5000: a count written the same way in every browser. */
export function formatCount(value: number): string {
  return String(Math.max(0, Math.floor(value))).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/** The sentence for comments that are too long: the server's own, word for word, so the person reads one sentence whoever noticed first. */
export const COMMENTS_TOO_LONG = `Your comments can have at most ${formatCount(SELF_COMMENTS_MAX)} characters.`

/** "1,234 of 5,000 characters": the live count under the comments box. */
export function countWords(comments: string): string {
  return `${formatCount(comments.length)} of ${formatCount(SELF_COMMENTS_MAX)} characters`
}

/** True when the box holds more than the server takes. (A browser stops a person typing past the limit; a saved text from before the limit, or a paste, can still be over it.) */
export function commentsAreTooLong(comments: string): boolean {
  return comments.length > SELF_COMMENTS_MAX
}

/* ------------------------------------------------------------------ *
 * Is the self-review offered, and what does the button say
 * ------------------------------------------------------------------ */

/** True only when the server said so: the review is the caller's own and it is at the self-review stage. Anything else (false, missing, an older server) offers nothing. */
export function canSelfReview(review: Pick<PerfReview, 'can_self_review'>): boolean {
  return review.can_self_review === true
}

/** A rating the server sent as a number (or as numeric text): a finite number from 0 up, else null. */
export function ratingOf(value: unknown): number | null {
  const found = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : Number.NaN
  return Number.isFinite(found) && found >= 0 ? found : null
}

/** Line endings as a text box writes them, and no spaces or blank lines around the words. */
export function normalComments(text: unknown): string {
  return String(text ?? '').replace(/\r\n?/g, '\n').trim()
}

/** True when a rating or some comments are already saved: the button then says Edit, not Write. */
export function hasSavedSelfReview(review: Pick<PerfReview, 'self_rating' | 'self_comments'>): boolean {
  return ratingOf(review.self_rating) !== null || normalComments(review.self_comments) !== ''
}

export function selfReviewButtonWords(review: Pick<PerfReview, 'self_rating' | 'self_comments'>): string {
  return hasSavedSelfReview(review) ? 'Edit your self-review' : 'Write your self-review'
}

/**
 * What the status pill of a review row says. A review the server marks open to its person (`can_self_review`) that already holds a rating or comments is saved but not sent:
 * the manager cannot read it yet, and the pill says so. Every other review says what its stage says (reviewStageWords), exactly as before: nothing saved, a review the manager
 * has, and every row of an older server that sends no flag.
 */
export function reviewPillWords(review: Pick<PerfReview, 'stage' | 'can_self_review' | 'self_rating' | 'self_comments'>): MyWords {
  if (canSelfReview(review) && hasSavedSelfReview(review)) return { label: SAVED_NOT_SENT, tone: 'pending' }
  return reviewStageWords(review.stage)
}

/* ------------------------------------------------------------------ *
 * The rating: one choice for each whole point
 * ------------------------------------------------------------------ */

export interface RatingChoice {
  value: string
  label: string
}

/** The number of points a review's cycle is rated on: 3 to 10, and 5 when the server said nothing usable (what every cycle has always been rated on). */
export function pointsOf(review: Pick<PerfReview, 'rating_scale'>): number {
  return scaleOf(review.rating_scale)
}

/** A rating as the value of a choice: 4 is "4" and 3.4 is "3.4". */
export function ratingKey(rating: number): string {
  return String(rating)
}

/** How a rating reads in the list: "1 (lowest)", "2", "5 (highest)"; one that is not a whole point is written as it is. */
export function ratingLabel(points: number, rating: number): string {
  if (rating === 1) return '1 (lowest)'
  if (rating === points) return `${points} (highest)`
  return ratingText(rating)
}

/**
 * One choice for each whole point from 1 to `points`. A saved rating that is not one of them is added as a choice of its own, in its place in the order, so that nothing
 * is silently changed when the person only edits their comments.
 */
export function ratingChoices(points: number, saved: unknown): RatingChoice[] {
  const choices: RatingChoice[] = []
  for (let point = 1; point <= points; point += 1) choices.push({ value: ratingKey(point), label: ratingLabel(points, point) })

  const kept = ratingOf(saved)
  if (kept !== null && !choices.some((choice) => choice.value === ratingKey(kept))) {
    choices.push({ value: ratingKey(kept), label: ratingLabel(points, kept) })
    choices.sort((a, b) => Number(a.value) - Number(b.value))
  }
  return choices
}

/** The saved rating as the read-only sheet words it, or null when there is none. */
export function savedRatingWords(points: number, saved: unknown): string | null {
  const rating = ratingOf(saved)
  return rating === null ? null : ratingLabel(points, rating)
}

/* ------------------------------------------------------------------ *
 * What the person has written, and what is sent
 * ------------------------------------------------------------------ */

export interface SelfReviewDraft {
  /** Empty for "no rating", otherwise the value of one of the choices. */
  rating: string
  comments: string
}

/** The form as the review holds it: the saved rating and comments, or nothing. */
export function draftOf(review: Pick<PerfReview, 'self_rating' | 'self_comments'>): SelfReviewDraft {
  const rating = ratingOf(review.self_rating)
  return { rating: rating === null ? '' : ratingKey(rating), comments: String(review.self_comments ?? '').replace(/\r\n?/g, '\n') }
}

/** True when the form differs from what is saved. Spaces around the words and the kind of line ending are not a difference. */
export function hasChanges(draft: SelfReviewDraft, saved: Pick<PerfReview, 'self_rating' | 'self_comments'>): boolean {
  return ratingOf(draft.rating) !== ratingOf(saved.self_rating) || normalComments(draft.comments) !== normalComments(saved.self_comments)
}

/** The two fields the server takes, and nothing else. Empty comments are `null`, which clears them. */
export function payloadOf(draft: SelfReviewDraft): SelfReviewPayload {
  const comments = normalComments(draft.comments)
  return { self_rating: ratingOf(draft.rating), self_comments: comments === '' ? null : comments }
}

/** True when the form holds a rating or some comments: the one thing "Send to my manager" needs from the form (the length of the comments is checked on its own). */
export function hasSomethingToSend(draft: SelfReviewDraft): boolean {
  return ratingOf(draft.rating) !== null || normalComments(draft.comments) !== ''
}

/* ------------------------------------------------------------------ *
 * After it is sent
 * ------------------------------------------------------------------ */

/** What the row of a review says once the server has taken it to the manager: its stage, and that the person may not write on it any more. */
export interface SentReview {
  stage: ReviewStage
  can_self_review: false
}

/** The stages a review can be at once it has left the self-review stage (a review that had moved on already answers with the stage it is at). */
const PAST_SELF_REVIEW: readonly ReviewStage[] = ['manager_review', 'calibration', 'final_review', 'completed']

/**
 * The patch for the row of a review the server answered a send for. The stage is the one the server says; anything that is not a stage after the self-review one (nothing,
 * junk, or "self_review" itself) is "manager_review", where a send leads. Nothing else of the answer is taken: the list asked again behind the row says the rest.
 */
export function sentPatch(row: Partial<Pick<PerfReview, 'stage'>> | null | undefined): SentReview {
  const stage = PAST_SELF_REVIEW.find((candidate) => candidate === row?.stage)
  return { stage: stage ?? 'manager_review', can_self_review: false }
}

/* ------------------------------------------------------------------ *
 * What the server said when it did not take it
 * ------------------------------------------------------------------ */

export interface SelfReviewSentences {
  /** Beside "Your rating". */
  rating?: string
  /** Beside "Your comments". */
  comments?: string
  /** At the top of the sheet: whatever is not about one box. */
  top?: string
}

/**
 * Where each sentence of a refusal belongs. A 422 that names `self_rating` or `self_comments` puts its sentence beside that box; anything the server said about another
 * field, and every other kind of failure (a closed self-review, a lost connection, a fault), goes at the top in the server's own words.
 */
export function sentencesOf(failure: MyTalentFailure): SelfReviewSentences {
  const rating = failure.fields.self_rating
  const comments = failure.fields.self_comments
  if (failure.kind === 'rule' && (rating || comments)) {
    const other = Object.entries(failure.fields).find(([field]) => field !== 'self_rating' && field !== 'self_comments')
    return { rating, comments, top: other?.[1] }
  }
  return { top: failure.message }
}

/** A 403 means the self-review is not the caller's to write any more: the sheet then shows what is saved, and nothing can be sent. */
export function isClosedBy(failure: MyTalentFailure): boolean {
  return failure.kind === 'refused'
}

/**
 * The reason an admin gives for changing an assignment's status by hand (LMS-137, owner decision D7, 9 Dec 2026).
 *
 * A hand-set status is an AUDITED OVERRIDE: the server (assignmentController::updateStatus / bulkUpdateStatus) wants a `reason` of 5 to 500 characters, writes who, from, to and why
 * to the audit log, and answers 422 otherwise. This file is the screen's side of that rule: the same bounds, the same way of counting, and the sentences the dialog shows. The server
 * stays the final word - these checks only save a round trip and say what is wrong before the button is pressed.
 */

export const STATUS_REASON_MIN = 5
export const STATUS_REASON_MAX = 500

/**
 * How many characters the server will count: the text is trimmed (Laravel's TrimStrings middleware) and counted by code point (mb_strlen), so an emoji is one, not two.
 */
export function reasonLength(reason: string): number {
  return Array.from(reason.trim()).length
}

export interface ReasonCheck {
  ok: boolean
  length: number
  /** What is wrong, in a sentence, or null when the reason is acceptable. */
  problem: string | null
}

export function checkStatusReason(reason: string): ReasonCheck {
  const length = reasonLength(reason)

  if (length < STATUS_REASON_MIN) {
    return { ok: false, length, problem: `Give a reason of at least ${STATUS_REASON_MIN} characters.` }
  }

  if (length > STATUS_REASON_MAX) {
    return { ok: false, length, problem: `Keep the reason to ${STATUS_REASON_MAX} characters or fewer (${length - STATUS_REASON_MAX} too many).` }
  }

  return { ok: true, length, problem: null }
}

/** The live counter beside the box: "12 / 500". */
export function reasonCounterText(reason: string): string {
  return `${reasonLength(reason)} / ${STATUS_REASON_MAX}`
}

export interface StatusChangeTarget {
  status: string
  /** How many assignments are being changed (1 for the row menu). */
  count: number
  learner?: string | null
  course?: string | null
}

/** The sentence under the dialog's title: what is about to change. */
export function statusChangeSentence(target: StatusChangeTarget): string {
  if (target.count === 1) {
    const learner = (target.learner ?? '').trim()
    const course = (target.course ?? '').trim()
    const who = learner && course ? `${course} for ${learner}` : learner || course || 'this assignment'

    return `Mark ${who} as ${target.status}.`
  }

  return `Mark ${target.count} selected assignments as ${target.status}.`
}

/** The dialog's title. */
export function statusChangeTitle(target: StatusChangeTarget): string {
  return target.count === 1 ? `Mark as ${target.status}` : `Mark ${target.count} assignments as ${target.status}`
}

/**
 * The text to show inside the dialog when the server refuses. For a 422 that is the first field message ("The reason field must be at least 5 characters."), which says more than
 * the envelope's "Validation failed"; for a 403 or anything else it is the server's own message. `fallback` is only for an error that carries no text at all.
 */
export function statusRefusalText(error: unknown, fallback = 'The status could not be changed.'): string {
  const carrier = (error ?? {}) as { errors?: Record<string, unknown>; message?: unknown }

  for (const field of ['reason', 'status', 'ids']) {
    const entry = carrier.errors?.[field]
    const first = Array.isArray(entry) ? entry[0] : entry

    if (typeof first === 'string' && first.trim()) {
      return first.trim()
    }
  }

  return typeof carrier.message === 'string' && carrier.message.trim() ? carrier.message.trim() : fallback
}

/** The one calm line a person who is not admin/HR sees at the top of the screen. */
export const OWN_ASSIGNMENTS_NOTICE = 'This list shows your own assignments and requests.'

/**
 * The words and dates the employee Talent screens use ("Internal jobs", "My performance", "My compensation").
 *
 * Everything here is a translation of a value the server already sent: a date written as three numbers, an enum spelt the way a person says it. Nothing is
 * calculated and nothing is invented. A value this file does not know is shown as the server wrote it, so a new status never disappears from a screen.
 *
 * Dates are read and written as three numbers on purpose: `new Date('2027-01-12')` is UTC midnight, which an Indian morning turns into the day before.
 */

/** The colours the product's status badge has, by the meaning they carry on these screens. */
export type MyTone = 'default' | 'primary' | 'processing' | 'success' | 'warning' | 'pending' | 'error' | 'inactive'

export interface MyWords {
  label: string
  tone: MyTone
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "12 Jan 2027" for "2027-01-12" or "2027-01-12 09:30:00" or "2027-01-12T09:30:00Z"; null when there is no usable date. */
export function formatDay(value: string | null | undefined): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ''))
  if (!match) return null
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  return `${day} ${MONTHS[month - 1]} ${match[1]}`
}

/** Today as "YYYY-MM-DD" in the browser's own time zone (never converted through UTC). */
export function todayIso(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

/** The first ten characters of a date the server sent, when they look like a day. ISO days compare correctly as text. */
export function dayOf(value: string | null | undefined): string | null {
  const text = String(value ?? '').slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null
}

/** A rating as the server sent it, to one decimal ("4.0"); null when there is none. */
export function formatRating(value: number | null | undefined): string | null {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(1) : null
}

function asText(value: string | null | undefined, fallback: string): string {
  const text = String(value ?? '').trim()
  return text === '' ? fallback : text
}

/** "In progress" for "in_progress": the server's own spelling, made readable, for a value this file has no sentence for. */
function readable(value: string | null | undefined): string {
  const text = asText(value, '').replace(/[_-]+/g, ' ').trim().toLowerCase()
  return text === '' ? 'Unknown' : text.charAt(0).toUpperCase() + text.slice(1)
}

/* ------------------------------------------------------------------ *
 * Internal jobs
 * ------------------------------------------------------------------ */

export function applicationWords(status: string | null | undefined): MyWords {
  switch (status) {
    case 'Applied':
      return { label: 'Applied', tone: 'primary' }
    case 'Screening':
      return { label: 'Being screened', tone: 'processing' }
    case 'Interviewing':
      return { label: 'Interview stage', tone: 'processing' }
    case 'Offered':
      return { label: 'Offer made', tone: 'success' }
    case 'Rejected':
      return { label: 'Not selected', tone: 'inactive' }
    case 'Closed':
      return { label: 'Closed', tone: 'inactive' }
    default:
      return { label: readable(status), tone: 'default' }
  }
}

export function moveStatusWords(status: string | null | undefined): MyWords {
  switch (status) {
    case 'Pending':
      return { label: 'Waiting for approval', tone: 'pending' }
    case 'Approved':
      return { label: 'Approved', tone: 'success' }
    case 'Completed':
      return { label: 'Completed', tone: 'success' }
    case 'Cancelled':
      return { label: 'Cancelled', tone: 'inactive' }
    default:
      return { label: readable(status), tone: 'default' }
  }
}

/* ------------------------------------------------------------------ *
 * Performance
 * ------------------------------------------------------------------ */

/** Where a review is, in words an employee uses. The stage HR calls calibration is not one of them: it reads as "Being reviewed". */
export function reviewStageWords(stage: string | null | undefined): MyWords {
  switch (stage) {
    case 'self_review':
      return { label: 'Waiting for your self-review', tone: 'primary' }
    case 'manager_review':
      return { label: 'With your manager', tone: 'processing' }
    case 'calibration':
      return { label: 'Being reviewed', tone: 'processing' }
    case 'final_review':
      return { label: 'Final review', tone: 'processing' }
    case 'completed':
      return { label: 'Completed', tone: 'success' }
    default:
      return { label: readable(stage), tone: 'default' }
  }
}

export function goalStatusWords(status: string | null | undefined): MyWords {
  switch (status) {
    case 'draft':
      return { label: 'Draft', tone: 'default' }
    case 'active':
      return { label: 'In progress', tone: 'primary' }
    case 'achieved':
      return { label: 'Achieved', tone: 'success' }
    case 'partially_achieved':
      return { label: 'Partly achieved', tone: 'warning' }
    case 'missed':
      return { label: 'Missed', tone: 'error' }
    case 'cancelled':
      return { label: 'Cancelled', tone: 'inactive' }
    default:
      return { label: readable(status), tone: 'default' }
  }
}

/**
 * An appraisal's decision, told from the employee's side. Until it is approved it is still being worked on, so the words say only where it stands:
 * the figures and the recommendation inside it are not shown (see `appraisalIsSettled`).
 */
export function appraisalWords(status: string | null | undefined): MyWords {
  switch (status) {
    case 'draft':
      return { label: 'Being prepared', tone: 'default' }
    case 'pending_approval':
      return { label: 'Waiting for approval', tone: 'pending' }
    case 'approved':
      return { label: 'Approved', tone: 'success' }
    case 'rejected':
      return { label: 'Sent back for changes', tone: 'warning' }
    default:
      return { label: readable(status), tone: 'default' }
  }
}

/** True only for an appraisal that has been approved: a draft or a pending one can still change, and is not the employee's to read yet. */
export function appraisalIsSettled(status: string | null | undefined): boolean {
  return status === 'approved'
}

export function bonusWords(status: string | null | undefined): MyWords {
  switch (status) {
    case 'approved':
      return { label: 'Approved, not paid yet', tone: 'pending' }
    case 'paid':
      return { label: 'Paid', tone: 'success' }
    default:
      return { label: readable(status), tone: 'default' }
  }
}

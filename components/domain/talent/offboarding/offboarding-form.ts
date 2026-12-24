/**
 * The "Create exit case" form, as plain functions.
 *
 * Kept out of the 2,500-line screen so the rules can be tested on their own:
 *  - the default dates are worked out WHEN THE FORM OPENS. They were module
 *    constants, so a tab left open overnight (or a page loaded before midnight)
 *    offered yesterday as "today";
 *  - the last working day cannot fall before the notice date (the server
 *    refuses it too; the person is told before the round trip);
 *  - the reporting manager is the employee's OWN manager or nobody. It used to
 *    be "the first other person in the same department", which put a stranger on
 *    the case as the approver.
 */

import { addDaysIso, endsBeforeStart, localIsoDate } from '../onboarding/date-value'

export const DEFAULT_NOTICE_DAYS = 30

export interface ExitCaseForm {
  employee_id: string
  exit_type: string
  exit_reason: string
  notice_date: string
  last_working_day: string
  manager_id: string
  location: string
}

/** A fresh form, dated from `now` (injected so the test needs no fake clock). */
export function blankExitCaseForm(now: Date = new Date()): ExitCaseForm {
  const today = localIsoDate(now)
  return {
    employee_id: '',
    exit_type: 'voluntary',
    exit_reason: '',
    notice_date: today,
    last_working_day: addDaysIso(today, DEFAULT_NOTICE_DAYS),
    manager_id: '',
    location: '',
  }
}

export const LAST_DAY_BEFORE_NOTICE_MESSAGE = 'The last working day must be on or after the notice date.'

/** The message for a last working day that precedes the notice date, else null. */
export function lastDayError(noticeDate: string, lastWorkingDay: string): string | null {
  return endsBeforeStart(noticeDate, lastWorkingDay) ? LAST_DAY_BEFORE_NOTICE_MESSAGE : null
}

/** The first thing wrong with the form, in the order the fields appear; null when it can be sent. */
export function validateExitCaseForm(form: ExitCaseForm): string | null {
  if (!form.employee_id) return 'Choose the employee who is leaving.'
  if (!form.exit_type) return 'Choose the exit type.'
  if (!form.exit_reason) return 'Choose the reason for leaving.'
  if (!form.notice_date) return 'Enter the notice date.'
  if (!form.last_working_day) return 'Enter the last working day.'
  return lastDayError(form.notice_date, form.last_working_day)
}

/**
 * The manager to pre-select for an employee: the one the employee's own record
 * names, when the API sent it; otherwise empty, and the server then applies the
 * employee's reporting manager itself. Never a colleague picked by department.
 */
export function managerForEmployee(option: { manager_id?: string | number | null } | undefined): string {
  const id = option?.manager_id
  return id === null || id === undefined || id === '' ? '' : String(id)
}

/* ------------------------------------------------------------------ *
 * A withdrawn exit (D3, finish run of 24 Dec 2026)
 *
 * HR's "Withdraw this exit" no longer deletes the case: it becomes `Withdrawn`, stays in HR's lists and under its own filter, and nothing more can be done on it. The employee's own
 * withdrawal ("cancelled" in My exit) reads as the same word in HR's lists. The server refuses every write on a withdrawn exit with the sentence below.
 * ------------------------------------------------------------------ */

export const WITHDRAWN_STATUS = 'Withdrawn'

/** The one plain sentence a withdrawn exit says, and the words the server refuses a write on it with. */
export const WITHDRAWN_SENTENCE = 'This exit was withdrawn.'

/** What the page says after HR withdrew an exit. */
export const WITHDRAWN_DONE = 'The exit was withdrawn.'

/** The longest note the server takes with a withdrawal. */
export const WITHDRAW_NOTE_MAX = 500

/** Is this status the Withdrawn one? HR's centre is told `Withdrawn` for both kinds; `cancelled` (the employee's own spelling) is read the same way, in case an older answer sends it. */
export function isWithdrawnStatus(status: string | null | undefined): boolean {
  const word = (status ?? '').trim().toLowerCase()
  return word === 'withdrawn' || word === 'cancelled'
}

/** The word a status is shown as: `Withdrawn` for either spelling of it, every other status as the server wrote it. */
export function statusWord(status: string): string {
  return isWithdrawnStatus(status) ? WITHDRAWN_STATUS : status
}

/** Who withdrew the exit and when, as one plain line; null when the answer says neither. The note HR typed is not part of it (it is shown on its own). */
export function withdrawalLine(withdrawal: { by?: string | null; by_employee?: boolean; on?: string | null } | null | undefined): string | null {
  if (!withdrawal) return null
  const when = (withdrawal.on ?? '').trim()
  const by = withdrawal.by_employee ? 'the employee' : (withdrawal.by ?? '').trim()
  if (by !== '') return `Withdrawn by ${by}${when !== '' ? ` on ${when}` : ''}.`
  return when !== '' ? `Withdrawn on ${when}.` : null
}

/** The note box of the confirmation: at most 500 characters, as the server takes; null when it is fine (an empty note is fine: it is optional). */
export function withdrawNoteError(note: string): string | null {
  return note.trim().length > WITHDRAW_NOTE_MAX ? `The note must not be longer than ${WITHDRAW_NOTE_MAX} characters.` : null
}

/** The server's own sentence for a refused write (a withdrawn exit says "This exit was withdrawn."), else the screen's fallback. */
export function serverSentence(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim() !== '' ? error.message : fallback
}

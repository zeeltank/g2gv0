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

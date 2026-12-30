/**
 * Tests of "exit closes the doors" on an exit case: a fake service that answers from a script and writes down what it was asked, and the few ways a test reaches into the card and the list.
 * Importing this file does NOT install the fake browser; a test imports `../scaffolds/dom-test-kit` first, as every DOM test of this repo does.
 */

import type { LaravelContext } from '../laravel-context'
import type { ExitAccess, ExitAccessService, ExitHandover, FinalDues, PickablePerson } from '../../services/talent/exit-access'

export const CONTEXT: LaravelContext = { token: 'test-token', subInstituteId: '6', syear: '2026', userId: '7', organizationId: '6', orgType: 'corporate', profileId: '4' }

/** A refusal as the API client throws it: an error whose message is the server's sentence and which carries the status. */
export function refusal(message: string, status: number): Error {
  return Object.assign(new Error(message), { status })
}

/** The card of the contract's example: work access closed by the daily job, the login still on, the restore button not allowed. */
export const CARD: ExitAccess = {
  case_id: 3,
  available: true,
  person: { id: 98, name: 'Asha Patel' },
  exit_status: 'Notice Period',
  withdrawn: false,
  last_working_day: '2026-08-30',
  grace_days: 30,
  work_access: { state: 'closed', enforced: true, closes_after: '2026-08-30', closed_at: '2026-08-31 07:00:12', closed_by: 'the daily job' },
  login: { state: 'on', enforced: false, switches_off_after: '2026-09-29', closed_at: null, closed_by: null },
  restored_at: null,
  can: { close_work: false, switch_off_login: true, restore: false },
  why_not: { close_work: 'Work access is already closed.', restore: 'The exit has not been withdrawn.' },
}

/** The card with the parts that matter to a test replaced. */
export function card(over: Partial<ExitAccess> = {}): ExitAccess {
  return { ...CARD, ...over }
}

export const HANDOVER: ExitHandover = {
  person: { id: 98, name: 'Asha Patel' },
  rows: [
    { key: 'tasks', title: 'Open tasks', count: 12, can_reassign: true, items: [{ id: 5512, title: 'Prepare Q3 hiring plan', due: '2026-09-05' }, { id: 5513, title: 'Hand over the vendor list', due: '2026-09-07' }], ids: [5512, 5513] },
    { key: 'reports', title: 'People who report to them', count: 3, can_reassign: true, items: [{ id: 71, title: 'Ravi Shah' }], ids: [71, 72, 73] },
    { key: 'interviews', title: 'Interviews they sit on', count: 2, can_reassign: false, items: [{ id: 40, title: 'Round 2 interview', when: '2026-09-10' }], note: 'Change the interviewer on each interview, in Interviews.' },
    { key: 'approvals', title: 'Approvals waiting on them', count: 1, can_reassign: false, items: [{ id: 9, title: 'Leave request' }], note: 'They fall to the next approver, or to an administrator, when work access closes.' },
  ],
}

/** The draft final dues of the contract's example (section 5): the notice line is worked out, the leave cash-in line needs HR's input, so the total is open. */
export const FINAL_DUES: FinalDues = {
  draft: true,
  label: 'Draft, to be checked by HR',
  currency: 'INR',
  person: { id: 98, name: 'Asha Patel' },
  exit_type: 'voluntary',
  notice_date: '2026-07-31',
  last_working_day: '2026-08-30',
  day_of_pay: { basis: 'calendar_days', label: 'Every calendar day of the month', month: '2026-08', divisor: 31, payroll_divisor: 31 },
  lines: [
    { key: 'notice', title: 'Notice not served', status: 'ok', amount: 0, amount_text: '0.00', working: '30 days of notice are required and 30 days were served, so nothing is short.', needs: [] },
    { key: 'leave_cash_in', title: 'Leave cash-in', status: 'needs_input', amount: null, amount_text: null, working: null, needs: ['Leave policy is not turned on for your organisation.', 'The joining date is not filled in.'] },
  ],
  info: [{ key: 'attendance', text: 'No attendance is recorded for the notice period (21 days working). Shown for HR, not taken off.' }],
  not_included: ['Salary for the days worked in the last month', 'Bonus', 'Gratuity', 'PF and ESI', 'Tax', 'Advances and loans'],
  total: { open: true, amount: null, amount_text: null, so_far: 0, so_far_text: '0.00', reason: '1 line still needs HR input.' },
}

/** The draft with the parts that matter to a test replaced. */
export function finalDues(over: Partial<FinalDues> = {}): FinalDues {
  return { ...FINAL_DUES, ...over }
}

/** The people the picker offers: the leaving person is among them, and must not be offered. */
export const PEOPLE: PickablePerson[] = [
  { value: '98', label: 'Asha Patel' },
  { value: '71', label: 'Ravi Shah' },
  { value: '55', label: 'Meera Joshi' },
]

export type Call = [method: string, ...args: unknown[]]

export interface FakeService extends ExitAccessService {
  calls: Call[]
  /** How many times each method was called. */
  count: (method: string) => number
  /** The arguments of the last call of a method, or null. */
  last: (method: string) => unknown[] | null
}

type Answers = Record<string, (...args: unknown[]) => unknown>

/** What the fake server says for each call, until a test says otherwise. */
const DEFAULT_ANSWERS: Answers = {
  getExitAccess: async () => ({ status: 1, data: CARD }),
  closeWorkAccess: async () => ({
    status: 1,
    message: 'Work access closed for Asha Patel. They can still open their payslips and documents until 29 Sep 2026.',
    data: card({ work_access: { ...CARD.work_access!, state: 'closed' }, can: { close_work: false, switch_off_login: true, restore: false } }),
  }),
  switchOffLogin: async () => ({
    status: 1,
    message: 'The login of Asha Patel is switched off.',
    data: card({
      login: { state: 'off', enforced: true, switches_off_after: '2026-09-29', closed_at: '2026-09-15 10:00:00', closed_by: 'Hema Rao' },
      can: { close_work: false, switch_off_login: false, restore: false },
      why_not: { switch_off_login: 'The login is already switched off.', restore: 'The exit has not been withdrawn.' },
    }),
  }),
  restoreAccess: async () => ({
    status: 1,
    message: 'Access restored for Asha Patel.',
    data: card({ restored_at: '2026-09-05 10:00:00', can: { close_work: false, switch_off_login: true, restore: false } }),
  }),
  getExitHandover: async () => ({ status: 1, data: HANDOVER }),
  getFinalDues: async () => ({ status: 1, data: FINAL_DUES }),
  handOverTasks: async () => ({ status: 1, message: 'Done.', data: { results: [{ task_id: 5512, ok: true, reason: null }, { task_id: 5513, ok: true, reason: null }], summary: { succeeded: 2, failed: 0 } } }),
  handOverReports: async () => ({ status: 1, message: 'Done.', data: {} }),
  getPeople: async () => PEOPLE,
}

/** A service that answers the contract's example and writes down every call. A test replaces any answer by naming the method. */
export function fakeService(over: Partial<Record<keyof ExitAccessService, (...args: never[]) => unknown>> = {}): FakeService {
  const calls: Call[] = []
  const answers: Answers = { ...DEFAULT_ANSWERS, ...(over as Answers) }
  const service: Record<string, unknown> = {}

  for (const [method, answer] of Object.entries(answers)) {
    service[method] = (...args: unknown[]) => {
      calls.push([method, ...args])
      return answer(...args)
    }
  }

  service.calls = calls
  service.count = (method: string) => calls.filter((call) => call[0] === method).length
  service.last = (method: string) => {
    const found = calls.filter((call) => call[0] === method).pop()
    return found ? found.slice(1) : null
  }

  return service as unknown as FakeService
}

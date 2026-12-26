import { failure, myTalentScreen, type Call } from '../talent/my-talent-kit'

/**
 * Test support for the Monthly Payroll screen tests: employees, pay heads and a stand-in for PayrollController that follows ITS rules, not the screen's:
 *
 *  - getEmpMonthlyData pro-rates a head only when payroll_types.day_count is 0 (NULL counts as 0); a head at 1 is a flat amount; zero days pays nothing;
 *    an employee without a salary structure for the year answers `status_code: 0`.
 *  - monthlyPayrollStore recomputes each posted row and refuses the whole save when the figures differ (F-142).
 *
 * The month length is worked out here separately from lib/hrms/monthly-payroll, so a test that uses it is not checking that file against itself.
 * Imported only by tests, from inside the test (it needs the fake DOM).
 */

export type { Call }
export { failure }

export interface Person {
  id: number
  first: string
  last: string
  no: string
  department: string
  /** Attendance-derived days the register opens with. */
  attended: number
  /** Monthly figures per pay head id; absent = no salary structure. */
  structure?: Record<string, number>
}

export interface Head {
  id: number
  name: string
  /** 1 = earning, 2 = deduction. */
  kind: 1 | 2
  /** '0' (or null): pro-rated by days. '1': a flat amount. */
  day_count: string | null
}

export const ABHI: Person = { id: 4301, first: 'Abhi', last: 'Raval', no: 'E-01', department: 'Customer Support', attended: 2, structure: { '13': 15000, '14': 8000 } }
export const DARSHNA: Person = { id: 4402, first: 'Darshna', last: 'Hirani', no: 'E-02', department: 'Development', attended: 1 }
export const DEV: Person = { id: 4503, first: 'Dev', last: 'Sheth', no: 'E-03', department: 'Finance', attended: 0, structure: { '13': 12000, '14': 6000 } }

/** Basic follows the days; DA is a flat amount. That pair is exactly what made "2 days, full salary" happen. */
export const BASIC: Head = { id: 13, name: 'Basic', kind: 1, day_count: '0' }
export const DA: Head = { id: 14, name: 'DA', kind: 1, day_count: '1' }

/** The calendar month a payroll month falls in, counted here on purpose and not with the library under test. */
export function monthLength(month: string, year: number | string): number {
  const index = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].indexOf(String(month).slice(0, 3))
  const calendar = Number(year) + (index < 3 ? 1 : 0)
  return new Date(Date.UTC(calendar, index + 1, 0)).getUTCDate()
}

export function fakeBackend(options: { people?: Person[]; heads?: Head[]; locked?: boolean } = {}) {
  const people = options.people ?? [ABHI, DARSHNA, DEV]
  const heads = options.heads ?? [BASIC, DA]
  const state = {
    saved: new Map<number, { id: number; total_day: string; total_payment: number; total_deduction: number; received_by: string; employee_salary_data: string }>(),
    stores: [] as Array<Record<string, { total_day: string; total_payment: number; payrollHead: Record<string, number> }>>,
    nextId: 9000,
    locked: options.locked ?? false,
  }

  /** What getEmpMonthlyData answers for one employee and one number of days. */
  function breakdown(call: Call): unknown {
    const person = people.find((candidate) => String(candidate.id) === call.query.get('emp_id'))
    if (!person?.structure) return { status_code: 0, message: 'Salary Structure Not Found !!' }

    const days = Number(call.query.get('totalDay') ?? 0)
    const length = monthLength(call.query.get('month') ?? 'Apr', call.query.get('year') ?? '2026')
    const lines: Record<string, number> = {}
    let total = 0

    for (const head of heads) {
      const monthly = person.structure[String(head.id)]
      if (monthly === undefined) continue
      const proRated = head.day_count === null || head.day_count === '0'
      lines[String(head.id)] = days === 0 ? 0 : proRated ? Math.round((monthly / length) * days) : monthly
      total += lines[String(head.id)]
    }

    return { salaryData: { ...lines, total_deduction: 0, total_payment: total }, totalDay: days }
  }

  function respond(call: Call): unknown {
    if (call.path.endsWith('/monthly-payroll/create')) {
      return {
        header: { ...Object.fromEntries(heads.map((head) => [String(head.id), head.name])), total_deduction: 'Total Deduction', total_payment: 'Total Payment', received_by: 'Received By' },
        employeeDetails: people.map((person) => ({
          id: person.id,
          first_name: person.first,
          middle_name: '-',
          last_name: person.last,
          employee_no: person.no,
          department: person.department,
          totalDay: person.attended,
          monthlyData: state.saved.get(person.id) ?? null,
        })),
        months: ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'],
        years: { '2026': '2026-2027' },
      }
    }

    if (call.path.endsWith('/getMonthlyData')) return breakdown(call)

    if (call.path.endsWith('/payroll-type')) {
      return { data: heads.map((head) => ({ id: head.id, payroll_name: head.name, payroll_type: head.kind, amount_type: 1, status: 1, day_count: head.day_count })) }
    }

    if (call.path.endsWith('/monthly-payroll-lock') && call.method === 'GET') return { locked: state.locked, month: call.query.get('month') }

    if (call.path.endsWith('/monthly-payroll-store')) {
      const posted = (call.body as { month: string; year: string; payrollVal: Record<string, { total_day: string; total_payment: number; total_deduction: number; received_by: string; payrollHead: Record<string, number> }> }).payrollVal
      const mismatches: number[] = []

      for (const [id, row] of Object.entries(posted)) {
        const person = people.find((candidate) => String(candidate.id) === id)
        const real = person?.structure
          ? (breakdown({ ...call, query: new URLSearchParams({ emp_id: id, totalDay: String(row.total_day), month: (call.body as { month: string }).month, year: (call.body as { year: string }).year }) }) as { salaryData: { total_payment: number } }).salaryData.total_payment
          : null
        if (real !== null && Math.abs(real - Number(row.total_payment)) >= 0.01) mismatches.push(Number(id))
      }

      if (mismatches.length > 0) {
        return { status: '0', status_code: 0, message: `${mismatches.length} employee(s) had figures that do not match the salary structure held for that employee and month. Nothing was saved.` }
      }

      state.stores.push(posted)
      for (const [id, row] of Object.entries(posted)) {
        state.saved.set(Number(id), {
          id: (state.nextId += 1),
          total_day: row.total_day,
          total_payment: row.total_payment,
          total_deduction: row.total_deduction,
          received_by: row.received_by,
          employee_salary_data: JSON.stringify(row.payrollHead),
        })
      }
      return { status_code: 1, message: 'Monthly payroll saved successfully.' }
    }

    return undefined
  }

  return { state, respond, people, heads }
}

/** The real Monthly Payroll page in the fake browser, with only `fetch` replaced. `respond` answers first, so a test can hold or fail one call. */
export async function openPayroll(options: { people?: Person[]; heads?: Head[]; locked?: boolean; respond?: (call: Call) => unknown | Promise<unknown>; settle?: number } = {}) {
  const backend = fakeBackend(options)
  const screen = await myTalentScreen({
    respond: async (call) => {
      const own = options.respond ? await options.respond(call) : undefined
      return own !== undefined ? own : backend.respond(call)
    },
  })
  const { default: MonthlyPayrollPage } = await import('../../components/domain/hrms/hrit/payroll-management/monthly-payroll/page')
  await screen.mount(screen.k.h(MonthlyPayrollPage, null), options.settle ?? 120, 'administrator')
  return { screen, backend, k: screen.k }
}

export type OpenedPayroll = Awaited<ReturnType<typeof openPayroll>>

/** What a person does on the open screen, in their words. */
export async function helpers(opened: OpenedPayroll) {
  const { textOf, typeInto } = await import('../fields/dom-helpers')
  const { k, screen } = opened

  const text = () => textOf(k.w.document.body)
  const days = (name: string) => k.one(`[aria-label="Attended days for ${name}"]`) as HTMLInputElement | null
  const button = (label: string) => k.all('button').find((candidate) => candidate.getAttribute('aria-label') === label || textOf(candidate) === label) as HTMLButtonElement | undefined
  const row = (name: string) => k.all('tbody tr').find((candidate) => textOf(candidate).includes(name))
  const calls = (suffix: string) => screen.calls.filter((call) => call.path.endsWith(suffix))
  const pause = (ms = 450) => k.tick(ms)

  return {
    text,
    days,
    button,
    row,
    calls,
    pause,
    textOf,
    rowText: (name: string) => (row(name) ? textOf(row(name) as Element) : ''),
    /** The row's cells, in order: employee, days, one per pay head, deduction, net pay, received by, status, actions. */
    cells: (name: string) => {
      const scope = (row(name) ?? k.w.document.body) as HTMLElement
      return Array.from(scope.querySelectorAll('td')).map((cell) => textOf(cell))
    },
    /** Types into the days box the way a person does: one input event per value, which React sees as a keystroke each. */
    type: (name: string, value: string) => {
      const box = days(name)
      if (!box) throw new Error(`There is no days box for ${name}`)
      return typeInto(k, box, value)
    },
    press: async (label: string, wait = 120) => {
      const found = button(label)
      if (!found) throw new Error(`There is no "${label}" button on the page: ${text().slice(0, 300)}`)
      await k.click(found)
      await k.tick(wait)
    },
  }
}

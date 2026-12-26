/**
 * Monthly Payroll, the parts that are arithmetic and text and nothing else: how many days a payroll month has, what a person may type into the
 * "days attended" box, and what the back end's answer means for one row. No React here, so the rules can be tested without a screen.
 *
 * The salary arithmetic itself (pro-rating, PF, PT) stays on the server, in PayrollController::getEmpMonthlyData: the server recomputes every row
 * on save and refuses figures that differ, so a second copy of that arithmetic in the browser could only ever disagree with it.
 */

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** 1 to 12 for 'Apr', 'april', 'APR'; null for anything that is not a month. */
export function monthNumber(month: string): number | null {
  const index = MONTHS.indexOf(String(month ?? '').trim().slice(0, 3).toLowerCase())
  return index === -1 ? null : index + 1
}

/**
 * The calendar year a payroll month falls in. Laravel files January to March under the payroll year + 1 (the financial year runs April to March),
 * and it counts the days of THAT calendar month, so February 2027's length depends on 2027.
 */
export function calendarYearOf(month: string, year: number | string): number {
  const number = monthNumber(month)
  const base = Number(year)
  return number !== null && number <= 3 ? base + 1 : base
}

/** Days in the payroll month the server divides by: 28 to 31. An unreadable month or year falls back to 31, the largest, so the box never clamps too low. */
export function daysInPayrollMonth(month: string, year: number | string): number {
  const number = monthNumber(month)
  const calendarYear = calendarYearOf(month, year)
  if (number === null || !Number.isFinite(calendarYear)) return 31
  return new Date(Date.UTC(calendarYear, number, 0)).getUTCDate()
}

/**
 * What the days box keeps of what was typed or pasted: digits and one decimal point, at most two decimals (the server rounds to two), no
 * leading zeros, and never more than the month has. Half days are allowed. An empty string stays empty so a person can clear the box and retype.
 */
export function sanitizeDays(raw: string, max: number): string {
  let text = String(raw ?? '').replace(/,/g, '.').replace(/[^\d.]/g, '')

  const dot = text.indexOf('.')
  if (dot !== -1) text = text.slice(0, dot + 1) + text.slice(dot + 1).replace(/\./g, '').slice(0, 2)

  if (text.startsWith('.')) text = `0${text}`
  text = text.replace(/^0+(?=\d)/, '')
  if (text === '') return ''

  const value = Number(text)
  if (Number.isFinite(value) && value > max) return String(max)
  return text
}

/** The value sent to the server: "" and "5." become "0" and "5", "2.50" becomes "2.5". */
export function normalizeDays(text: string): string {
  const value = Number(String(text ?? '').trim())
  return Number.isFinite(value) ? String(value) : '0'
}

/** What GET /getMonthlyData answers: `status_code: 0` and a message for "no salary structure", otherwise `salaryData` keyed by pay head id. */
export interface MonthlyBreakdownAnswer {
  status_code?: number | string
  status?: number | string
  message?: string
  salaryData?: Record<string, number | string> | null
}

export type BreakdownResult =
  | { kind: 'ready'; values: Record<string, number>; totalDeduction: number; totalPayment: number }
  /** `missing`: no salary structure for the employee and year. `no-heads`: a structure exists but holds none of the organisation's active pay heads. */
  | { kind: 'no-structure'; reason: 'missing' | 'no-heads' }

/** The three keys Laravel appends after the pay head ids. They are totals, not columns. */
export const SUMMARY_KEYS = new Set(['total_deduction', 'total_payment', 'received_by'])

export function classifyBreakdown(answer: MonthlyBreakdownAnswer): BreakdownResult {
  if (String(answer.status_code ?? answer.status ?? '') === '0') return { kind: 'no-structure', reason: 'missing' }

  const salaryData = answer.salaryData ?? {}
  if (Object.keys(salaryData).length === 0) return { kind: 'no-structure', reason: 'no-heads' }

  const values: Record<string, number> = {}
  for (const [key, value] of Object.entries(salaryData)) {
    if (!SUMMARY_KEYS.has(key)) values[key] = Number(value) || 0
  }

  return {
    kind: 'ready',
    values,
    totalDeduction: Number(salaryData.total_deduction ?? 0) || 0,
    totalPayment: Number(salaryData.total_payment ?? 0) || 0,
  }
}

/**
 * payroll_types.day_count, as the pay calculation reads it: a head is pro-rated by the days attended when the column is NULL or 0 (the old form's "Yes"),
 * and a flat amount for every employee when it is 1 (its "No"). LeaveEncashmentPayroll relies on the same reading. Anything else is not 0, so it is fixed.
 */
export function isProRated(dayCount: number | string | null | undefined): boolean {
  return dayCount === null || dayCount === undefined || String(dayCount) === '0'
}

/** Indian digit grouping, no decimals: 1234567 -> 12,34,567. Payroll figures are whole rupees (the server rounds each head). */
export function formatMoney(value: number): string {
  return Math.round(value).toLocaleString('en-IN')
}

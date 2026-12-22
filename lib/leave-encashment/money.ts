/**
 * Leave encashment: the numbers and words of the page, as pure functions so they can be tested without a browser.
 *
 * ── THE MONEY LINE ──────────────────────────────────────────────────────────
 *
 * The server says what one day is worth (`per_day`: basic pay for the payroll month divided by that month's days). The page shows "About ₹4,839 will be added to your pay for
 * December 2026." while the person types, so it has to work the sum itself: `per_day × days`, rounded half up the way the server rounds (`Math.floor(x + 0.5)`, so 4,838.5 is
 * 4,839, not 4,838). It is always called "about": the server works the real amount when the request is approved, from the basic pay of that month.
 *
 * ── DAYS ────────────────────────────────────────────────────────────────────
 *
 * Whole or half days only, because that is what leave is counted in: "2", "2.5", ".5" and "2.0" are days; "2.3", "-1", "two" and "" are not.
 */

import { formatDayFull } from '@/lib/master-setup/dates'

/** Half up: 0.5 goes up. (`Math.round` rounds a negative half toward zero; `Math.floor(x + 0.5)` is the same rule for every number the page can hold.) */
export function roundHalfUp(value: number): number {
  return Math.floor(value + 0.5)
}

/** What `days` days of leave add to pay when one day is worth `perDay`. Whole units of money. */
export function amountFor(perDay: number, days: number): number {
  return roundHalfUp(perDay * days)
}

const MONEY = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })

/** "₹4,839". */
export function formatMoney(amount: number): string {
  return MONEY.format(amount)
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const MONTH_YEAR = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })

/** "December 2026" for the server's "Dec" and 2026. A month it cannot read comes back as it was given, with the year. */
export function payrollMonthName(month: string | null | undefined, year: number | null | undefined): string {
  const index = MONTHS.indexOf(String(month ?? '').trim().slice(0, 3).toLowerCase())
  const known = typeof year === 'number' && Number.isInteger(year)

  if (index < 0 || !known) return [month ?? '', year ?? ''].join(' ').trim()

  return MONTH_YEAR.format(new Date(Date.UTC(year, index, 1)))
}

/** "12 Dec 2026" for a stamp the server wrote ("2026-12-12 09:30:00" or "2026-12-12T09:30:00Z"). Empty when there is none. */
export function stampDay(value: string | null | undefined): string {
  if (!value) return ''

  return formatDayFull(value.slice(0, 10))
}

/** True while what is typed could still become whole or half days ("", "2", "2.", "2.5", ".5"). */
export function isHalfDaysTyping(text: string): boolean {
  return /^\d{0,3}(\.\d?)?$/.test(text)
}

/** The days a box holds when it holds whole or half days above zero, otherwise null. */
export function readHalfDays(text: string): number | null {
  const trimmed = text.trim()
  if (!/^(\d+|\d*\.[05])$/.test(trimmed)) return null

  const days = Number(trimmed)

  return Number.isFinite(days) && days > 0 ? days : null
}

/** Why the days typed cannot be sent, or null when they can. `max` is what can be cashed in now (0 when nothing can). */
export type DaysProblem = 'invalid' | 'none' | 'too_many'

export function checkDays(text: string, max: number): { days: number } | { problem: DaysProblem } {
  const days = readHalfDays(text)

  if (days === null) return { problem: 'invalid' }
  if (!(max > 0)) return { problem: 'none' }
  if (days > max) return { problem: 'too_many' }

  return { days }
}

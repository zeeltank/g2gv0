/**
 * Master setup: days and months as people read them. Pure, so the rules can be tested without a browser.
 *
 * Every day the server sends is a plain `Y-m-d` (the organisation's own calendar day) and every month a `Y-m`. They are read and written as text and as UTC dates, never through
 * the browser's time zone, so a person in another time zone sees the same day the organisation does.
 */

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/
const MONTH = /^(\d{4})-(\d{2})$/

export interface Ymd {
  y: number
  m: number
  d: number
}

export function parseDay(value: string | null | undefined): Ymd | null {
  const found = DAY.exec(value ?? '')
  if (!found) return null

  const y = Number(found[1])
  const m = Number(found[2])
  const d = Number(found[3])
  const probe = new Date(Date.UTC(y, m - 1, d))

  // 31 Feb is not a day.
  return probe.getUTCFullYear() === y && probe.getUTCMonth() === m - 1 && probe.getUTCDate() === d ? { y, m, d } : null
}

export function isDay(value: string | null | undefined): boolean {
  return parseDay(value) !== null
}

export function toDay({ y, m, d }: Ymd): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

const SHORT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const SHORT_YEAR = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const MONTH_SHORT = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' })

/** "1 Apr" in the year of `today`, "1 Apr 2027" in any other. An unreadable day comes back as it was given. */
export function formatDay(value: string | null | undefined, today?: string | null): string {
  const day = parseDay(value)
  if (!day) return value ?? ''

  const here = parseDay(today)
  const date = new Date(Date.UTC(day.y, day.m - 1, day.d))

  return here && here.y === day.y ? SHORT.format(date) : SHORT_YEAR.format(date)
}

/** "1 Apr 2027", always with the year: for a date a person is about to commit to. */
export function formatDayFull(value: string | null | undefined): string {
  const day = parseDay(value)
  if (!day) return value ?? ''

  return SHORT_YEAR.format(new Date(Date.UTC(day.y, day.m - 1, day.d)))
}

/** "Apr" for "2027-04". */
export function monthShort(value: string): string {
  const found = MONTH.exec(value)
  if (!found) return value

  return MONTH_SHORT.format(new Date(Date.UTC(Number(found[1]), Number(found[2]) - 1, 1)))
}

/** "2027-04" of a day. */
export function monthOf(value: string): string {
  return value.slice(0, 7)
}

/** The first day of the month `month` (1 to 12) that comes strictly after `today`: the start of the next leave year. Null when `today` is not a day or the month is not 1 to 12. */
export function nextCycleStart(today: string, month: number): string | null {
  const day = parseDay(today)
  if (!day || !Number.isInteger(month) || month < 1 || month > 12) return null

  // The 1st of `month` this year is later than today only when today is in an earlier month; on the 1st itself, or after it, the next one is a year on.
  return toDay({ y: day.m < month ? day.y : day.y + 1, m: month, d: 1 })
}

/** True when `value` is today or later. Both are `Y-m-d`, so the text order is the day order. */
export function isTodayOrLater(value: string, today: string): boolean {
  return isDay(value) && isDay(today) && value >= today
}

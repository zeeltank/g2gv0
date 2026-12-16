/**
 * CALENDAR DAYS FOR THE GANTT: NO TIME ZONE ANYWHERE IN THE ARITHMETIC.
 *
 * ═══════════════════════════════════════════════════════════════════════
 * WHAT THIS EXISTS TO STOP (CONTRACT D9, SP-10)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * A task's date is a calendar day, three numbers with no zone. Two ways of handling it lose a day:
 *
 *   - converting a local Date to a string through UTC lands a day EARLY for everyone east of Greenwich (every user of this product);
 *   - parsing the text `2026-12-22` with the Date constructor reads UTC midnight, which renders as the 21st west of Greenwich.
 *
 * And a third, quieter one: adding `n * 24 hours` to a local midnight is off by an hour across a daylight-saving change, and a day that is 23 or 25 hours long turns
 * `Math.round(ms / 86400000)` into a coin toss at the wrong moment.
 *
 * So nothing here touches a Date except at the two edges: reading today's date off the clock (local getters) and handing a Date to a library that wants one. Between the edges a day is an
 * integer, the number of days since 1970-01-01 in the proleptic Gregorian calendar, and `addDays` is `+`. A day cannot be 23 hours long.
 *
 * Text parsing is STRICT. `yyyy-MM-dd` and nothing else: a timestamp, a zero date (`0000-00-00`, which MariaDB without strict mode will store), `2026-02-30` or a two-digit year is
 * `null`, never a guess. A timestamp is refused on purpose: reading only its date part would hide exactly the shifted-day bug above.
 */

import type { DayString } from '@/types/support-projects'

/** Days since 1970-01-01, an integer. Plain `number`: the name says what it is, `Date` is not involved. */
export type Day = number

/** MySQL's own range for a DATE column. Anything outside it is garbage, and two-digit years (which the Date constructor silently moves to 19xx) cannot get in. */
export const MIN_YEAR = 1000
export const MAX_YEAR = 9999

/** Weekdays are numbered as JavaScript and FullCalendar number them: 0 = Sunday ... 6 = Saturday. Monday is 1, the Task Calendar's `firstDay`. */
export const SUNDAY = 0
export const MONDAY = 1
export const SATURDAY = 6

/** Saturday and Sunday (ascending, like every weekday list this code makes), until the feed's `meta.weekend_days` says otherwise. */
export const DEFAULT_WEEKEND_DAYS: readonly number[] = [SUNDAY, SATURDAY]

/* ────────────────────────────────────────────────────────────────────────
 * Civil date <-> day number (Howard Hinnant's days_from_civil / civil_from_days)
 * ──────────────────────────────────────────────────────────────────────── */

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

const MONTH_LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

/** Days in a month, 1 to 12. */
export function daysInMonth(year: number, month: number): number {
  return month === 2 && isLeapYear(year) ? 29 : MONTH_LENGTHS[month - 1]
}

/** A real calendar date in the supported years. */
export function isValidCivil(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false
  if (year < MIN_YEAR || year > MAX_YEAR) return false
  if (month < 1 || month > 12) return false
  return day >= 1 && day <= daysInMonth(year, month)
}

/** The day number of a civil date. The caller has checked it with `isValidCivil` (or built it from a day number). */
export function daysFromCivil(year: number, month: number, day: number): Day {
  const y = month <= 2 ? year - 1 : year
  const era = Math.floor(y / 400)
  const yearOfEra = y - era * 400
  const dayOfYear = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1
  const dayOfEra = yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear
  return era * 146097 + dayOfEra - 719468
}

export interface Civil {
  year: number
  /** 1 to 12 */
  month: number
  /** 1 to 31 */
  day: number
}

export function civilFromDays(value: Day): Civil {
  const z = value + 719468
  const era = Math.floor(z / 146097)
  const dayOfEra = z - era * 146097
  const yearOfEra = Math.floor((dayOfEra - Math.floor(dayOfEra / 1460) + Math.floor(dayOfEra / 36524) - Math.floor(dayOfEra / 146096)) / 365)
  const dayOfYear = dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100))
  const shifted = Math.floor((5 * dayOfYear + 2) / 153)
  const day = dayOfYear - Math.floor((153 * shifted + 2) / 5) + 1
  const month = shifted < 10 ? shifted + 3 : shifted - 9
  const year = yearOfEra + era * 400 + (month <= 2 ? 1 : 0)
  return { year, month, day }
}

/* ────────────────────────────────────────────────────────────────────────
 * Text: `yyyy-MM-dd`, strictly
 * ──────────────────────────────────────────────────────────────────────── */

const DAY_TEXT = /^(\d{4})-(\d{2})-(\d{2})$/

/** `2026-12-22` to a day number; null for anything else (a timestamp, a zero date, a day that does not exist, a non-string). */
export function parseDay(value: unknown): Day | null {
  if (typeof value !== 'string') return null
  const match = DAY_TEXT.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  return isValidCivil(year, month, day) ? daysFromCivil(year, month, day) : null
}

export function isDayString(value: unknown): value is DayString {
  return parseDay(value) !== null
}

function pad(value: number, length: number): string {
  return String(value).padStart(length, '0')
}

/** A day number to `yyyy-MM-dd`. Throws for a number that is not a day in the supported years: a silent `NaN-NaN-NaN` would be sent to the server. */
export function formatDay(value: Day): DayString {
  if (!Number.isInteger(value)) throw new RangeError(`Not a day number: ${String(value)}`)
  const { year, month, day } = civilFromDays(value)
  if (year < MIN_YEAR || year > MAX_YEAR) throw new RangeError(`Day ${value} is outside ${MIN_YEAR}..${MAX_YEAR}`)
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`
}

/* ────────────────────────────────────────────────────────────────────────
 * Arithmetic
 * ──────────────────────────────────────────────────────────────────────── */

function requireWhole(delta: number, what: string): void {
  if (!Number.isInteger(delta)) throw new RangeError(`${what} must be a whole number of days, got ${String(delta)}`)
}

/** `value` plus `delta` calendar days. Exact across every daylight-saving change, because it is an addition. */
export function addDays(value: Day, delta: number): Day {
  requireWhole(delta, 'delta')
  return value + delta
}

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export function diffDays(from: Day, to: Day): number {
  return to - from
}

/** The same on text, null when either end is not a day (or the result leaves the supported years). */
export function addDaysToText(value: DayString, delta: number): DayString | null {
  requireWhole(delta, 'delta')
  const day = parseDay(value)
  if (day === null) return null
  const moved = day + delta
  const { year } = civilFromDays(moved)
  return year < MIN_YEAR || year > MAX_YEAR ? null : formatDay(moved)
}

export function diffDaysText(from: DayString, to: DayString): number | null {
  const a = parseDay(from)
  const b = parseDay(to)
  return a === null || b === null ? null : b - a
}

/* ────────────────────────────────────────────────────────────────────────
 * The two edges where a Date is involved
 * ──────────────────────────────────────────────────────────────────────── */

/** The calendar day a Date shows on the wall in THIS browser's zone. */
export function dayOfDate(date: Date): Day {
  if (Number.isNaN(date.getTime())) throw new RangeError('Invalid Date')
  return daysFromCivil(date.getFullYear(), date.getMonth() + 1, date.getDate())
}

/** Today, read off the clock in the user's own zone. `now` is a parameter so a test can hold the clock. */
export function todayDay(now: Date = new Date()): Day {
  return dayOfDate(now)
}

/**
 * A Date at the start of that day in the browser's zone, for a library that wants a Date. Where a daylight-saving change removes midnight the engine gives 01:00 of the SAME day, so
 * `dayOfDate(dateOfDay(n)) === n` still holds there.
 */
export function dateOfDay(value: Day): Date {
  const { year, month, day } = civilFromDays(value)
  if (year < MIN_YEAR || year > MAX_YEAR) throw new RangeError(`Day ${value} is outside ${MIN_YEAR}..${MAX_YEAR}`)
  return new Date(year, month - 1, day)
}

/* ────────────────────────────────────────────────────────────────────────
 * Weeks, weekends, months
 * ──────────────────────────────────────────────────────────────────────── */

/** 0 = Sunday ... 6 = Saturday. 1970-01-01, day 0, was a Thursday. */
export function weekday(value: Day): number {
  return (((value + 4) % 7) + 7) % 7
}

/** A weekday as the feed may write it: 0 to 6 as JavaScript, or 7 for Sunday as ISO. Anything else is null. */
export function normalizeWeekday(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value)) return null
  if (value === 7) return SUNDAY
  return value >= 0 && value <= 6 ? value : null
}

/** A list of weekdays as the feed writes it, cleaned: whole numbers 0 to 7 only, 7 read as Sunday, no repeats, ascending. Null when nothing usable is left. */
export function normalizeWeekdays(values: unknown): number[] | null {
  if (!Array.isArray(values)) return null
  const seen = new Set<number>()
  for (const value of values) {
    const day = normalizeWeekday(value)
    if (day !== null) seen.add(day)
  }
  return seen.size === 0 ? null : [...seen].sort((a, b) => a - b)
}

export function isWeekend(value: Day, weekendDays: readonly number[] = DEFAULT_WEEKEND_DAYS): boolean {
  return weekendDays.includes(weekday(value))
}

/** The first day of the week that contains `value`. `weekStart` is 1 (Monday) like the Task Calendar. */
export function startOfWeek(value: Day, weekStart: number = MONDAY): Day {
  const start = normalizeWeekday(weekStart)
  if (start === null) throw new RangeError(`Not a weekday: ${String(weekStart)}`)
  return value - ((weekday(value) - start + 7) % 7)
}

export function startOfMonth(value: Day): Day {
  const { year, month } = civilFromDays(value)
  return daysFromCivil(year, month, 1)
}

/** The first day of the month after the one `value` is in. */
export function startOfNextMonth(value: Day): Day {
  const { year, month } = civilFromDays(value)
  return month === 12 ? daysFromCivil(year + 1, 1, 1) : daysFromCivil(year, month + 1, 1)
}

export function startOfYear(value: Day): Day {
  return daysFromCivil(civilFromDays(value).year, 1, 1)
}

export function startOfNextYear(value: Day): Day {
  return daysFromCivil(civilFromDays(value).year + 1, 1, 1)
}

/* ────────────────────────────────────────────────────────────────────────
 * Words. Fixed English, the way the Task Calendar writes them (`d MMM`, `d MMM yyyy`), through Intl so the
 * month is spelt by the platform, but in a zone-free carrier: a Date at UTC midnight read back with `timeZone: 'UTC'` can show nothing but the civil date it was built from.
 * ──────────────────────────────────────────────────────────────────────── */

const MS_PER_DAY = 86_400_000

const WORDS = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric', weekday: 'short' })
const NARROW_WEEKDAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'narrow' })

export interface DayWords {
  /** `Tue` */
  weekday: string
  /** `22` */
  day: string
  /** `Dec` */
  month: string
  /** `2026` */
  year: string
}

/** A day's name never changes, and a header asks for hundreds of them again and again: each is built once. The cache is emptied if it ever holds 20,000 days (about 55 years). */
const WORDS_CACHE = new Map<Day, Readonly<DayWords>>()

/** The pieces of a day's name. The same frozen object is returned for the same day. */
export function dayWords(value: Day): Readonly<DayWords> {
  const known = WORDS_CACHE.get(value)
  if (known) return known
  const parts = WORDS.formatToParts(new Date(value * MS_PER_DAY))
  const pick = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? ''
  const words: Readonly<DayWords> = Object.freeze({ weekday: pick('weekday'), day: pick('day'), month: pick('month'), year: pick('year') })
  if (WORDS_CACHE.size >= 20_000) WORDS_CACHE.clear()
  WORDS_CACHE.set(value, words)
  return words
}

/** `M`, `T`, `W`... for a narrow header. */
export function narrowWeekday(value: Day): string {
  return NARROW_WEEKDAY.format(new Date(value * MS_PER_DAY))
}

/** `22 Dec`. */
export function formatShort(value: Day): string {
  const words = dayWords(value)
  return `${words.day} ${words.month}`
}

/** `22 Dec 2026`. */
export function formatLong(value: Day): string {
  const words = dayWords(value)
  return `${words.day} ${words.month} ${words.year}`
}

/** `Tue 22 Dec 2026`: the name a screen reader reads for a day cell. */
export function formatFull(value: Day): string {
  const words = dayWords(value)
  return `${words.weekday} ${words.day} ${words.month} ${words.year}`
}

/** `Dec 2026`. */
export function formatMonthYear(value: Day): string {
  const words = dayWords(value)
  return `${words.month} ${words.year}`
}

export function formatMonth(value: Day): string {
  return dayWords(value).month
}

export function formatYear(value: Day): string {
  return dayWords(value).year
}

/**
 * A span as words: `22 Dec`, `22 to 24 Dec`, `30 Dec to 2 Jan`. The year is written when it matters: when the two ends are in different years, or when `referenceYear` is given and the span
 * is in another year than that one (so "22 Dec" in the year being looked at and "22 Dec 2027" a year on). "to", not a dash: a screen reader says it.
 */
export function formatSpan(from: Day, to: Day, referenceYear?: number): string {
  const [first, last] = from <= to ? [from, to] : [to, from]
  if (first === last) {
    const year = civilFromDays(first).year
    return referenceYear !== undefined && year !== referenceYear ? formatLong(first) : formatShort(first)
  }
  const a = civilFromDays(first)
  const b = civilFromDays(last)
  if (a.year !== b.year) return `${formatLong(first)} to ${formatLong(last)}`
  const withYear = referenceYear !== undefined && a.year !== referenceYear
  if (a.month === b.month) return `${a.day} to ${withYear ? formatLong(last) : formatShort(last)}`
  return `${formatShort(first)} to ${withYear ? formatLong(last) : formatShort(last)}`
}

/**
 * Date-only values for the Talent lifecycle forms, as plain functions.
 *
 * The product DatePicker hands back a Date (or a string); the API wants
 * "YYYY-MM-DD". `toISOString()` converts to UTC first, which moves an Indian
 * morning (00:00-05:30) onto the previous day, so every date here is read and
 * written in LOCAL time.
 */

/** "2026-12-30" for a local date. */
export function localIsoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** What a DatePicker emits (or an API string), as "YYYY-MM-DD"; '' when there is none. */
export function toIsoDate(value?: Date | string | null): string {
  if (!value) return ''
  if (typeof value === 'string') return value.slice(0, 10)
  return Number.isNaN(value.getTime()) ? '' : localIsoDate(value)
}

/** The ISO date `days` after `from` (local time). */
export function addDaysIso(from: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(from)
  if (!match) return ''
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  date.setDate(date.getDate() + days)
  return localIsoDate(date)
}

/** True when both dates are present and `end` falls before `start`. ISO strings compare correctly. */
export function endsBeforeStart(start: string | null | undefined, end: string | null | undefined): boolean {
  return Boolean(start && end && end < start)
}

/**
 * Dates of the composer: the "When" choices, in the viewer's own time zone. A value is a `YYYY-MM-DDTHH:mm` string read in that zone (what a date field and a time field give together);
 * it becomes an instant with `new Date(...).toISOString()` only when it is sent. Pure: every function takes `now`, none reads the clock.
 */
import { addDays, format, nextMonday } from 'date-fns'

/** The server refuses a time that is not in the future; the screens ask for a minute of room so a slow upload cannot make a chosen time late. */
export const MIN_LEAD_MS = 60_000

/** The time a quick choice picks. */
export const QUICK_HOUR = 9

export interface QuickChoice {
  id: 'tomorrow' | 'monday'
  label: string
  date: Date
}

function atHour(day: Date, hour: number): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, 0, 0, 0)
}

/** "Tomorrow 9:00 am" and "Next Monday 9:00 am" (a Monday today means the Monday after). */
export function quickChoices(now: Date): QuickChoice[] {
  return [
    { id: 'tomorrow', label: 'Tomorrow 9:00 am', date: atHour(addDays(now, 1), QUICK_HOUR) },
    { id: 'monday', label: 'Next Monday 9:00 am', date: atHour(nextMonday(now), QUICK_HOUR) },
  ]
}

/** `YYYY-MM-DDTHH:mm` for a date, in the viewer's zone ('' for nothing). */
export function toLocalValue(date: Date | null | undefined): string {
  return date && !Number.isNaN(date.getTime()) ? format(date, "yyyy-MM-dd'T'HH:mm") : ''
}

/** The date part and the time part of a local value (`'2027-01-12T10:30'` gives `'2027-01-12'` and `'10:30'`). */
export function splitLocal(value: string): { date: string; time: string } {
  const [date = '', time = ''] = value.split('T')
  return { date, time: time.slice(0, 5) }
}

/** The two fields together. A date with no time takes 9:00, so choosing a day is enough; no date means no value. */
export function joinLocal(date: string, time: string): string {
  if (!date) return ''
  return `${date}T${time || `${String(QUICK_HOUR).padStart(2, '0')}:00`}`
}

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/

/** A local value as a date in the viewer's zone; null when it is empty or not a real date and time. */
export function parseLocal(value: string): Date | null {
  const match = LOCAL.exec(value)
  if (!match) return null
  const [year, month, day, hour, minute] = match.slice(1).map(Number)
  const date = new Date(year, month - 1, day, hour, minute, 0, 0)
  const same = date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day && date.getHours() === hour && date.getMinutes() === minute
  return same ? date : null
}

/** An ISO instant for a local value; null when it is empty or invalid. */
export function toInstant(value: string): string | null {
  return parseLocal(value)?.toISOString() ?? null
}

/** True when the local value is at least a minute away. */
export function isFarEnough(value: string, now: Date): boolean {
  const date = parseLocal(value)
  return date !== null && date.getTime() - now.getTime() >= MIN_LEAD_MS
}

/** The earliest day a date field should offer (today). */
export function minDay(now: Date): string {
  return format(now, 'yyyy-MM-dd')
}

/** A time was typed before any date: today when that time is still ahead, else tomorrow. */
export function dateForTime(time: string, now: Date): string {
  const today = minDay(now)
  if (isFarEnough(joinLocal(today, time), now)) return today
  return minDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))
}

/** Which quick choice a local value is (so the button can show it is the one in use), or null. */
export function matchingQuickChoice(value: string, now: Date): QuickChoice['id'] | null {
  return quickChoices(now).find((choice) => toLocalValue(choice.date) === value)?.id ?? null
}

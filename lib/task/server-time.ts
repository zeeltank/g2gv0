/**
 * How the task screens read a time the server sent.
 *
 * The server stores every task time as UTC wall clock. Most lists send it with an offset ("2026-12-08T07:54:49+00:00"), but older responses (comments, the activity
 * feed, audit rows, extension and backlog rows) send "2026-12-08 07:54:49" with the zone left off. `new Date()` reads that as the BROWSER'S local time, so a task created five
 * minutes ago read "6 h ago" in Asia/Kolkata and "just now" in America/Los_Angeles. A time with no zone is UTC here; a time with an offset is read as written.
 *
 * The zone-reading itself is `parseServerTime` in lib/workflows/time.ts, the one the GTM screens already use, so a time shows the same moment on every screen.
 * Everything below is pure: pass `now`, `locale` and `timeZone` to make a result independent of the machine it runs on.
 */

import { parseServerTime } from '../workflows/time'

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/

/** The moment a server time names, or null when it names none. A bare date is the UTC midnight `new Date('2026-12-08')` always was. */
export function parseTaskTime(value: string | null | undefined): Date | null {
  const text = value?.trim()
  if (!text) return null
  return parseServerTime(DATE_ONLY.test(text) ? `${text}T00:00:00` : text)
}

/** `3 min ago`, `2 h ago`, `yesterday`, else the date. Nothing for no time; the text itself for text that is not a time. A time up to a minute ahead of this clock is "just now". */
export function relativeAgo(value: string | null | undefined, now: Date = new Date()): string {
  if (!value) return ''
  const then = parseTaskTime(value)
  if (!then) return value
  const minutes = Math.round((now.getTime() - then.getTime()) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days} days ago`
  return then.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

/** `8 Dec 2026, 13:24`: the moment, on the wall clock of the browser (or of `timeZone`). `fallback` for no time; the text itself for text that is not a time. */
export function formatServerDateTime(value: string | null | undefined, locale?: string, timeZone?: string, fallback = ''): string {
  if (!value) return fallback
  const date = parseTaskTime(value)
  if (!date) return value
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone }).format(date)
}

/** The browser's own full date and time (`12/8/2026, 1:24:49 PM` in en-US): the audit log's long-standing look, now of the right moment. */
export function formatServerTimestamp(value: string | null | undefined, locale?: string, timeZone?: string): string {
  if (!value) return ''
  const date = parseTaskTime(value)
  if (!date) return value
  return date.toLocaleString(locale, { timeZone })
}

/** The date part only, in the browser's short numeric form. */
export function formatServerDate(value: string | null | undefined, locale?: string, timeZone?: string, fallback = '—'): string {
  if (!value) return fallback
  const date = parseTaskTime(value)
  if (!date) return value
  return date.toLocaleDateString(locale, { timeZone })
}

/** `YYYY-MM-DD` of the moment on the browser's calendar. `value.slice(0, 10)` is the day the UTC text starts with, a day behind for 5.5 h after midnight in Kolkata. */
export function serverLocalDay(value: string | null | undefined): string | null {
  const date = parseTaskTime(value)
  if (!date) return null
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

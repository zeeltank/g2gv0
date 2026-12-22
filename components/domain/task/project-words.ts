/**
 * The words of the customer-implementation parts of Project Management (the "Part of" and Customer fields, the Customer implementations block, the Tickets tab): what a date, a count or a
 * failure is called on screen. Pure, so the wording is tested without a browser (lib/task/project-words.test.ts).
 *
 * Dates are local calendar days, `yyyy-MM-dd`. They are read through `lib/gantt/dates` and never through `Date.parse` or `toISOString`, so a day cannot move in a zone west or east of
 * Greenwich, and the words come from a zone-free carrier, so server and browser spell the same day the same way.
 */

import { formatLong, parseDay } from '@/lib/gantt/dates'

export const NO_VALUE = '—'

/** `31 Mar 2027`, or a dash for a day that is missing or is not one (a zero date, a timestamp). */
export function dayText(value: string | null | undefined): string {
  const day = parseDay(value)
  return day === null ? NO_VALUE : formatLong(day)
}

export function plural(count: number, one: string, many: string = `${one}s`): string {
  return count === 1 ? one : many
}

/** `2 of 11`. A project with no task has nothing to count yet, and says so rather than "0 of 0". */
export function progressText(progress: { done: number; total: number }): string {
  return progress.total > 0 ? `${progress.done} of ${progress.total}` : 'No tasks yet'
}

/** How full the progress track is, 0 to 100, from the counts (a bar cannot be wider than its track). */
export function progressPercent(progress: { done: number; total: number }): number {
  if (!(progress.total > 0)) return 0
  return Math.min(100, Math.max(0, Math.round((progress.done * 100) / progress.total)))
}

/** A person's two initials for the small round mark; `?` when there is no name (never an empty circle). */
export function initials(name: string | null | undefined): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  const first = words[0][0] ?? ''
  const last = words.length > 1 ? (words[words.length - 1][0] ?? '') : ''
  return (first + last).toUpperCase()
}

/* ────────────────────────────────────────────────────────────────────────
 * Failures
 * ──────────────────────────────────────────────────────────────────────── */

export const NETWORK_SENTENCE = 'We could not reach the server. Check your connection, then try again.'

/**
 * A failure as one sentence a person can act on. `apiClient` keeps only the server's own message of a refusal, and that is what is shown (it is written for the person); a dropped
 * connection has no such message, so it gets one that says what to do. Nothing technical (a status code, "Failed to fetch") reaches the screen.
 */
export function explain(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message.trim() : ''
  if (error instanceof TypeError || /failed to fetch|networkerror|network request failed|load failed/i.test(message)) return NETWORK_SENTENCE
  // `apiClient` words a refusal that had no message of its own as "API Error: 500 Internal Server Error"; that is for a log, not for a person.
  if (message === '' || /^(HTTP \d{3}\b|API Error: \d{3}\b|Request failed)/i.test(message)) return fallback
  return message
}

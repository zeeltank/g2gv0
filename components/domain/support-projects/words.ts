/**
 * The words of the Support Projects screens: what a date, a count, a status or a failure is called on screen. Pure, so the wording is tested without a browser (lib/support-projects-ui).
 *
 * Dates are local calendar days, `yyyy-MM-dd` (CONTRACT D9). They are read and written as three numbers through `lib/gantt/dates` and never through `Date.parse` or `toISOString`, so a day cannot
 * move in a zone west or east of Greenwich, and the words come from a zone-free carrier, so server and browser spell the same day the same way.
 */

import { diffDays, formatLong, formatShort, parseDay, type Day } from '@/lib/gantt/dates'

export const NO_VALUE = '—'

/** `31 Mar 2027`, or a dash for a day that is missing or is not one (a zero date, a timestamp). */
export function dayText(value: string | null | undefined): string {
  const day = parseDay(value)
  return day === null ? NO_VALUE : formatLong(day)
}

/** `22 Dec`. */
export function dayShort(value: string | null | undefined): string {
  const day = parseDay(value)
  return day === null ? NO_VALUE : formatShort(day)
}

/** The project's window in one line: `1 Dec 2026 to 31 Mar 2027` ("to", not a dash: a screen reader says it), or the one end there is. */
export function windowText(start: string | null | undefined, due: string | null | undefined): string {
  const first = parseDay(start)
  const last = parseDay(due)
  if (first !== null && last !== null) return `${formatLong(first)} to ${formatLong(last)}`
  if (last !== null) return `Due ${formatLong(last)}`
  if (first !== null) return `Starts ${formatLong(first)}`
  return 'No dates yet'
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
 * Statuses
 * ──────────────────────────────────────────────────────────────────────── */

/** The project statuses as the server spells them (`ProjectStatus`) and as a person reads them. */
export const PROJECT_STATUSES: ReadonlyArray<{ slug: string; server: string; label: string }> = [
  { slug: 'planning', server: 'PLANNING', label: 'Planning' },
  { slug: 'in-progress', server: 'IN PROGRESS', label: 'In progress' },
  { slug: 'at-risk', server: 'AT RISK', label: 'At risk' },
  { slug: 'completed', server: 'COMPLETED', label: 'Completed' },
]

export function projectStatusWord(status: string | null | undefined): string {
  const text = (status ?? '').trim()
  if (text === '') return NO_VALUE
  const known = PROJECT_STATUSES.find((item) => item.server === text.toUpperCase())
  if (known) return known.label
  if (text.toUpperCase() === 'ARCHIVED') return 'Archived'
  const lower = text.toLowerCase().replace(/[-_]+/g, ' ')
  return lower.charAt(0).toUpperCase() + lower.slice(1)
}

/** One mark per task: done, late, in progress, on hold or pending. Late is the server's own `overdue` (it knows today and what an ongoing duty is); a finished task is never late. */
export type TaskMark = 'done' | 'progress' | 'hold' | 'pending' | 'late'

export function taskMark(status: string | null | undefined, overdue: boolean): TaskMark {
  const word = (status ?? '').trim().toUpperCase().replace(/[-_]+/g, ' ')
  if (word === 'COMPLETED') return 'done'
  if (overdue) return 'late'
  if (word === 'IN PROGRESS') return 'progress'
  if (word === 'ON HOLD') return 'hold'
  return 'pending'
}

export const TASK_MARK_WORD: Readonly<Record<TaskMark, string>> = {
  done: 'Done',
  progress: 'In progress',
  hold: 'On hold',
  pending: 'Pending',
  late: 'Late',
}

/** Whole days a task is past its due day, for "Late 3d"; at least 1 for something the server calls late. Null when there is no due day to count from. */
export function lateDays(today: Day, due: string | null | undefined): number | null {
  const day = parseDay(due)
  if (day === null) return null
  return Math.max(1, diffDays(day, today))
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

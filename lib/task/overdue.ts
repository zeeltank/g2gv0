/**
 * THE OVERDUE-TASK RULE, front-end copy (S1, 30 Dec 2026). One rule for every screen: the back end's `App\Services\TaskManagement\TaskOverdue` says the same thing in PHP and in SQL, and
 * `lib/task/overdue-cases.json` (a byte-identical copy of hp_erp `tests/Fixtures/overdue_cases.json`) is the boundary table both languages are tested against. Change one, change the other.
 *
 * IN PLAIN WORDS
 *  - A task has a DUE DATE (`due_date`, a day). It lasts to the END of that day, so a task due today is not late today.
 *  - FINISHED words (COMPLETED, COMPLETE, DONE, CLOSED, in any case, outer spaces ignored): never late.
 *  - PAUSED words (ON HOLD, ON-HOLD): not late while paused.
 *  - Every other word, a blank and a missing status are OPEN. An unknown word never makes a task late.
 *  - No due date (or an empty / zero one): never late. An ongoing responsibility has no due date, so it is never late.
 *  - Days late = whole days from the due date to today (due yesterday = 1).
 *
 * WHOSE "TODAY". The back end judges on the ORGANISATION'S day. The browser has no organisation clock, so `localToday()` is the browser's own day, which is the organisation's day for everyone sitting in it
 * (a screen that is handed the server's day, like the Gantt feed's `today`, passes it in).
 */

export const FINISHED_STATUSES = ['COMPLETED', 'COMPLETE', 'DONE', 'CLOSED'] as const
export const PAUSED_STATUSES = ['ON HOLD', 'ON-HOLD'] as const

const DAY = /^(\d{4}-\d{2}-\d{2})/

/** The canonical form of a status: capitals, no outer spaces, the spellings of in-progress folded, a blank is PENDING (the same folding the back end's status service does). */
export function canonicalStatus(status: string | null | undefined): string {
  const word = (status ?? '').trim().toUpperCase()
  if (word === 'IN PROGRESS' || word === 'IN-PROGRES') return 'IN-PROGRESS'
  return word === '' ? 'PENDING' : word
}

export function isFinishedStatus(status: string | null | undefined): boolean {
  return (FINISHED_STATUSES as readonly string[]).includes(canonicalStatus(status))
}

export function isPausedStatus(status: string | null | undefined): boolean {
  return (PAUSED_STATUSES as readonly string[]).includes(canonicalStatus(status))
}

/** The due DAY (`YYYY-MM-DD`) of what the wire hands over (a date or a date-time), or null when there is none. */
export function dueDayOf(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null
  const match = DAY.exec(value.trim())
  if (!match || match[1] === '0000-00-00') return null
  return match[1]
}

/** The browser's own day as `YYYY-MM-DD`. */
export function localToday(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

/** THE RULE for one task: late = it has a due day before today, and it is neither finished nor paused. */
export function isTaskOverdue(status: string | null | undefined, dueDate: string | null | undefined, today: string = localToday()): boolean {
  const due = dueDayOf(dueDate)
  return due !== null && due < today && !isFinishedStatus(status) && !isPausedStatus(status)
}

/** Whole days late (due yesterday = 1); 0 for a task that is not late. */
export function daysOverdue(status: string | null | undefined, dueDate: string | null | undefined, today: string = localToday()): number {
  if (!isTaskOverdue(status, dueDate, today)) return 0
  const due = dueDayOf(dueDate) as string
  const [dueYear, dueMonth, dueDay] = due.split('-').map(Number)
  const [year, month, day] = today.split('-').map(Number)
  return Math.round((Date.UTC(year, month - 1, day) - Date.UTC(dueYear, dueMonth - 1, dueDay)) / 86_400_000)
}

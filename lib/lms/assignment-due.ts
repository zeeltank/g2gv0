/**
 * What the small line under an assignment's due date should say.
 *
 * Three mistakes this replaces (seen on the live Assignments screen on 14 Dec 2026):
 *  - a COMPLETED assignment still said "Overdue" because only the date was looked at;
 *  - an assignment due TODAY said "Overdue" because midnight of today is earlier than now;
 *  - the date was read as a UTC instant, so a due date could shift by a day in some time zones.
 * The comparison is by calendar day in the viewer's own time zone, and a finished assignment is never late.
 */
export type DueTone = 'overdue' | 'due-soon' | 'done' | 'none'

export interface DueState {
  text: string
  tone: DueTone
}

const DONE_STATUSES = new Set(['completed', 'complete', 'passed'])

/** 'YYYY-MM-DD' (or an ISO string starting with it) to a local calendar day, or null when it is not a date. */
function calendarDay(value: string | null | undefined): Date | null {
  if (!value) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value))
  if (!match) return null
  const day = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return Number.isNaN(day.getTime()) ? null : day
}

export function assignmentDueState(
  dueDate: string | null | undefined,
  status: string | null | undefined,
  now: Date = new Date(),
): DueState {
  if (DONE_STATUSES.has(String(status ?? '').trim().toLowerCase())) {
    return { text: '', tone: 'done' }
  }

  const due = calendarDay(dueDate)
  if (!due) return { text: '', tone: 'none' }

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const days = Math.round((due.getTime() - today.getTime()) / 86400000)

  if (days < 0) return { text: 'Overdue', tone: 'overdue' }
  if (days === 0) return { text: 'Due today', tone: 'due-soon' }
  return { text: days === 1 ? '1 day left' : `${days} days left`, tone: 'due-soon' }
}

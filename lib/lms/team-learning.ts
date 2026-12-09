/**
 * TEAM LEARNING: the words, dates and rules of the screen (S5, owner decision D6).
 *
 * Pure on purpose. Everything a manager reads on this screen is a sentence built from a few counts and a few dates, and a sentence that is wrong
 * ("1 of 12 people have", "Overdue 1 days", "Due in 0 days") is a bug nobody reports. So the rules live here, away from React, and are pinned by
 * lib/lms/team-learning.test.ts.
 *
 * Dates are calendar days in the browser's own zone, the way the Assignments screen reads a due date: the server sends `yyyy-MM-dd` and means "that day",
 * never an instant, so a person in Mumbai and a person in Toronto both read "Due tomorrow" on the same morning of their own calendars.
 */

import { format } from 'date-fns'

/* ─── Calendar days ────────────────────────────────────────────────────────── */

/** `yyyy-MM-dd` (or the date part of an ISO timestamp) as a LOCAL calendar day; null when it is not a real date (2026-02-31 is not rolled into March). */
export function parseDay(value: string | null | undefined): Date | null {
  if (!value) return null

  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const day = Number(match[3])
  const date = new Date(year, month, day)

  if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) return null
  return date
}

/** Whole calendar days from `from` to `to`, positive when `to` is later. Counted through UTC midnights so a daylight-saving change never makes a day 23 or 25 hours long. */
export function calendarDaysBetween(from: Date, to: Date): number {
  const start = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())
  const end = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate())
  return Math.round((end - start) / 86_400_000)
}

/** `yyyy-MM-dd` of a local day, the shape a date input and the API both use. */
export function toDayString(date: Date): string {
  return format(date, 'yyyy-MM-dd')
}

export function plural(count: number, one: string, many: string): string {
  return count === 1 ? one : many
}

/** "9 Dec 2026". The one date format of the screen. */
export function dayLabel(date: Date): string {
  return format(date, 'd MMM yyyy')
}

/* ─── The due phrase: the signature of this screen ─────────────────────────── */

/** How urgent a due date is: `overdue` is red, `soon` (today up to 7 days ahead, the server's own window) is amber, anything later or absent is plain. */
export type DueTone = 'overdue' | 'soon' | 'later' | 'none'

export interface DueInfo {
  tone: DueTone
  /** Whole days from today to the due date: negative when it has passed. Null when there is no date. */
  days: number | null
  /** "Overdue 12 days", "Due today", "Due tomorrow", "Due in 3 days", "Due 14 Mar", or "No due date". */
  phrase: string
  /** "28 Nov 2026", for the second line; null when there is no date. */
  dateLabel: string | null
}

/** The days ahead that count as "due soon". The summary's `due_in_7_days` and the server's `due_soon` filter use the same window. */
export const DUE_SOON_DAYS = 7

export function dueInfo(due: string | null | undefined, today: Date): DueInfo {
  const date = parseDay(due)
  if (!date) return { tone: 'none', days: null, phrase: 'No due date', dateLabel: null }

  const days = calendarDaysBetween(today, date)
  const dateLabel = dayLabel(date)

  if (days < 0) {
    const late = -days
    return { tone: 'overdue', days, phrase: `Overdue ${late} ${plural(late, 'day', 'days')}`, dateLabel }
  }
  if (days === 0) return { tone: 'soon', days, phrase: 'Due today', dateLabel }
  if (days === 1) return { tone: 'soon', days, phrase: 'Due tomorrow', dateLabel }
  if (days <= DUE_SOON_DAYS) return { tone: 'soon', days, phrase: `Due in ${days} days`, dateLabel }

  const sameYear = date.getFullYear() === today.getFullYear()
  return { tone: 'later', days, phrase: `Due ${format(date, sameYear ? 'd MMM' : 'd MMM yyyy')}`, dateLabel }
}

/** "Active today", "Active yesterday", "Active 5 days ago", "Active 12 Mar 2026"; the honest "No activity recorded" when the server has none (learning done offline leaves no row). */
export function activityPhrase(iso: string | null | undefined, today: Date): string {
  const date = parseDay(iso)
  if (!date) return 'No activity recorded'

  const ago = calendarDaysBetween(date, today)
  if (ago <= 0) return 'Active today'
  if (ago === 1) return 'Active yesterday'
  if (ago <= 30) return `Active ${ago} days ago`
  return `Active ${dayLabel(date)}`
}

/* ─── Who the screen is about ──────────────────────────────────────────────── */

/** Where the numbers come from, as the server decided it from the caller's role. */
export function scopeNoun(scope: string | null | undefined): string {
  if (scope === 'department') return 'your department'
  if (scope === 'organization') return 'the organization'
  return 'your team'
}

/** The line under the page title. */
export function scopeDescription(scope: string | null | undefined): string {
  if (scope === 'department') return 'Everyone in your department'
  if (scope === 'organization') return 'Everyone in the organization'
  if (scope === 'team') return 'The people who report to you'
  return 'The people you manage'
}

/** The three counts the sentence needs; the summary has more. */
export interface SummaryLike {
  scope?: string | null
  people: number
  with_assignments: number
  overdue: number
  due_in_7_days: number
}

/**
 * The state of the team in one sentence: the thing a manager came to find out.
 * "4 of 12 people have something overdue." / "Nothing is overdue. 3 assignments are due in the next 7 days."
 */
export function overviewSentence(summary: SummaryLike): string {
  const noun = scopeNoun(summary.scope)

  if (summary.people <= 0) return `No one is in ${noun} yet.`

  if (summary.overdue > 0) {
    const who = `${summary.people === 1 ? 'person' : 'people'}`
    const verb = summary.overdue === 1 ? 'has' : 'have'
    return `${summary.overdue} of ${summary.people} ${who} ${verb} something overdue.`
  }

  if (summary.with_assignments <= 0) return `No one in ${noun} has learning assigned yet.`

  if (summary.due_in_7_days > 0) {
    const n = summary.due_in_7_days
    return `Nothing is overdue. ${n} ${n === 1 ? 'assignment is' : 'assignments are'} due in the next ${DUE_SOON_DAYS} days.`
  }

  return `Nothing is overdue and nothing falls due in the next ${DUE_SOON_DAYS} days.`
}

/* ─── People ───────────────────────────────────────────────────────────────── */

export type TeamFilterId = 'all' | 'overdue' | 'due_soon' | 'not_started' | 'in_progress' | 'completed'

/** The filters of the People tab, in the order a manager reaches for them. The ids are the API's own. */
export const TEAM_FILTERS: readonly { id: TeamFilterId; label: string }[] = [
  { id: 'all', label: 'Everyone' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'due_soon', label: 'Due soon' },
  { id: 'not_started', label: 'Not started' },
  { id: 'in_progress', label: 'In progress' },
  { id: 'completed', label: 'Completed' },
]

export function filterLabel(filter: string): string {
  return TEAM_FILTERS.find((item) => item.id === filter)?.label ?? 'Everyone'
}

export interface PersonRowLike {
  assigned: number
  not_started: number
  in_progress: number
  completed: number
  overdue: number
  next_due_date: string | null
}

export interface LearningLine {
  /** "1 of 4 completed", or "Nothing assigned". */
  primary: string
  /** The rest of the split, "2 in progress, 1 not started"; null when there is nothing more to say. */
  secondary: string | null
  overdue: number
}

/**
 * One person's learning in two short lines. Completed, in progress and not started split the assignments with no overlap, so they add up to the first
 * figure; overdue cuts across the last two and is reported on its own (the due phrase carries it in colour).
 */
export function learningLine(row: PersonRowLike): LearningLine {
  if (row.assigned <= 0) return { primary: 'Nothing assigned', secondary: null, overdue: 0 }

  const rest: string[] = []
  if (row.in_progress > 0) rest.push(`${row.in_progress} in progress`)
  if (row.not_started > 0) rest.push(`${row.not_started} not started`)

  return {
    primary: `${row.completed} of ${row.assigned} completed`,
    secondary: rest.length > 0 ? rest.join(', ') : null,
    overdue: row.overdue,
  }
}

export interface AttentionGroups<T> {
  overdue: T[]
  soon: T[]
}

/**
 * The people who need a nudge, in two groups: overdue (the oldest due date first) and, of the rest, due within the week (the nearest first). A person is
 * in one group only, the worse one, so nobody is listed twice.
 */
export function attentionGroups<T extends PersonRowLike>(rows: readonly T[], today: Date): AttentionGroups<T> {
  const byDue = (a: T, b: T) => (a.next_due_date ?? '9999-12-31').localeCompare(b.next_due_date ?? '9999-12-31')

  const overdue = rows.filter((row) => row.overdue > 0).sort(byDue)
  const soon = rows
    .filter((row) => {
      if (row.overdue > 0) return false
      const info = dueInfo(row.next_due_date, today)
      return info.tone === 'soon'
    })
    .sort(byDue)

  return { overdue, soon }
}

/** "1–25 of 118". */
export function pageRange(page: number, perPage: number, total: number): string {
  if (total <= 0) return '0'
  const from = (page - 1) * perPage + 1
  const to = Math.min(total, page * perPage)
  return `${from}–${to} of ${total}`
}

/** People are the unit of the count: "1 person", "118 people". */
export function peopleCount(count: number): string {
  return `${count} ${count === 1 ? 'person' : 'people'}`
}

/* ─── One person's courses ─────────────────────────────────────────────────── */

export type CourseStatus = 'not_started' | 'in_progress' | 'completed' | 'pending_approval'

export interface CourseLike {
  status: CourseStatus | string
  due_date: string | null
  overdue?: boolean
}

export type CourseBadge = 'active' | 'processing' | 'inactive' | 'pending' | 'error'

/** The badge a course wears. Overdue wins over not started and in progress; a request still waiting for HR is neither overdue nor an obligation yet. */
export function courseBadge(course: CourseLike, today: Date): { label: string; variant: CourseBadge } {
  if (course.status === 'pending_approval') return { label: 'Waiting for HR', variant: 'pending' }
  if (course.status === 'completed') return { label: 'Completed', variant: 'active' }

  const overdue = course.overdue ?? dueInfo(course.due_date, today).tone === 'overdue'
  if (overdue) return { label: 'Overdue', variant: 'error' }

  if (course.status === 'in_progress') return { label: 'In progress', variant: 'processing' }
  return { label: 'Not started', variant: 'inactive' }
}

/** A reminder makes sense for an obligation that is still open: not for a finished course and not for a request HR has yet to approve. */
export function canRemindCourse(course: Pick<CourseLike, 'status'>): boolean {
  return course.status !== 'completed' && course.status !== 'pending_approval'
}

export interface CertificateLike {
  id?: number
  expires_at: string | null
}

/** How the certificate of a course reads: valid until a date, expiring soon, expired, or without an end. Null when the person has none. */
export function certificatePhrase(
  certificate: CertificateLike | null | undefined,
  today: Date,
): { tone: DueTone; text: string } | null {
  if (!certificate) return null

  const expires = parseDay(certificate.expires_at)
  if (!expires) return { tone: 'none', text: 'Certificate does not expire' }

  const days = calendarDaysBetween(today, expires)
  if (days < 0) {
    const ago = -days
    return { tone: 'overdue', text: `Certificate expired ${ago} ${plural(ago, 'day', 'days')} ago` }
  }
  if (days === 0) return { tone: 'soon', text: 'Certificate expires today' }
  if (days <= 30) return { tone: 'soon', text: `Certificate expires in ${days} ${plural(days, 'day', 'days')}` }
  return { tone: 'later', text: `Certificate valid until ${dayLabel(expires)}` }
}

/* ─── Reminders ────────────────────────────────────────────────────────────── */

/** One reminder slot: the person and, when it is about one course, that course. The server throttles per person, per course, per day, and so does the screen. */
export function reminderKey(userId: number, courseId?: number | null): string {
  return `${userId}:${courseId ?? 'all'}`
}

export type ReminderOutcome =
  /** Sent. */
  | { kind: 'sent' }
  /** The server already sent one today (429): not a failure, the person has been nudged. */
  | { kind: 'already'; message: string }
  /** The person is no longer on the team, or no longer has the course (404). */
  | { kind: 'gone'; message: string }
  | { kind: 'failed'; message: string }

export const REMINDER_ALREADY_FALLBACK = 'This person was already reminded today. Try again tomorrow.'

/** Said with every confirmation: a reminder is a note in the person's notifications in the app, and nothing else. No e-mail, no SMS. */
export const REMINDER_SENT_NOTE = 'It shows in their notifications in the app. No e-mail is sent.'

/** The confirmation of a sent reminder: "Reminder sent to Asha Menon. It shows in their notifications in the app. No e-mail is sent." */
export function reminderSentSentence(name: string | null | undefined): string {
  const who = name && name.trim() !== '' ? ` to ${name.trim()}` : ''
  return `Reminder sent${who}. ${REMINDER_SENT_NOTE}`
}

/** What a failed reminder means for the button: 429 is "already done today", not an error. */
export function reminderOutcomeFromFailure(status: number | null, message: string): ReminderOutcome {
  if (status === 429) return { kind: 'already', message: message || REMINDER_ALREADY_FALLBACK }
  if (status === 404) return { kind: 'gone', message }
  return { kind: 'failed', message }
}

/* ─── Request a course ─────────────────────────────────────────────────────── */

export const REQUEST_NOTE_MAX = 500

export interface RequestDraft {
  courseId: number | null
  dueDate: string
  note: string
}

/** What is wrong with the request, in the words the form shows; null when it can be sent. The server checks the same rules and has the last word. */
export function requestProblem(draft: RequestDraft, today: Date): string | null {
  if (draft.courseId === null) return 'Choose a course.'

  if (draft.dueDate.trim() !== '') {
    const due = parseDay(draft.dueDate)
    if (!due) return 'Enter the due date as a real date.'
    if (calendarDaysBetween(today, due) < 0) return 'The due date cannot be in the past.'
  }

  if ([...draft.note].length > REQUEST_NOTE_MAX) return `Keep the note to ${REQUEST_NOTE_MAX} characters.`
  return null
}

/* ─── Departments ──────────────────────────────────────────────────────────── */

export interface DepartmentLike {
  id: number
  department: string
}

/**
 * The options of the department filter. Same-named departments exist in this product (the catalogue says so), and two identical lines in a list are a
 * trap, so later twins carry their number: "Operations", "Operations (2)".
 */
export function departmentOptions(list: readonly DepartmentLike[]): { value: string; label: string }[] {
  const seen = new Map<string, number>()

  return [...list]
    .filter((item) => item.department && item.department.trim() !== '')
    .sort((a, b) => a.department.localeCompare(b.department))
    .map((item) => {
      const name = item.department.trim()
      const count = (seen.get(name.toLowerCase()) ?? 0) + 1
      seen.set(name.toLowerCase(), count)
      return { value: String(item.id), label: count > 1 ? `${name} (${count})` : name }
    })
}

/** Initials for the avatar: first letters of the first and last word, upper case. */
export function initials(name: string | null | undefined): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  const first = words[0][0] ?? ''
  const last = words.length > 1 ? (words[words.length - 1][0] ?? '') : ''
  return `${first}${last}`.toUpperCase()
}

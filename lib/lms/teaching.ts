/**
 * SESSIONS: the rules of "I'm teaching" and of a learner's own registration (S5).
 *
 * Pure on purpose, like lib/lms/team-learning.ts: who may cancel, what the attendance counts say and which people "Mark all attended" would touch are
 * decisions that change what is written to a learner's record, so they are pinned by lib/lms/teaching.test.ts rather than left inside a click handler.
 */

import { format } from 'date-fns'
import { calendarDaysBetween, parseDay, plural } from './team-learning'

/* ─── A learner's own registration (LMS-044) ───────────────────────────────── */

/**
 * A registration that already has attendance recorded cannot be cancelled: the server refuses it with 409 ("has recorded attendance"), so the screen stops
 * offering it. Cancelled or never registered is a different question (the sheet offers Register); this is only about giving up a seat that was used.
 */
export function canCancelOwnRegistration(status: string | null | undefined): boolean {
  return status !== 'attended' && status !== 'no-show'
}

/** The line that replaces the "Cancel my registration" button once attendance is on record; null while the registration is still open to cancel. */
export function registrationNote(status: string | null | undefined): string | null {
  if (status === 'attended') return 'You attended this session. Your attendance is on record.'
  if (status === 'no-show') return 'You were marked as a no-show for this session. This is on record and cannot be cancelled.'
  return null
}

/* ─── The trainer's list ───────────────────────────────────────────────────── */

export interface TeachingSessionLike {
  id: number
  event_date: string | null
  from_time: string | null
  to_time: string | null
  /** People still plain "registered" (not yet marked). NOT the total: see unmarkedCount. */
  registered: number
  attended: number
  no_show: number
}

/** "09:00 – 10:30", "09:00", or an em dash when the session has no time. Times arrive as H:i or H:i:s. */
export function timeRangeLabel(from: string | null | undefined, to: string | null | undefined): string {
  const start = (from ?? '').slice(0, 5)
  const end = (to ?? '').slice(0, 5)
  return start && end ? `${start} – ${end}` : start || '—'
}

/** The minute a session ends, as a Date; null when its date or end time is missing. */
function endOf(session: Pick<TeachingSessionLike, 'event_date' | 'to_time' | 'from_time'>): Date | null {
  const day = parseDay(session.event_date)
  if (!day) return null

  const time = (session.to_time ?? session.from_time ?? '').slice(0, 5)
  const match = /^(\d{1,2}):(\d{2})$/.exec(time)
  if (!match) return new Date(day.getFullYear(), day.getMonth(), day.getDate(), 23, 59)

  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), Number(match[1]), Number(match[2]))
}

/** Whether the session is over, so attendance can be recorded. A session with no usable date is treated as not over. */
export function sessionEnded(session: Pick<TeachingSessionLike, 'event_date' | 'to_time' | 'from_time'>, now: Date): boolean {
  const end = endOf(session)
  return end !== null && end.getTime() <= now.getTime()
}

/**
 * THE COUNTS OF GET /lms/sessions/teaching ARE EXCLUSIVE BY STATUS: `registered` is the people whose registration is still plain "registered" (not yet marked),
 * `attended` and `no_show` are the people marked, and a cancelled seat counts nowhere. They do not include each other (app/Http/Controllers/Api/LmsSessionController.php,
 * teaching()). So the people still to mark are `registered` itself, and the seats held are the three added up.
 */
export function unmarkedCount(session: Pick<TeachingSessionLike, 'registered'> & Partial<Pick<TeachingSessionLike, 'attended' | 'no_show'>>): number {
  return Math.max(0, session.registered)
}

/** Seats held by people: registered, attended and no-show together. This is the figure that sits against the seat limit ("22 / 40") and answers "how many signed up". */
export function seatsHeld(session: Pick<TeachingSessionLike, 'registered' | 'attended' | 'no_show'>): number {
  return Math.max(0, session.registered) + Math.max(0, session.attended) + Math.max(0, session.no_show)
}

/** Today and what is coming (soonest first), then the last 30 days (latest first). */
export function splitTeaching<T extends TeachingSessionLike>(sessions: readonly T[], today: Date): { upcoming: T[]; past: T[] } {
  const key = (session: T) => `${session.event_date ?? ''} ${(session.from_time ?? '').slice(0, 5)}`

  const upcoming: T[] = []
  const past: T[] = []

  for (const session of sessions) {
    const day = parseDay(session.event_date)
    if (day && calendarDaysBetween(today, day) >= 0) upcoming.push(session)
    else past.push(session)
  }

  upcoming.sort((a, b) => key(a).localeCompare(key(b)))
  past.sort((a, b) => key(b).localeCompare(key(a)))

  return { upcoming, past }
}

/** "Today", "Tomorrow", or "Mon 14 Dec". */
export function sessionDayLabel(eventDate: string | null | undefined, today: Date): string {
  const day = parseDay(eventDate)
  if (!day) return '—'

  const offset = calendarDaysBetween(today, day)
  if (offset === 0) return 'Today'
  if (offset === 1) return 'Tomorrow'
  return format(day, day.getFullYear() === today.getFullYear() ? 'EEE d MMM' : 'EEE d MMM yyyy')
}

/* ─── The attendee list ────────────────────────────────────────────────────── */

export interface AttendeeLike {
  user_id: number
  status: string
}

export interface AttendanceCounts {
  /** Holding a seat: registered, attended or no-show. A cancelled registration holds none. */
  seated: number
  registered: number
  attended: number
  noShow: number
  cancelled: number
}

export function attendanceCounts(attendees: readonly AttendeeLike[]): AttendanceCounts {
  const counts: AttendanceCounts = { seated: 0, registered: 0, attended: 0, noShow: 0, cancelled: 0 }

  for (const attendee of attendees) {
    if (attendee.status === 'attended') counts.attended += 1
    else if (attendee.status === 'no-show') counts.noShow += 1
    else if (attendee.status === 'cancelled') counts.cancelled += 1
    else counts.registered += 1
  }

  counts.seated = counts.registered + counts.attended + counts.noShow
  return counts
}

/** Who "Mark all attended" touches: people still plain "registered". Someone already marked no-show stays a no-show, and a cancelled seat is not a person to mark. */
export function unmarkedAttendees<T extends AttendeeLike>(attendees: readonly T[]): T[] {
  return attendees.filter((attendee) => attendee.status !== 'attended' && attendee.status !== 'no-show' && attendee.status !== 'cancelled')
}

export type MarkStatus = 'attended' | 'no-show' | 'registered'

/** Pressing the button of the state a person is already in takes it back to "registered", so a mis-click is correctable. */
export function toggledStatus(current: string, pressed: 'attended' | 'no-show'): MarkStatus {
  return current === pressed ? 'registered' : pressed
}

/** The sentence of the "Mark all attended" confirmation. */
export function markAllSentence(count: number, noShowKept: number, courseTitle: string | null): string {
  const people = `${count} ${plural(count, 'person', 'people')}`
  const parts = [`This records ${people} as attended.`]

  if (courseTitle) parts.push(`Each one's attendance counts toward ${courseTitle}.`)
  if (noShowKept > 0) {
    parts.push(`${noShowKept} marked no-show ${plural(noShowKept, 'stays', 'stay')} as ${noShowKept === 1 ? 'it is' : 'they are'}.`)
  }

  return parts.join(' ')
}

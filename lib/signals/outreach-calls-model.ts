import type { BusinessHoursInput, EventInput } from '@fullcalendar/core'
import type { CallsData, CallsOffice, OutreachCall } from '@/services/signals/outreach-calls'

/**
 * The words and rules of the Calls view of the Outreach tab, with no React and no FullCalendar runtime in them: which days are on screen and which dates to ask the server for, how a
 * call becomes a calendar event, what the office hours mean for the grid, and the sentences of the details panel.
 *
 * ONE RULE RUNS THROUGH THIS FILE: every time is read in the ORGANISATION'S time zone, never the browser's. The office hours ("10:00 to 19:00") are the organisation's wall clock, and
 * so are the calls, so the grid is drawn in that wall clock: a call is handed to FullCalendar as a plain `2027-01-05T10:15:00` with no offset and the grid runs in `timeZone: 'UTC'`, which
 * makes FullCalendar show exactly those digits. A person looking from another country sees the same calendar the office sees, with the business hours under the right calls.
 * Days are `YYYY-MM-DD` strings and their arithmetic is done in UTC, so it never slips a day with the computer's own zone.
 */

export type CallsView = 'month' | 'week' | 'day'
export const CALLS_VIEWS = ['month', 'week', 'day'] as const
export const DEFAULT_CALLS_VIEW: CallsView = 'week'
export const CALLS_VIEW_LABEL: Readonly<Record<CallsView, string>> = { month: 'Month', week: 'Week', day: 'Day' }
/** The view asks the server again this often while it is open. */
export const CALLS_REFRESH_MS = 60_000
/** Where the office hours are set: the Shifts tab of Manage Employee Attendance. */
export const HR_OFFICE_HOURS_HREF = '/module/hrit-solutions/attendance-management/manage-employee-attendance?tab=shifts'

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const
const pad = (value: number, width = 2): string => String(value).padStart(width, '0')

// ── days: `YYYY-MM-DD`, arithmetic in UTC ─────────────────────────────────────

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/

/** A day as a Date at 00:00 UTC (Invalid Date for a string that is not `YYYY-MM-DD`). */
export function dayToDate(day: string): Date {
  const match = DAY.exec(day)
  if (!match) return new Date(Number.NaN)
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
}

export function dateToDay(date: Date): string {
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

export function addDays(day: string, count: number): string {
  const date = dayToDate(day)
  date.setUTCDate(date.getUTCDate() + count)
  return dateToDay(date)
}

/** `count` months on, keeping the day of the month where the month is long enough (31 January + 1 month = 28 February). */
export function addMonths(day: string, count: number): string {
  const date = dayToDate(day)
  const wanted = date.getUTCDate()
  date.setUTCDate(1)
  date.setUTCMonth(date.getUTCMonth() + count)
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
  date.setUTCDate(Math.min(wanted, last))
  return dateToDay(date)
}

/** The Monday on or before `day`. The weeks of this calendar start on Monday, like the Social and Task calendars. */
export function weekStart(day: string): string {
  return addDays(day, -((dayToDate(day).getUTCDay() + 6) % 7))
}

const weekdayOf = (day: string): string => WEEKDAYS[dayToDate(day).getUTCDay()] ?? ''
const monthOf = (day: string): string => MONTHS[dayToDate(day).getUTCMonth()] ?? ''
const dayOfMonth = (day: string): number => dayToDate(day).getUTCDate()

/** "Tuesday 5 January 2027" */
export function longDay(day: string): string {
  return `${weekdayOf(day)} ${dayOfMonth(day)} ${monthOf(day)} ${dayToDate(day).getUTCFullYear()}`
}

/** "Tuesday 5 January" (the year is left out: the screen already says which one) */
export function shortDay(day: string): string {
  return `${weekdayOf(day)} ${dayOfMonth(day)} ${monthOf(day)}`
}

// ── what is on screen ─────────────────────────────────────────────────────────

/**
 * The days on screen and so the dates to ask the server for (both inclusive). The month view always draws six weeks (FullCalendar's `fixedWeekCount`), from the Monday on or before the
 * 1st; the week view draws Monday to Sunday; the day view one day.
 */
export function visibleRange(view: CallsView, anchor: string): { from: string; to: string } {
  if (view === 'day') return { from: anchor, to: anchor }
  if (view === 'week') {
    const from = weekStart(anchor)
    return { from, to: addDays(from, 6) }
  }
  const first = `${anchor.slice(0, 7)}-01`
  const from = weekStart(first)
  return { from, to: addDays(from, 6 * 7 - 1) }
}

/** "January 2027" for a month, "4 - 10 Jan 2027" for a week, "Tuesday 5 January 2027" for a day (the Social calendar writes its weeks the same way). */
export function periodLabel(view: CallsView, anchor: string): string {
  if (view === 'day') return longDay(anchor)
  if (view === 'month') return `${monthOf(anchor)} ${dayToDate(anchor).getUTCFullYear()}`
  const from = weekStart(anchor)
  const last = addDays(from, 6)
  const a = dayToDate(from)
  const b = dayToDate(last)
  const short = (day: string) => monthOf(day).slice(0, 3)
  if (a.getUTCFullYear() === b.getUTCFullYear() && a.getUTCMonth() === b.getUTCMonth()) return `${a.getUTCDate()} - ${b.getUTCDate()} ${short(last)} ${b.getUTCFullYear()}`
  if (a.getUTCFullYear() === b.getUTCFullYear()) return `${a.getUTCDate()} ${short(from)} - ${b.getUTCDate()} ${short(last)} ${b.getUTCFullYear()}`
  return `${a.getUTCDate()} ${short(from)} ${a.getUTCFullYear()} - ${b.getUTCDate()} ${short(last)} ${b.getUTCFullYear()}`
}

/** One step back or forward by whatever the view shows. */
export function stepAnchor(view: CallsView, anchor: string, direction: -1 | 1): string {
  if (view === 'month') return addMonths(anchor, direction)
  return addDays(anchor, (view === 'week' ? 7 : 1) * direction)
}

/** The two weekday letters-and-number of a column head: ["Tue", 5]. */
export function columnHead(day: string): { weekday: string; date: number } {
  return { weekday: weekdayOf(day).slice(0, 3), date: dayOfMonth(day) }
}

// ── the organisation's time zone ──────────────────────────────────────────────

const formatters = new Map<string, Intl.DateTimeFormat | null>()

function wallFormatter(timezone: string): Intl.DateTimeFormat | null {
  if (formatters.has(timezone)) return formatters.get(timezone) ?? null
  let made: Intl.DateTimeFormat | null = null
  try {
    made = new Intl.DateTimeFormat('en-US', { timeZone: timezone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
  } catch {
    made = null
  }
  formatters.set(timezone, made)
  return made
}

/** True for a zone name this browser knows (`Asia/Kolkata`). */
export const isKnownZone = (timezone: string | null | undefined): timezone is string => Boolean(timezone) && wallFormatter(timezone as string) !== null

interface Wall { year: number; month: number; day: number; hour: number; minute: number; second: number }

/** The clock of `instant` in `timezone`; in the computer's own zone when the zone is not known. */
function wallOf(instant: Date, timezone: string | null | undefined): Wall {
  const formatter = isKnownZone(timezone) ? wallFormatter(timezone) : null
  if (!formatter) {
    return { year: instant.getFullYear(), month: instant.getMonth() + 1, day: instant.getDate(), hour: instant.getHours(), minute: instant.getMinutes(), second: instant.getSeconds() }
  }
  const parts = formatter.formatToParts(instant)
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((entry) => entry.type === type)?.value ?? 0)
  return { year: part('year'), month: part('month'), day: part('day'), hour: part('hour') % 24, minute: part('minute'), second: part('second') }
}

const wallString = (wall: Wall): string => `${pad(wall.year, 4)}-${pad(wall.month)}-${pad(wall.day)}T${pad(wall.hour)}:${pad(wall.minute)}:${pad(wall.second)}`

/** The instant as the organisation's clock reads it: `2027-01-05T10:15:00`. */
export function wallClock(instant: Date, timezone: string | null | undefined): string {
  return wallString(wallOf(instant, timezone))
}

/**
 * A time from the server (`2027-01-05T10:15:00+05:30`) as the organisation's clock reads it. With a known zone the instant is converted; without one the digits the server wrote are
 * kept (the server writes the organisation's own offset). Null for a value that is not a time.
 */
export function wallClockOf(iso: string | null | undefined, timezone: string | null | undefined): string | null {
  if (!iso) return null
  if (isKnownZone(timezone)) {
    const instant = new Date(iso)
    if (!Number.isNaN(instant.getTime())) return wallClock(instant, timezone)
  }
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(iso)
  return match ? `${match[1]}T${match[2]}:${match[3]}:${match[4] ?? '00'}` : null
}

/** Today's date in the organisation's zone. */
export function todayIn(now: Date, timezone: string | null | undefined): string {
  return wallClock(now, timezone).slice(0, 10)
}

/** The organisation's clock right now as a Date whose UTC fields are those digits: what FullCalendar's `now` wants when the grid runs in `timeZone: 'UTC'`. */
export function nowOnWall(now: Date, timezone: string | null | undefined): Date {
  return new Date(`${wallClock(now, timezone)}Z`)
}

const hhmm = (wall: string): string => wall.slice(11, 16)
const dayOf = (wall: string): string => wall.slice(0, 10)

function addMinutesToWall(wall: string, minutes: number): string {
  const date = new Date(`${wall}Z`)
  date.setUTCMinutes(date.getUTCMinutes() + minutes)
  return date.toISOString().slice(0, 19)
}

/** "India Standard Time (UTC+05:30)": the zone in words and as an offset, read at `instant`. */
export function zoneLabel(instant: Date, timezone: string | null | undefined): string {
  if (!isKnownZone(timezone)) return ''
  const wall = wallOf(instant, timezone)
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second)
  const offset = Math.round((asUtc - Math.floor(instant.getTime() / 1000) * 1000) / 60_000)
  const sign = offset < 0 ? '-' : '+'
  const abs = Math.abs(offset)
  const utc = offset === 0 ? 'UTC' : `UTC${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  let name = ''
  try {
    name = new Intl.DateTimeFormat('en-US', { timeZone: timezone, timeZoneName: 'long' }).formatToParts(instant).find((entry) => entry.type === 'timeZoneName')?.value ?? ''
  } catch {
    name = ''
  }
  return name && name !== utc ? `${name} (${utc})` : utc
}

// ── what the server answered ──────────────────────────────────────────────────

/** The answer made safe to read: a missing list is an empty one and missing office hours are "none set", so one odd answer never takes the screen down. */
export function normaliseCalls(data: Partial<CallsData> | null | undefined): CallsData {
  const office: Partial<CallsOffice> = data?.office ?? {}
  const calls = (Array.isArray(data?.calls) ? data.calls : [])
    .filter((call): call is OutreachCall => Boolean(call) && typeof call.id === 'number' && typeof call.starts_at === 'string')
    .map((call) => ({ ...call, contact: call.contact ?? { id: null, name: null, email: null, phone: null, company: null } }))
  return {
    calls,
    office: {
      summary: typeof office.summary === 'string' ? office.summary : '',
      source: office.source === 'hr' ? 'hr' : 'default',
      timezone: typeof office.timezone === 'string' ? office.timezone : '',
      business_hours: Array.isArray(office.business_hours) ? office.business_hours : [],
    },
    minutes: typeof data?.minutes === 'number' && data.minutes > 0 ? data.minutes : 15,
    earliest_date: typeof data?.earliest_date === 'string' ? data.earliest_date : '',
  }
}

// ── a call ────────────────────────────────────────────────────────────────────

/** The name to show for a call: the person's name, else their e-mail address. */
export function callerName(call: Pick<OutreachCall, 'contact'>): string {
  return (call.contact.name ?? '').trim() || (call.contact.email ?? '').trim() || 'Name not given'
}

export function callerCompany(call: Pick<OutreachCall, 'contact'>): string | null {
  return (call.contact.company ?? '').trim() || null
}

/** The call's start and end on the organisation's clock. A missing or unreadable end is the start plus the length of the call. */
export function callWindow(call: Pick<OutreachCall, 'starts_at' | 'ends_at' | 'minutes'>, timezone: string | null | undefined): { start: string; end: string } | null {
  const start = wallClockOf(call.starts_at, timezone)
  if (!start) return null
  const end = wallClockOf(call.ends_at, timezone) ?? addMinutesToWall(start, call.minutes > 0 ? call.minutes : 15)
  return { start, end }
}

/** What a chip says: the time, the name and the company. */
export function chipParts(call: OutreachCall, timezone: string | null | undefined): { time: string; name: string; company: string | null } | null {
  const window = callWindow(call, timezone)
  if (!window) return null
  return { time: hhmm(window.start), name: callerName(call), company: callerCompany(call) }
}

/** "Meera Shah, Tuesday 5 January, 10:15 to 10:30": what a screen reader says for the chip ("..., cancelled" for a call that was cancelled). */
export function chipAriaLabel(call: OutreachCall, timezone: string | null | undefined): string {
  const window = callWindow(call, timezone)
  if (!window) return callerName(call)
  const base = `${callerName(call)}, ${shortDay(dayOf(window.start))}, ${hhmm(window.start)} to ${hhmm(window.end)}`
  return call.status === 'cancelled' ? `${base}, cancelled` : base
}

/** The chip's tooltip: the same facts with the company, one per line. */
export function chipTooltip(call: OutreachCall, timezone: string | null | undefined): string {
  const window = callWindow(call, timezone)
  const company = callerCompany(call)
  const lines = [company ? `${callerName(call)}, ${company}` : callerName(call)]
  if (window) lines.push(`${shortDay(dayOf(window.start))}, ${hhmm(window.start)} to ${hhmm(window.end)}`)
  if (call.status === 'cancelled') lines.push('Cancelled')
  return lines.join('\n')
}

/** What a chip carries, read back by the chip and the click handler through `event.extendedProps`. */
export interface CallEventProps {
  callId: number
  status: OutreachCall['status']
  time: string
  name: string
  company: string | null
  tooltip: string
  ariaLabel: string
}

/** The calls that start on a day between `range.from` and `range.to` (both inclusive), on the organisation's clock. */
export function callsInRange(calls: readonly OutreachCall[], range: { from: string; to: string }, timezone: string | null | undefined): OutreachCall[] {
  return calls.filter((call) => {
    const start = wallClockOf(call.starts_at, timezone)
    if (!start) return false
    const day = dayOf(start)
    return day >= range.from && day <= range.to
  })
}

/** The calls the screen draws: every booked call, and the cancelled ones only when the person asked for them. */
export const shownCalls = (calls: readonly OutreachCall[], showCancelled: boolean): OutreachCall[] => calls.filter((call) => showCancelled || call.status !== 'cancelled')

export const bookedCount = (calls: readonly OutreachCall[]): number => calls.filter((call) => call.status !== 'cancelled').length

/** One call as a FullCalendar event on the organisation's clock. A call with an unreadable time is left off. Calls are never moved by hand: nothing here is editable. */
export function toCalendarEvent(call: OutreachCall, timezone: string | null | undefined): EventInput | null {
  const window = callWindow(call, timezone)
  const parts = chipParts(call, timezone)
  if (!window || !parts) return null
  const props: CallEventProps = {
    callId: call.id,
    status: call.status,
    time: parts.time,
    name: parts.name,
    company: parts.company,
    tooltip: chipTooltip(call, timezone),
    ariaLabel: chipAriaLabel(call, timezone),
  }
  return {
    id: String(call.id),
    title: parts.company ? `${parts.name}, ${parts.company}` : parts.name,
    start: window.start,
    end: window.end,
    allDay: false,
    display: 'block',
    editable: false,
    startEditable: false,
    durationEditable: false,
    classNames: ['g2g-call', `g2g-call--${call.status}`],
    extendedProps: props,
  }
}

export function toCalendarEvents(calls: readonly OutreachCall[], timezone: string | null | undefined, showCancelled: boolean): EventInput[] {
  return shownCalls(calls, showCancelled)
    .map((call) => toCalendarEvent(call, timezone))
    .filter((event): event is EventInput => event !== null)
}

// ── the details panel ─────────────────────────────────────────────────────────

/** "Tuesday 5 January 2027, 10:15 to 10:30, India Standard Time (UTC+05:30)" */
export function whenSentence(call: OutreachCall, timezone: string | null | undefined): string {
  const window = callWindow(call, timezone)
  if (!window) return 'The time is not known.'
  const zone = zoneLabel(new Date(call.starts_at), timezone)
  return `${longDay(dayOf(window.start))}, ${hhmm(window.start)} to ${hhmm(window.end)}${zone ? `, ${zone}` : ''}`
}

/** "2 January 2027, 16:00": when something happened, on the organisation's clock. Empty when there is no time. */
export function happenedAt(iso: string | null | undefined, timezone: string | null | undefined): string {
  const wall = wallClockOf(iso, timezone)
  if (!wall) return ''
  const day = dayOf(wall)
  return `${dayOfMonth(day)} ${monthOf(day)} ${dayToDate(day).getUTCFullYear()}, ${hhmm(wall)}`
}

/** What happened to the confirmation e-mail, in words. `sent` is the only word that means it went. */
export function confirmationWords(call: Pick<OutreachCall, 'confirmation' | 'confirmation_note'>): string {
  if (call.confirmation === 'sent') return 'Confirmation e-mail sent'
  const note = (call.confirmation_note ?? '').trim().replace(/\.+$/, '')
  return note ? `Not sent: ${note}` : 'Not sent'
}

/** Who cancelled, in words, or an empty string when the server did not say in a way that reads well. */
export function cancelledByWords(by: OutreachCall['cancelled_by']): string {
  if (typeof by !== 'string') return ''
  const text = by.trim()
  if (!text || /^\d+$/.test(text)) return ''
  const lower = text.toLowerCase()
  if (['staff', 'user', 'team', 'admin'].includes(lower)) return 'by your team'
  if (['contact', 'visitor', 'person', 'guest', 'customer'].includes(lower)) return 'by the person'
  return `by ${text}`
}

/** "Cancelled on 3 January 2027, 09:10, by your team." (whatever of it is known). */
export function cancelledWords(call: Pick<OutreachCall, 'cancelled_at' | 'cancelled_by'>, timezone: string | null | undefined): string {
  const when = happenedAt(call.cancelled_at, timezone)
  const by = cancelledByWords(call.cancelled_by)
  return `Cancelled${when ? ` on ${when}` : ''}${by ? `, ${by}` : ''}.`
}

/** Said beside the Cancel button, before it is pressed. */
export const CANCEL_TOLD = 'If you cancel this call, the person is told by e-mail and gets a new link to pick another time.'
/** Said once it is cancelled. */
export const CANCELLED_TOLD = 'The person is told by e-mail and gets a new link to pick another time.'

// ── the office hours ──────────────────────────────────────────────────────────

/** What shows above the calendar, from what the server said: the hours, "from tomorrow", the length of a call. */
export function officeSentence(data: { office: Pick<CallsOffice, 'summary' | 'source'>; minutes: number }): string {
  const hours = data.office.summary.trim()
  const minutes = data.minutes > 0 ? data.minutes : 15
  const when = hours ? `${hours}, from tomorrow` : 'from tomorrow'
  return `Calls can be booked ${when}, in ${minutes}-minute slots.${data.office.source === 'hr' ? ' These hours come from HR.' : ''}`
}

/** Said when HR holds no office hours and the server fell back to its own. */
export const DEFAULT_OFFICE_NOTE = 'No office hours are set in HR, so Monday to Friday, 09:00 to 18:00 is used.'

const toMinutes = (value: string | null | undefined): number | null => {
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec((value ?? '').trim())
  if (!match) return null
  const minutes = Number(match[1]) * 60 + Number(match[2])
  return minutes >= 0 && minutes <= 24 * 60 && Number(match[2]) < 60 ? minutes : null
}

const clock = (minutes: number): string => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}:00`

/**
 * The hours the week and day grids draw: the office hours rounded out to whole hours, and wider when a call in the list falls outside them (the hours were changed in HR after the
 * call was booked), so no call is ever hidden above or below the grid. Without usable office hours the grid is 09:00 to 18:00.
 */
export function slotRange(office: Pick<CallsOffice, 'business_hours'> | null | undefined, calls: readonly OutreachCall[], timezone: string | null | undefined): { min: string; max: string } {
  let start = Number.POSITIVE_INFINITY
  let end = Number.NEGATIVE_INFINITY
  for (const group of office?.business_hours ?? []) {
    const from = toMinutes(group.start_time)
    const to = toMinutes(group.end_time)
    if (from === null || to === null || to <= from) continue
    start = Math.min(start, from)
    end = Math.max(end, to)
  }
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    start = 9 * 60
    end = 18 * 60
  }
  for (const call of calls) {
    const window = callWindow(call, timezone)
    if (!window) continue
    const from = toMinutes(hhmm(window.start)) ?? start
    const to = dayOf(window.end) === dayOf(window.start) ? (toMinutes(hhmm(window.end)) ?? end) : 24 * 60
    start = Math.min(start, from)
    end = Math.max(end, to)
  }
  const min = Math.max(0, Math.floor(start / 60) * 60)
  const max = Math.min(24 * 60, Math.ceil(end / 60) * 60)
  return { min: clock(min), max: max <= min ? clock(Math.min(24 * 60, min + 60)) : clock(max) }
}

/** The office hours as FullCalendar's `businessHours` (what is outside them is shaded); `false` when the server sent none. */
export function businessHoursInput(office: Pick<CallsOffice, 'business_hours'> | null | undefined): BusinessHoursInput {
  const groups = (office?.business_hours ?? []).filter((group) => Array.isArray(group.days_of_week) && group.days_of_week.length > 0 && toMinutes(group.start_time) !== null && toMinutes(group.end_time) !== null)
  if (groups.length === 0) return false
  return groups.map((group) => ({ daysOfWeek: group.days_of_week, startTime: group.start_time, endTime: group.end_time }))
}

// ── what a screen reader is told ──────────────────────────────────────────────

/** "3 calls booked, 1 cancelled, in 4 - 10 Jan 2027." */
export function periodAnnouncement(label: string, calls: readonly OutreachCall[]): string {
  const booked = bookedCount(calls)
  const cancelled = calls.length - booked
  const bookedText = booked === 0 ? 'No calls booked' : `${booked} ${booked === 1 ? 'call' : 'calls'} booked`
  return `${bookedText}${cancelled > 0 ? `, ${cancelled} cancelled` : ''}, in ${label}.`
}

// ── the booking button in the send box ────────────────────────────────────────

/** The line a message holds to carry the button: the text, a bar, and the word the mailer replaces with each person's own link. */
export const BOOKING_LINE = 'Book a 15-minute call | {{booking_link}}'
export const BOOKING_HELP = 'Each person gets their own link to pick a time; the call goes on the Outreach calendar and they get a confirmation e-mail.'
export const BOOKING_ADDED = 'Booking button added on its own line at the end of the message.'
export const BOOKING_PRESENT = 'The booking button is already in this message.'

const BOOKING_TOKEN = /\{\{\s*booking_link\s*\}\}/i

/** True when a line of the message already carries the person's booking link. */
export const hasBookingButton = (text: string): boolean => BOOKING_TOKEN.test(text)

/**
 * The message with the booking button added on a line of its own, after the text and a blank line. Once only: a message that already has the link is returned as it is, with `added`
 * false so the screen can say so.
 */
export function withBookingButton(text: string): { text: string; added: boolean } {
  if (hasBookingButton(text)) return { text, added: false }
  const body = text.replace(/\s+$/, '')
  return { text: body === '' ? BOOKING_LINE : `${body}\n\n${BOOKING_LINE}`, added: true }
}

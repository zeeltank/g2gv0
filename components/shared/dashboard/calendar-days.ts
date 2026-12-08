/**
 * The date rules behind the dashboard calendar, with no screen in the way so they can be tested on their own.
 *
 * Dates travel as 'YYYY-MM-DD' strings and are turned into LOCAL dates by hand. `new Date('2026-12-09')` means midnight in UTC, which is the evening of 8 December in some
 * time zones and would put an event on the wrong day; building the date from its parts never does.
 */

export interface CalendarEvent {
  /** 'YYYY-MM-DD'. */
  date: string
  /** What kind of thing it is; the screen decides the icon and the screen it opens. */
  kind: string
  count: number
  /** Already worded by the server ("3 assessments due"). Never a person's name. */
  label: string
  /** Still open although its date has passed. */
  overdue: boolean
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** 'YYYY-MM-DD' to a local date at midnight, or null when it is not a real date (including '0000-00-00'). */
export function parseDay(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  if (year < 1000 || month < 1 || month > 12 || day < 1 || day > 31) return null
  const date = new Date(year, month - 1, day)
  // new Date(2026, 1, 31) rolls over to March: reject anything that did not land where it was asked.
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null
}

export function toIsoDay(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, '0')
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

export function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

export function sameMonth(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()
}

/** "Wed 9 Dec". */
export function formatDay(date: Date): string {
  return `${WEEKDAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}`
}

/** "Wednesday 9 December 2026": what a screen reader says for a day button. */
export function formatDayLong(date: Date): string {
  return `${WEEKDAYS_LONG[date.getDay()]} ${date.getDate()} ${MONTHS_LONG[date.getMonth()]} ${date.getFullYear()}`
}

/** "December 2026". */
export function formatMonth(date: Date): string {
  return `${MONTHS_LONG[date.getMonth()]} ${date.getFullYear()}`
}

/** Monday of the week that holds `date` (the calendar grid starts on Monday). */
export function startOfWeekMonday(date: Date): Date {
  const back = (date.getDay() + 6) % 7
  return addDays(startOfDay(date), -back)
}

/** Events keyed by their day. A row with a date that is not a real date is dropped, never guessed at. */
export function eventsByDay(events: CalendarEvent[]): Map<string, CalendarEvent[]> {
  const map = new Map<string, CalendarEvent[]>()
  for (const event of events) {
    if (!parseDay(event.date)) continue
    const list = map.get(event.date)
    if (list) list.push(event)
    else map.set(event.date, [event])
  }
  return map
}

export interface Agenda {
  heading: string
  entries: CalendarEvent[]
  /** True when the entries span several days, so each row names its own day. */
  showDate: boolean
}

const byDateThenLabel = (a: CalendarEvent, b: CalendarEvent) => (a.date === b.date ? a.label.localeCompare(b.label) : a.date < b.date ? -1 : 1)

/**
 * What the list under the calendar shows:
 *   a day is chosen              that day's events
 *   no day, the shown month is   anything overdue, then the next `days` days
 *     the current one
 *   no day, another month        everything in the shown month
 */
export function agendaFor(input: { events: CalendarEvent[]; selected: Date | undefined; month: Date; today: Date; days?: number }): Agenda {
  const days = input.days ?? 14
  const today = startOfDay(input.today)
  const valid = input.events.filter((e) => parseDay(e.date) !== null)

  if (input.selected) {
    const iso = toIsoDay(input.selected)
    return { heading: formatDay(input.selected), entries: valid.filter((e) => e.date === iso).sort(byDateThenLabel), showDate: false }
  }

  if (sameMonth(input.month, today)) {
    const todayIso = toIsoDay(today)
    const endIso = toIsoDay(addDays(today, days))
    const overdue = valid.filter((e) => e.date < todayIso && e.overdue)
    const coming = valid.filter((e) => e.date >= todayIso && e.date <= endIso)
    return {
      heading: overdue.length > 0 ? `Overdue and the next ${days} days` : `The next ${days} days`,
      entries: [...overdue.sort(byDateThenLabel), ...coming.sort(byDateThenLabel)],
      showDate: true,
    }
  }

  const inMonth = valid.filter((e) => {
    const d = parseDay(e.date)
    return d !== null && sameMonth(d, input.month)
  })
  return { heading: formatMonth(input.month), entries: inMonth.sort(byDateThenLabel), showDate: true }
}

/**
 * The range to ask the server for while `month` is on screen: the six-week grid, and, for the current month, a window that also reaches 60 days back (so overdue things still show)
 * and 14 days ahead (so "the next 14 days" is never cut short at the end of the month). Never longer than the server accepts (120 days).
 */
export function rangeFor(month: Date, today: Date): { from: string; to: string } {
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  const gridStart = startOfWeekMonday(first)
  const gridEnd = addDays(gridStart, 41)
  const t = startOfDay(today)

  if (!sameMonth(month, t)) return { from: toIsoDay(gridStart), to: toIsoDay(gridEnd) }

  const back = addDays(t, -60)
  const ahead = addDays(t, 14)
  const from = back < gridStart ? back : gridStart
  const to = ahead > gridEnd ? ahead : gridEnd
  return { from: toIsoDay(from), to: toIsoDay(to) }
}

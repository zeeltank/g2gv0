/**
 * The week model behind the Shifts and Schedules screens.
 *
 * Pure and dependency-free (type-only imports) so every rule can be tested without a browser. The
 * screens only draw what these functions work out.
 *
 * THE RULES THIS FILE HOLDS (Docs/platform-services/shift-schedule/01-CONTRACT.md):
 *   - A shift is a weekly pattern: per weekday a working flag, a start and an end. Saturday 09:00-14:00
 *     next to Monday 09:00-18:00 is the normal case, so hours are per day, never one pair for the week (D4).
 *   - "No time" is stored two ways, NULL and 00:00:00. A day that is not worked carries no times at all.
 *   - An end that is not after the start runs into the next day (overnight). Start == end is refused
 *     here: it would be read as a 24 hour day, and nobody means that.
 *   - Nothing here invents hours for a person. Hours that were never set stay unset.
 */

import type { ShiftCategory, ShiftDay, ShiftInput, Weekday } from '@/services/organization/shifts'

export const WEEKDAYS: readonly Weekday[] = [
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
]

export const WEEKDAY_LABEL: Record<Weekday, string> = {
  monday: 'Monday', tuesday: 'Tuesday', wednesday: 'Wednesday', thursday: 'Thursday',
  friday: 'Friday', saturday: 'Saturday', sunday: 'Sunday',
}

export const WEEKDAY_SHORT: Record<Weekday, string> = {
  monday: 'Mon', tuesday: 'Tue', wednesday: 'Wed', thursday: 'Thu',
  friday: 'Fri', saturday: 'Sat', sunday: 'Sun',
}

export const WEEKDAY_LETTER: Record<Weekday, string> = {
  monday: 'M', tuesday: 'T', wednesday: 'W', thursday: 'T', friday: 'F', saturday: 'S', sunday: 'S',
}

export const CATEGORIES: ReadonlyArray<{ id: ShiftCategory; label: string }> = [
  { id: 'general', label: 'General' },
  { id: 'morning', label: 'Morning' },
  { id: 'evening', label: 'Evening' },
  { id: 'night', label: 'Night' },
  { id: 'flexible', label: 'Flexible' },
  { id: 'custom', label: 'Custom' },
]

export function categoryLabel(category: string | null | undefined): string {
  return CATEGORIES.find((entry) => entry.id === category)?.label ?? 'Custom'
}

/**
 * The colours a shift can take, as the design tokens that exist. A shift's colour is data (it is stored
 * and read back by every screen), so the stored value is the CSS variable and any screen can paint it with
 * an inline style. A colour stored earlier as a hex value still paints, it just is not in this list.
 */
export const SHIFT_COLOR_TOKENS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'var(--chart-blue)', label: 'Blue' },
  { value: 'var(--chart-teal)', label: 'Teal' },
  { value: 'var(--chart-green)', label: 'Green' },
  { value: 'var(--chart-yellow)', label: 'Yellow' },
  { value: 'var(--chart-orange)', label: 'Orange' },
  { value: 'var(--chart-red)', label: 'Red' },
  { value: 'var(--chart-indigo)', label: 'Indigo' },
  { value: 'var(--muted-foreground)', label: 'Grey' },
]

/** What paints a shift: its own colour, else a neutral that is always there. */
export function shiftPaint(color: string | null | undefined): string {
  const value = (color ?? '').trim()
  return value ? value : 'var(--muted-foreground)'
}

/* ========================================================================== */
/* Times                                                                      */
/* ========================================================================== */

/** "HH:mm" from "HH:mm", "HH:mm:ss" or a datetime. Empty and unparseable become null. */
export function normaliseTime(value: unknown): string | null {
  const text = String(value ?? '').trim()
  if (!text) return null
  const match = text.match(/(\d{1,2}):(\d{2})/)
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return null
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

export function toMinutes(time: string | null | undefined): number | null {
  const clean = normaliseTime(time)
  if (!clean) return null
  const [hours, minutes] = clean.split(':').map(Number)
  return hours * 60 + minutes
}

export function fromMinutes(total: number): string {
  const wrapped = ((Math.round(total) % 1440) + 1440) % 1440
  return `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`
}

/** An end that is not after the start runs into the next day. Both have to be set. */
export function isOvernight(inTime: string | null | undefined, outTime: string | null | undefined): boolean {
  const start = toMinutes(inTime)
  const end = toMinutes(outTime)
  return start !== null && end !== null && end <= start
}

/** From start to end, over midnight when it has to be. 0 when either is missing. */
export function spanMinutes(inTime: string | null | undefined, outTime: string | null | undefined): number {
  const start = toMinutes(inTime)
  const end = toMinutes(outTime)
  if (start === null || end === null) return 0
  return end > start ? end - start : end + 1440 - start
}

/** "9h", "8h 30m". Zero reads "0h". */
export function formatDuration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes))
  const hours = Math.floor(total / 60)
  const rest = total % 60
  return rest ? `${hours}h ${rest}m` : `${hours}h`
}

/* ========================================================================== */
/* The week                                                                   */
/* ========================================================================== */

export function emptyWeek(): ShiftDay[] {
  return WEEKDAYS.map((weekday) => ({ weekday, is_working: false, in_time: null, out_time: null }))
}

/**
 * A week in the order Monday..Sunday, with a missing day filled as off, times cut to "HH:mm" and the
 * times of an off day dropped. Anything that is not an array is an empty week.
 */
/** A day as a server or a form may hand it over: the flag may be a number or a string, or null when never set. */
export type LooseDay = {
  weekday?: string
  is_working?: boolean | number | string | null
  in_time?: string | null
  out_time?: string | null
}

export function normaliseWeek(days: ReadonlyArray<LooseDay> | null | undefined): ShiftDay[] {
  const byDay = new Map<string, LooseDay>()
  for (const day of Array.isArray(days) ? days : []) {
    if (day && typeof day.weekday === 'string') byDay.set(day.weekday.toLowerCase(), day)
  }

  return WEEKDAYS.map((weekday) => {
    const source = byDay.get(weekday)
    const working = source?.is_working === true || source?.is_working === 1 || source?.is_working === '1'
    return {
      weekday,
      is_working: working,
      in_time: working ? normaliseTime(source?.in_time) : null,
      out_time: working ? normaliseTime(source?.out_time) : null,
    }
  })
}

/** Does this week have at least one working day. */
export function hasWorkingDay(week: ReadonlyArray<ShiftDay>): boolean {
  return week.some((day) => day.is_working)
}

export function workingDays(week: ReadonlyArray<ShiftDay>): ShiftDay[] {
  return week.filter((day) => day.is_working)
}

export function sameWeek(a: ReadonlyArray<LooseDay> | null | undefined, b: ReadonlyArray<LooseDay> | null | undefined): boolean {
  const left = normaliseWeek(a)
  const right = normaliseWeek(b)
  return left.every((day, index) => {
    const other = right[index]
    return day.is_working === other.is_working && day.in_time === other.in_time && day.out_time === other.out_time
  })
}

/** Paid minutes of one day: the span minus the break, never below zero. Off days are 0. */
export function dayMinutes(day: ShiftDay, breakMinutes = 0): number {
  if (!day.is_working) return 0
  return Math.max(0, spanMinutes(day.in_time, day.out_time) - Math.max(0, breakMinutes))
}

export function weeklyMinutes(week: ReadonlyArray<ShiftDay>, breakMinutes = 0): number {
  return week.reduce((sum, day) => sum + dayMinutes(day, breakMinutes), 0)
}

/** The first working day's hours: the shift's headline (contract D4). Null when nothing is worked. */
export function headline(week: ReadonlyArray<ShiftDay>): { start_time: string; end_time: string } | null {
  const first = week.find((day) => day.is_working && day.in_time && day.out_time)
  return first ? { start_time: first.in_time as string, end_time: first.out_time as string } : null
}

/**
 * "Mon–Fri 09:00–18:00 · Sat 09:00–14:00". Neighbouring days with the same hours share one clause,
 * the same hours on days that are not neighbours are listed ("Mon, Wed").
 */
export function summariseWeek(week: ReadonlyArray<ShiftDay>): string {
  const days = normaliseWeek(week)
  const clauses: string[] = []
  let index = 0

  while (index < days.length) {
    const day = days[index]
    if (!day.is_working) {
      index += 1
      continue
    }
    const hours = hoursText(day)
    let end = index
    while (end + 1 < days.length && days[end + 1].is_working && hoursText(days[end + 1]) === hours) end += 1
    const first = WEEKDAY_SHORT[days[index].weekday]
    const last = WEEKDAY_SHORT[days[end].weekday]
    const run = end - index
    const range = run === 0 ? first : run === 1 ? `${first}, ${last}` : `${first}–${last}`
    clauses.push(`${range} ${hours}`.trim())
    index = end + 1
  }

  return clauses.length > 0 ? clauses.join(' · ') : 'No working days'
}

function hoursText(day: ShiftDay): string {
  if (day.in_time && day.out_time) return `${day.in_time}–${day.out_time}`
  return 'hours not set'
}

/** One line of a week's hours for a table cell: "Mon–Fri 09:00–18:00". Merges clauses past the second. */
export function briefWeek(week: ReadonlyArray<ShiftDay>): string {
  const text = summariseWeek(week)
  const parts = text.split(' · ')
  return parts.length > 2 ? `${parts.slice(0, 2).join(' · ')} +${parts.length - 2}` : text
}

/* ========================================================================== */
/* The strip                                                                  */
/* ========================================================================== */

export type StripCell = {
  weekday: Weekday
  letter: string
  short: string
  working: boolean
  in_time: string | null
  out_time: string | null
  overnight: boolean
  /** 0..1, how tall this day's bar is: its span against the longest day of the week. */
  ratio: number
  /** What a tooltip or a screen reader says: "Sat 09:00–14:00" or "Sun off". */
  label: string
}

/**
 * Seven cells for the week strip. The bar's height is the day's length against the longest day, so
 * a half-day Saturday is visibly shorter than Monday without anyone reading a time. A day that is worked
 * never draws below a third of the height, or a short day would look like an off day.
 */
export function stripCells(week: ReadonlyArray<ShiftDay>): StripCell[] {
  const days = normaliseWeek(week)
  const spans = days.map((day) => (day.is_working ? spanMinutes(day.in_time, day.out_time) : 0))
  const longest = Math.max(0, ...spans)

  return days.map((day, index) => {
    const span = spans[index]
    const ratio = !day.is_working ? 0 : longest === 0 || span === 0 ? 0.6 : Math.max(1 / 3, span / longest)
    const hours = day.in_time && day.out_time ? `${day.in_time}–${day.out_time}` : 'hours not set'
    return {
      weekday: day.weekday,
      letter: WEEKDAY_LETTER[day.weekday],
      short: WEEKDAY_SHORT[day.weekday],
      working: day.is_working,
      in_time: day.in_time,
      out_time: day.out_time,
      overnight: day.is_working && isOvernight(day.in_time, day.out_time),
      ratio,
      label: day.is_working ? `${WEEKDAY_SHORT[day.weekday]} ${hours}${isOvernight(day.in_time, day.out_time) ? ' (ends next day)' : ''}` : `${WEEKDAY_SHORT[day.weekday]} off`,
    }
  })
}

/* ========================================================================== */
/* Editing a week                                                             */
/* ========================================================================== */

const FALLBACK_IN = '09:00'
const FALLBACK_OUT = '18:00'

/** Mon-Fri with one pair of hours: the starting point of a new shift. */
export function weekOf(
  workdays: ReadonlyArray<Weekday>,
  inTime: string = FALLBACK_IN,
  outTime: string = FALLBACK_OUT,
): ShiftDay[] {
  return WEEKDAYS.map((weekday) =>
    workdays.includes(weekday)
      ? { weekday, is_working: true, in_time: inTime, out_time: outTime }
      : { weekday, is_working: false, in_time: null, out_time: null },
  )
}

export const MON_TO_FRI: readonly Weekday[] = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']
export const MON_TO_SAT: readonly Weekday[] = [...MON_TO_FRI, 'saturday']

/** The hours new working days start from: the first working day's, else the usual office day. */
function seedHours(week: ReadonlyArray<ShiftDay>): { in_time: string; out_time: string } {
  const first = week.find((day) => day.is_working && day.in_time && day.out_time)
  return { in_time: first?.in_time ?? FALLBACK_IN, out_time: first?.out_time ?? FALLBACK_OUT }
}

/** Change one day. Turning a day on gives it the week's usual hours; turning it off clears its times. */
export function setDay(week: ReadonlyArray<ShiftDay>, weekday: Weekday, patch: Partial<Omit<ShiftDay, 'weekday'>>): ShiftDay[] {
  const days = normaliseWeek(week)
  return days.map((day) => {
    if (day.weekday !== weekday) return day
    const working = patch.is_working ?? day.is_working
    if (!working) return { weekday, is_working: false, in_time: null, out_time: null }
    const seed = seedHours(days)
    return {
      weekday,
      is_working: true,
      in_time: patch.in_time !== undefined ? patch.in_time : day.in_time ?? seed.in_time,
      out_time: patch.out_time !== undefined ? patch.out_time : day.out_time ?? seed.out_time,
    }
  })
}

export type QuickPattern = 'mon-fri' | 'mon-sat' | 'copy-first' | 'half-saturday'

/**
 * One-click week shapes. None of them guesses hours: they reuse the first working day's hours, and
 * "half Saturday" is half of that day's span rounded to the half hour.
 */
export function applyPattern(week: ReadonlyArray<ShiftDay>, pattern: QuickPattern): ShiftDay[] {
  const days = normaliseWeek(week)
  const seed = seedHours(days)

  if (pattern === 'mon-fri') return weekOf(MON_TO_FRI, seed.in_time, seed.out_time)

  if (pattern === 'mon-sat') {
    return days.map((day) => {
      if (day.weekday === 'saturday') return { weekday: day.weekday, is_working: true, in_time: day.in_time ?? seed.in_time, out_time: day.out_time ?? seed.out_time }
      if (day.weekday === 'sunday') return day
      return day.is_working ? day : { weekday: day.weekday, is_working: true, in_time: seed.in_time, out_time: seed.out_time }
    })
  }

  if (pattern === 'copy-first') {
    return days.map((day) => (day.is_working ? { ...day, in_time: seed.in_time, out_time: seed.out_time } : day))
  }

  // half-saturday
  const span = spanMinutes(seed.in_time, seed.out_time)
  const half = Math.max(30, Math.round(span / 2 / 30) * 30)
  const startMinutes = toMinutes(seed.in_time) ?? 0
  return days.map((day) =>
    day.weekday === 'saturday'
      ? { weekday: day.weekday, is_working: true, in_time: seed.in_time, out_time: fromMinutes(startMinutes + half) }
      : day,
  )
}

/** The pattern the week already is, so the quick buttons can show which one is on. */
export function currentPattern(week: ReadonlyArray<ShiftDay>): 'mon-fri' | 'mon-sat' | null {
  const working = normaliseWeek(week).filter((day) => day.is_working).map((day) => day.weekday)
  if (working.length === 5 && MON_TO_FRI.every((day) => working.includes(day))) return 'mon-fri'
  if (working.length === 6 && MON_TO_SAT.every((day) => working.includes(day))) return 'mon-sat'
  return null
}

/* ========================================================================== */
/* Checking a week before it is saved                                         */
/* ========================================================================== */

export type WeekProblems = {
  /** Things that stop the save, said once each. */
  errors: string[]
  /** The same problems, by day, so the row can say which. */
  byDay: Partial<Record<Weekday, string>>
}

/**
 * What stops a save: no working day, a worked day without both times, start == end, a break as long as the
 * shortest day. Compliance (daily hours, weekly hours, rest) is NOT here: that is the server's
 * `POST /shifts/check`, it warns and never blocks.
 */
export function weekProblems(week: ReadonlyArray<ShiftDay>, breakMinutes = 0): WeekProblems {
  const days = normaliseWeek(week)
  const errors: string[] = []
  const byDay: Partial<Record<Weekday, string>> = {}

  if (!hasWorkingDay(days)) errors.push('Pick at least one working day.')

  let shortest = Infinity
  for (const day of days) {
    if (!day.is_working) continue
    if (!day.in_time || !day.out_time) {
      byDay[day.weekday] = 'Set a start and an end.'
      continue
    }
    if (day.in_time === day.out_time) {
      byDay[day.weekday] = 'Start and end are the same.'
      continue
    }
    shortest = Math.min(shortest, spanMinutes(day.in_time, day.out_time))
  }

  for (const [weekday, message] of Object.entries(byDay)) errors.push(`${WEEKDAY_LABEL[weekday as Weekday]}: ${message}`)

  if (Number.isFinite(shortest) && breakMinutes >= shortest) {
    errors.push('The break has to be shorter than the shortest working day.')
  }

  return { errors, byDay }
}

/* ========================================================================== */
/* Payloads                                                                   */
/* ========================================================================== */

export type ShiftFormValues = {
  name: string
  code: string
  category: ShiftCategory
  color: string
  breakMinutes: number
  graceMinutes: number
  description: string
  active: boolean
  week: ShiftDay[]
}

/**
 * The body of POST/PUT /shifts. `days` are the truth and the headline start/end are derived from them, so
 * the two can never disagree. A week with no working day has no headline and the caller must not send it
 * (weekProblems refuses it first).
 */
export function buildShiftInput(form: ShiftFormValues, customFields?: ShiftInput['custom_fields']): ShiftInput {
  const week = normaliseWeek(form.week)
  const head = headline(week)
  const hasCustom = customFields && Object.keys(customFields).length > 0

  return {
    name: form.name.trim(),
    ...(form.code.trim() ? { code: form.code.trim() } : {}),
    start_time: head?.start_time ?? FALLBACK_IN,
    end_time: head?.end_time ?? FALLBACK_OUT,
    break_minutes: Math.max(0, Math.round(form.breakMinutes) || 0),
    grace_minutes: Math.max(0, Math.round(form.graceMinutes) || 0),
    color: form.color,
    ...(form.description.trim() ? { description: form.description.trim() } : {}),
    status: form.active ? 1 : 0,
    category: form.category,
    days: week,
    ...(hasCustom ? { custom_fields: customFields } : {}),
  }
}

/** A shift row (or none) back into the editor's values. A server without `days` gets its week from the headline. */
export function shiftToForm(shift: {
  name: string
  code: string | null
  category?: ShiftCategory | null
  color: string | null
  break_minutes: number
  grace_minutes: number
  description: string | null
  status: number
  start_time: string
  end_time: string
  days?: ShiftDay[]
} | null): ShiftFormValues {
  if (!shift) {
    return {
      name: '', code: '', category: 'general', color: SHIFT_COLOR_TOKENS[0].value,
      breakMinutes: 60, graceMinutes: 0, description: '', active: true, week: weekOf(MON_TO_FRI),
    }
  }

  const days = Array.isArray(shift.days) && shift.days.length > 0 ? normaliseWeek(shift.days) : weekOf(MON_TO_FRI, normaliseTime(shift.start_time) ?? FALLBACK_IN, normaliseTime(shift.end_time) ?? FALLBACK_OUT)

  return {
    name: shift.name,
    code: shift.code ?? '',
    category: shift.category ?? 'custom',
    color: shift.color || SHIFT_COLOR_TOKENS[0].value,
    breakMinutes: Number(shift.break_minutes ?? 0),
    graceMinutes: Number(shift.grace_minutes ?? 0),
    description: shift.description ?? '',
    active: Number(shift.status) === 1,
    week: days,
  }
}

/** The shapes the Directory sends as a person's own hours (`ScheduleEntry`). */
export type ScheduleEntryLike = { day: Weekday; working: boolean; in_time: string | null; out_time: string | null }

export function weekToEntries(week: ReadonlyArray<ShiftDay>): ScheduleEntryLike[] {
  return normaliseWeek(week).map((day) => ({ day: day.weekday, working: day.is_working, in_time: day.in_time, out_time: day.out_time }))
}

export function entriesToWeek(entries: ReadonlyArray<Partial<ScheduleEntryLike>> | null | undefined): ShiftDay[] {
  return normaliseWeek(
    (entries ?? []).map((entry) => ({
      weekday: entry.day as Weekday,
      is_working: entry.working === true,
      in_time: entry.in_time ?? null,
      out_time: entry.out_time ?? null,
    })),
  )
}

/**
 * What a person's Employee save may carry about their roster.
 *
 * NOTHING unless the person actually changed it. The Edit form used to post `schedule` on every save,
 * which rewrote the roster from a possibly stale copy and, when the profile call had failed, wrote seven
 * off days (finding iv). `shift_id` is the same: a form that carries the whole record must not re-send it.
 *
 * `schedule` goes only when the week differs from the one the person was opened with; `shift_id` only
 * when the chosen shift differs from the one they were on.
 */
export function rosterFieldsForSave(
  before: { week?: ReadonlyArray<ShiftDay> | null; shiftId?: number | string | null },
  after: { week?: ReadonlyArray<ShiftDay> | null; shiftId?: number | string | null },
): { schedule?: ScheduleEntryLike[]; shift_id?: string | number | null } {
  const out: { schedule?: ScheduleEntryLike[]; shift_id?: string | number | null } = {}

  if (after.week && !sameWeek(before.week, after.week)) out.schedule = weekToEntries(after.week)

  const was = String(before.shiftId ?? '')
  const now = String(after.shiftId ?? '')
  if (after.shiftId !== undefined && was !== now) out.shift_id = now === '' ? null : after.shiftId

  return out
}

/* ========================================================================== */
/* Assigning people                                                           */
/* ========================================================================== */

export type LeftAlone = { user_id: number; weekdays: string[]; name?: string }

/** The people an assign will leave alone, from either shape the server may answer. */
export function leftAloneList(raw: unknown): LeftAlone[] {
  if (Array.isArray(raw)) {
    return raw
      .map((entry) => ({
        user_id: Number((entry as { user_id?: unknown })?.user_id),
        weekdays: Array.isArray((entry as { weekdays?: unknown })?.weekdays) ? ((entry as { weekdays: string[] }).weekdays) : [],
        ...(typeof (entry as { name?: unknown })?.name === 'string' ? { name: (entry as { name: string }).name } : {}),
      }))
      .filter((entry) => Number.isFinite(entry.user_id) && entry.user_id > 0)
  }
  if (raw && typeof raw === 'object') {
    return Object.entries(raw as Record<string, unknown>)
      .map(([id, name]) => ({ user_id: Number(id), weekdays: [], ...(typeof name === 'string' ? { name } : {}) }))
      .filter((entry) => Number.isFinite(entry.user_id) && entry.user_id > 0)
  }
  return []
}

export type PreviewFigures = {
  people: number
  willChange: number
  alreadyMatch: number
  keepOwn: number
  /** Existing hours this would overwrite, in days. 0 means every change fills a gap. */
  overwrites: number
}

/**
 * The four numbers an assign preview is read by: how many people, how many change, how many already
 * match and how many keep days they chose for themselves.
 */
export function previewFigures(preview: {
  employees?: number
  employees_touched?: number
  employees_left_alone?: number
  total_would_change?: number
} | null | undefined): PreviewFigures {
  const people = Math.max(0, Number(preview?.employees ?? 0))
  const willChange = Math.max(0, Number(preview?.employees_touched ?? 0))
  const keepOwn = Math.max(0, Number(preview?.employees_left_alone ?? 0))
  return {
    people,
    willChange,
    keepOwn,
    alreadyMatch: Math.max(0, people - willChange - keepOwn),
    overwrites: Math.max(0, Number(preview?.total_would_change ?? 0)),
  }
}

/** The days one preview row would write, for a plain sentence under the numbers. */
export function weekdaysText(weekdays: ReadonlyArray<string>): string {
  const known = WEEKDAYS.filter((day) => weekdays.includes(day))
  if (known.length === 0 || known.length === 7) return 'every day'
  return known.map((day) => WEEKDAY_SHORT[day]).join(', ')
}

/* ========================================================================== */
/* Tabs                                                                       */
/* ========================================================================== */

export type AttendanceDeskTab = 'attendance' | 'shifts' | 'schedules' | 'history'

/** The tabs of the HR attendance desk, in the order they are drawn. The first is what a plain address opens. */
export const ATTENDANCE_DESK_TAB_IDS: readonly AttendanceDeskTab[] = ['attendance', 'shifts', 'schedules', 'history']

export const ATTENDANCE_DESK_PATH = '/module/hrit-solutions/attendance-management/manage-employee-attendance'

/** An address of the desk: the tab as `?tab=` (a plain address opens the Attendance tab), plus any other parameters. */
export function deskHref(tab?: AttendanceDeskTab | null, extra: Record<string, string | null | undefined> = {}): string {
  const params = new URLSearchParams()
  if (tab) params.set('tab', tab)
  for (const [key, value] of Object.entries(extra)) if (value) params.set(key, value)
  const query = params.toString()
  return query ? `${ATTENDANCE_DESK_PATH}?${query}` : ATTENDANCE_DESK_PATH
}

/** Where Organisation > Shift Master now leads. */
export const SHIFTS_TAB_HREF = deskHref('shifts')

/** `?tab=` from an old link: unknown values and the retired "hours" tab open the desk's own first tab or the closest new one. */
export function parseDeskTab(raw: string | string[] | null | undefined): AttendanceDeskTab {
  const value = (Array.isArray(raw) ? raw[0] : raw) ?? ''
  if (value === 'hours') return 'schedules'
  if (value === 'grid') return 'attendance'
  return (ATTENDANCE_DESK_TAB_IDS as readonly string[]).includes(value) ? (value as AttendanceDeskTab) : 'attendance'
}

/* ========================================================================== */
/* Category starting points                                                   */
/* ========================================================================== */

/**
 * The hours a category usually means, offered as a starting point when somebody picks it on a shift they
 * have not touched yet. A suggestion, never a rule: every time stays editable, and "Custom" suggests
 * nothing. They match the organisation catalogue the product shipped with (Morning 06-14, Afternoon 14-22,
 * Night 22-06, Flexible 10-19).
 */
export const CATEGORY_HOURS: Partial<Record<ShiftCategory, readonly [string, string]>> = {
  general: ['09:00', '18:00'],
  morning: ['06:00', '14:00'],
  evening: ['14:00', '22:00'],
  night: ['22:00', '06:00'],
  flexible: ['10:00', '19:00'],
}

/** The category's usual hours on the days that are already worked; the working days themselves are left alone. */
export function applyCategoryHours(week: ReadonlyArray<ShiftDay>, category: ShiftCategory): ShiftDay[] {
  const hours = CATEGORY_HOURS[category]
  const days = normaliseWeek(week)
  if (!hours) return days
  return days.map((day) => (day.is_working ? { ...day, in_time: hours[0], out_time: hours[1] } : day))
}

/* ========================================================================== */
/* Reading a person                                                           */
/* ========================================================================== */

/**
 * A week from the twenty-one roster columns of a person's row (`monday`..`sunday`, `<day>_in_date`,
 * `<day>_out_date`). A flag that is not 1 is an off day; `00:00:00` on a worked day reads as no time,
 * the same way the server treats it. A row that carries none of the columns is an empty week.
 */
export function weekFromColumns(row: Record<string, unknown> | null | undefined): ShiftDay[] {
  if (!row) return emptyWeek()
  return WEEKDAYS.map((weekday) => {
    const working = Number(row[weekday]) === 1
    const clean = (value: unknown) => {
      const time = normaliseTime(value)
      return time === '00:00' && String(value ?? '').startsWith('00:00:00') ? null : time
    }
    return {
      weekday,
      is_working: working,
      in_time: working ? clean(row[`${weekday}_in_date`]) : null,
      out_time: working ? clean(row[`${weekday}_out_date`]) : null,
    }
  })
}

export type PersonSchedule = {
  kind: 'shift' | 'custom' | 'unset'
  shiftId: number | null
  shiftName: string | null
  color: string | null
  category: ShiftCategory | null
  week: ShiftDay[]
  drift: boolean
  driftDetail: { shift_week: ShiftDay[]; own_week: ShiftDay[] } | null
  since: string | null
}

/**
 * What a person is on, from the server's own answer when it sent one (`schedule_summary`), else worked
 * out from their columns and shift label. The older server cannot say "drifted", so it never claims it.
 */
export function personSchedule(
  summary: {
    kind?: string
    shift_id?: number | null
    shift_name?: string | null
    color?: string | null
    category?: ShiftCategory | null
    week?: ReadonlyArray<ShiftDay>
    drift?: boolean
    drift_detail?: { shift_week: ShiftDay[]; own_week: ShiftDay[] } | null
    since?: string | null
  } | null | undefined,
  row?: Record<string, unknown> | null,
): PersonSchedule {
  if (summary && (summary.kind === 'shift' || summary.kind === 'custom' || summary.kind === 'unset')) {
    return {
      kind: summary.kind,
      shiftId: summary.shift_id ?? null,
      shiftName: summary.shift_name ?? null,
      color: summary.color ?? null,
      category: summary.category ?? null,
      week: summary.week ? normaliseWeek(summary.week) : weekFromColumns(row),
      drift: summary.drift === true,
      driftDetail: summary.drift_detail ?? null,
      since: summary.since ?? null,
    }
  }

  const week = weekFromColumns(row)
  const shiftId = Number(row?.shift_id ?? 0) || null
  return {
    kind: shiftId ? 'shift' : hasWorkingDay(week) ? 'custom' : 'unset',
    shiftId,
    shiftName: typeof row?.shift_name === 'string' ? row.shift_name : null,
    color: null,
    category: null,
    week,
    drift: false,
    driftDetail: null,
    since: null,
  }
}

export type DayDifference = { weekday: Weekday; shift: string; own: string }

function dayText(day: ShiftDay): string {
  if (!day.is_working) return 'off'
  return day.in_time && day.out_time ? `${day.in_time}–${day.out_time}` : 'hours not set'
}

/** The days on which two weeks differ, each with what the shift says and what the person has. */
export function weekDifferences(shiftWeek: ReadonlyArray<ShiftDay> | null | undefined, ownWeek: ReadonlyArray<ShiftDay> | null | undefined): DayDifference[] {
  const left = normaliseWeek(shiftWeek)
  const right = normaliseWeek(ownWeek)
  const out: DayDifference[] = []
  left.forEach((day, index) => {
    const other = right[index]
    if (day.is_working !== other.is_working || day.in_time !== other.in_time || day.out_time !== other.out_time) {
      out.push({ weekday: day.weekday, shift: dayText(day), own: dayText(other) })
    }
  })
  return out
}

/* ========================================================================== */
/* Settings                                                                   */
/* ========================================================================== */

/** "YYYY-MM" of the month after `from`. The server refuses a grace start earlier than this. */
export function nextMonthKey(from: Date = new Date()): string {
  const next = new Date(from.getFullYear(), from.getMonth() + 1, 1)
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`
}

/** Is `value` a month that is allowed as the start of grace: a well-formed "YYYY-MM", not before next month. */
export function graceFromProblem(value: string | null | undefined, from: Date = new Date()): string | null {
  if (!value) return 'Choose the month grace starts.'
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return 'Choose a month.'
  return value < nextMonthKey(from) ? 'Grace can start from next month at the earliest, so no month that is already under way changes.' : null
}

/* ========================================================================== */
/* Adding an employee                                                         */
/* ========================================================================== */

export type RosterChoice = 'shift' | 'custom' | 'later'

/**
 * What the Add wizard says about the new person's week.
 *
 *   shift   only `shift_id`: the server projects the shift's week itself, so the two cannot disagree
 *   custom  only `schedule`: hours of their own, which the server stores as a custom week
 *   later   neither: the person is created with no schedule and shows as "Not set" until somebody sets it
 *
 * Never both, and never a week made up on the way: "later" is a real answer, not a default of 09:00-18:00.
 */
export function rosterFieldsForCreate(choice: {
  mode: RosterChoice
  shiftId?: string | number | null
  week?: ReadonlyArray<ShiftDay> | null
}): { shift_id?: number; schedule?: ScheduleEntryLike[] } {
  if (choice.mode === 'shift') {
    const id = Number(choice.shiftId)
    return Number.isFinite(id) && id > 0 ? { shift_id: id } : {}
  }
  if (choice.mode === 'custom' && choice.week && hasWorkingDay(normaliseWeek(choice.week))) {
    return { schedule: weekToEntries(choice.week) }
  }
  return {}
}

/**
 * Which way the wizard opens: the department's default shift when it has one, else the organisation's own
 * working week when the server sent one (what the wizard has always opened on), else "later".
 */
export function initialRosterChoice(opts: {
  departmentDefaultShiftId?: number | null
  defaultWeek?: ReadonlyArray<ShiftDay> | null
}): RosterChoice {
  if (opts.departmentDefaultShiftId) return 'shift'
  if (opts.defaultWeek && hasWorkingDay(normaliseWeek(opts.defaultWeek))) return 'custom'
  return 'later'
}

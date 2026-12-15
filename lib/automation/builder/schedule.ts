/**
 * The schedule half of the builder's form: which fields each frequency has, what a blank rule looks like, how a person's choices become the rule document the server
 * reads, and how a stored rule becomes choices again.
 *
 * ── THE ONE RULE THIS FILE EXISTS FOR ───────────────────────────────────────
 *
 * The server REFUSES a field that does not belong to the frequency (a weekly rule with a day of the month, a daily rule with weekdays: `ScheduleRule::fromArray`
 * says "could mean something the calculator does not do, so refused rather than silently dropped"). So the form keeps every choice the person has made (switch from
 * weekly to monthly and back and the weekdays are still ticked) but `ruleToDoc` sends ONLY the fields of the frequency that is chosen. `fieldsFor` is the single list of
 * which those are, and the form draws exactly them.
 *
 * Nothing here works out WHEN a schedule will run: that is the server's calculator (the next five times come from the preview, in the organisation's zone). The only date
 * made here is today's, as the default first date.
 *
 * Pure, no React. Tested in schedule.test.ts.
 */
import type { ScheduleFrequency, ScheduleRuleDoc, Weekday } from '@/lib/platform/automations'
import { countOf } from './labels'

/** Monday first, the order the server stores them in. */
export const WEEKDAYS: readonly Weekday[] = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']

export const WEEKDAY_NAME: Readonly<Record<Weekday, string>> = {
  MO: 'Monday', TU: 'Tuesday', WE: 'Wednesday', TH: 'Thursday', FR: 'Friday', SA: 'Saturday', SU: 'Sunday',
}

export const WEEKDAY_SHORT: Readonly<Record<Weekday, string>> = {
  MO: 'Mon', TU: 'Tue', WE: 'Wed', TH: 'Thu', FR: 'Fri', SA: 'Sat', SU: 'Sun',
}

export const MONTH_NAMES: readonly string[] = [
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December',
]

/** "The first Monday", "the last Friday": the server's `bysetpos`. */
export const POSITIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: '1', label: 'First' },
  { value: '2', label: 'Second' },
  { value: '3', label: 'Third' },
  { value: '4', label: 'Fourth' },
  { value: '-1', label: 'Last' },
]

export const FREQUENCIES: ReadonlyArray<{ value: ScheduleFrequency; label: string }> = [
  { value: 'once', label: 'Once' },
  { value: 'hourly', label: 'Every hour' },
  { value: 'daily', label: 'Every day' },
  { value: 'weekly', label: 'Every week' },
  { value: 'monthly', label: 'Every month' },
  { value: 'yearly', label: 'Every year' },
]

/** The most the server allows for "every N", by frequency (ScheduleRule::INTERVALS), and what N counts. */
export const INTERVAL_LIMITS: Readonly<Record<Exclude<ScheduleFrequency, 'once'>, { min: number; max: number; unit: string }>> = {
  hourly: { min: 1, max: 168, unit: 'hour' },
  daily: { min: 1, max: 365, unit: 'day' },
  weekly: { min: 1, max: 52, unit: 'week' },
  monthly: { min: 1, max: 120, unit: 'month' },
  yearly: { min: 1, max: 10, unit: 'year' },
}

/** `count` over this is refused by the server. */
export const MAX_RUN_COUNT = 10000

export type EndMode = 'never' | 'date' | 'count'

export type MonthlyMode = 'days' | 'position'

/**
 * What the person has chosen, held as the form holds it (text boxes hold text). `freq` is '' until a frequency is chosen.
 *
 * Weekly weekdays, the monthly "first Monday" weekday and the yearly day are SEPARATE fields on purpose: the server wants several weekdays for a weekly rule, exactly one
 * for "the first Monday", and exactly one day of the month for a yearly rule, and a form that shared one field would turn a three-day week into a broken month the moment
 * the frequency changed.
 */
export interface RuleDraft {
  freq: ScheduleFrequency | ''
  interval: string
  byweekday: Weekday[]
  /** Monthly "on days": 1 to 31, and -1 for the last day. */
  monthDays: number[]
  monthlyMode: MonthlyMode
  /** Monthly "the first Monday": '1' to '4', or '-1'. */
  position: string
  monthlyWeekday: Weekday | ''
  /** Yearly. */
  yearMonth: string
  yearDay: string
  /** `HH:MM`, 24-hour. */
  time: string
  tz: string
  /** `YYYY-MM-DD`. */
  start: string
  endMode: EndMode
  until: string
  count: string
}

/** Which parts of the form a frequency has. Time, time zone and first date belong to every frequency. */
export interface RuleFields {
  interval: boolean
  weekdays: boolean
  monthly: boolean
  yearly: boolean
  ending: boolean
}

export function fieldsFor(freq: ScheduleFrequency | ''): RuleFields {
  switch (freq) {
    case 'hourly':
    case 'daily':
      return { interval: true, weekdays: false, monthly: false, yearly: false, ending: true }
    case 'weekly':
      return { interval: true, weekdays: true, monthly: false, yearly: false, ending: true }
    case 'monthly':
      return { interval: true, weekdays: false, monthly: true, yearly: false, ending: true }
    case 'yearly':
      return { interval: true, weekdays: false, monthly: false, yearly: true, ending: true }
    default:
      // `once`, and a frequency not chosen yet: nothing but the date, the time and the zone.
      return { interval: false, weekdays: false, monthly: false, yearly: false, ending: false }
  }
}

interface RuleDefaults {
  tz: string
  today: string
}

/**
 * A rule with sensible choices already made for a frequency, so changing the frequency never leaves the form in a state the server refuses: a weekly rule starts on a
 * Monday, a monthly one on the 1st, a yearly one on 1 January. They are ordinary choices she can see and change, not hidden defaults.
 */
export function blankRule(freq: ScheduleFrequency | '', defaults: RuleDefaults): RuleDraft {
  return seed({
    freq,
    interval: '1',
    byweekday: [],
    monthDays: [],
    monthlyMode: 'days',
    position: '',
    monthlyWeekday: '',
    yearMonth: '',
    yearDay: '',
    time: '09:00',
    tz: defaults.tz,
    start: defaults.today,
    endMode: 'never',
    until: '',
    count: '',
  })
}

/** Gives the frequency's required choices a starting value where the person has none yet. Never replaces a choice she made. */
function seed(rule: RuleDraft): RuleDraft {
  const next = { ...rule }
  if (rule.freq === 'weekly' && rule.byweekday.length === 0) next.byweekday = ['MO']
  if (rule.freq === 'monthly') {
    if (rule.monthlyMode === 'days' && rule.monthDays.length === 0) next.monthDays = [1]
    if (rule.monthlyMode === 'position') {
      if (rule.position === '') next.position = '1'
      if (rule.monthlyWeekday === '') next.monthlyWeekday = 'MO'
    }
  }
  if (rule.freq === 'yearly') {
    if (rule.yearMonth === '') next.yearMonth = '1'
    if (rule.yearDay === '') next.yearDay = '1'
  }

  return next
}

/** Another frequency: every choice is kept, the new frequency's own required ones are filled in. */
export function changeFrequency(rule: RuleDraft, freq: ScheduleFrequency): RuleDraft {
  return seed({ ...rule, freq })
}

/** Another way to say the monthly days: the choices of the other way are kept and the new way is filled in. */
export function changeMonthlyMode(rule: RuleDraft, monthlyMode: MonthlyMode): RuleDraft {
  return seed({ ...rule, monthlyMode })
}

/** Ticks a weekday on or off. The days stay in the order of the week. */
export function toggleWeekday(days: readonly Weekday[], day: Weekday): Weekday[] {
  const has = days.includes(day)

  return WEEKDAYS.filter((d) => (d === day ? !has : days.includes(d)))
}

/** Ticks a day of the month on or off. Ascending, with the last day (-1) at the end, the way the server keeps them. */
export function toggleMonthDay(days: readonly number[], day: number): number[] {
  const set = new Set(days)
  if (set.has(day)) set.delete(day)
  else set.add(day)
  const positive = [...set].filter((d) => d > 0).sort((a, b) => a - b)

  return set.has(-1) ? [...positive, -1] : positive
}

/** "every day", "every 3 days": what the number in "every N" counts. */
export function intervalUnit(freq: ScheduleFrequency | '', n: number): string {
  if (freq === '' || freq === 'once') return ''
  const unit = INTERVAL_LIMITS[freq].unit

  return n === 1 ? unit : `${unit}s`
}

// ─── to the server's rule document ────────────────────────────────────────────────────────────────────────────────────────────────

const whole = (text: string): number | null => {
  const t = text.trim()

  return /^-?\d+$/.test(t) ? Number(t) : null
}

/**
 * The rule document for the server, with ONLY the fields of the chosen frequency filled in (the rest empty, which the server accepts for every frequency) and a text box that
 * was left empty sent the way the server reads it: "every" empty means 1, an end that was not chosen means none.
 *
 * A value that is not a whole number is sent as typed (not turned into null, which the server would read as "not given"), so the server's sentence about it is what she sees.
 */
export function ruleToDoc(rule: RuleDraft): ScheduleRuleDoc {
  const f = fieldsFor(rule.freq)
  const interval = f.interval ? (rule.interval.trim() === '' ? 1 : (whole(rule.interval) ?? Number(rule.interval))) : 1

  const doc: ScheduleRuleDoc = {
    // A frequency not chosen yet goes as an empty word, so the server says "Choose how often it repeats" and the form is not guessed at.
    freq: rule.freq as ScheduleFrequency,
    interval: Number.isNaN(interval) ? 1 : interval,
    byweekday: [],
    bymonthday: [],
    bysetpos: null,
    month: null,
    time: rule.time,
    tz: rule.tz,
    start: rule.start,
    until: null,
    count: null,
  }

  if (f.weekdays) doc.byweekday = [...rule.byweekday]
  if (f.monthly) {
    if (rule.monthlyMode === 'position') {
      doc.bysetpos = whole(rule.position)
      doc.byweekday = rule.monthlyWeekday === '' ? [] : [rule.monthlyWeekday]
    } else {
      doc.bymonthday = [...rule.monthDays]
    }
  }
  if (f.yearly) {
    doc.month = whole(rule.yearMonth)
    const day = whole(rule.yearDay)
    doc.bymonthday = day === null ? [] : [day]
  }
  if (f.ending) {
    if (rule.endMode === 'date') doc.until = rule.until === '' ? null : rule.until
    if (rule.endMode === 'count') doc.count = rule.count.trim() === '' ? null : (whole(rule.count) ?? Number(rule.count))
  }

  return doc
}

// ─── from the server's rule document ──────────────────────────────────────────────────────────────────────────────────────────────

const FREQ_SET = new Set<string>(['once', 'hourly', 'daily', 'weekly', 'monthly', 'yearly'])
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const DATE = /^\d{4}-\d{2}-\d{2}$/

function weekdaysOf(value: unknown): Weekday[] {
  if (!Array.isArray(value)) return []
  const codes = new Set(value.map((v) => String(v).toUpperCase()))

  return WEEKDAYS.filter((d) => codes.has(d))
}

/**
 * Reads a stored rule back into choices. The rule may be a draft that was never finished (a template carries only the fields its frequency needs; an unfinished draft
 * holds whatever was typed), so every field is read defensively and a field that is missing or unusable becomes an empty choice, never an exception.
 */
export function docToRule(doc: Partial<ScheduleRuleDoc> | null | undefined, defaults: RuleDefaults): RuleDraft {
  const d = doc ?? {}
  const freq = typeof d.freq === 'string' && FREQ_SET.has(d.freq.toLowerCase()) ? (d.freq.toLowerCase() as ScheduleFrequency) : ''
  const days = weekdaysOf(d.byweekday)
  const monthDays = Array.isArray(d.bymonthday) ? d.bymonthday.map(Number).filter((n) => Number.isInteger(n) && (n === -1 || (n >= 1 && n <= 31))) : []
  const position = d.bysetpos === null || d.bysetpos === undefined ? '' : String(d.bysetpos)
  const positional = freq === 'monthly' && position !== ''
  const time = typeof d.time === 'string' && TIME.test(d.time.trim()) ? d.time.trim() : ''
  const start = typeof d.start === 'string' && DATE.test(d.start.trim()) ? d.start.trim() : ''
  const until = typeof d.until === 'string' && DATE.test(d.until.trim()) ? d.until.trim() : ''
  const count = d.count === null || d.count === undefined ? '' : String(d.count)

  return {
    freq,
    interval: d.interval === null || d.interval === undefined ? '1' : String(d.interval),
    byweekday: freq === 'weekly' ? days : [],
    monthDays: freq === 'monthly' && !positional ? [...monthDays].sort((a, b) => (a === -1 ? 1 : b === -1 ? -1 : a - b)) : [],
    monthlyMode: positional ? 'position' : 'days',
    position: positional ? position : '',
    monthlyWeekday: positional ? (days[0] ?? '') : '',
    yearMonth: freq === 'yearly' && d.month !== null && d.month !== undefined ? String(d.month) : '',
    yearDay: freq === 'yearly' && monthDays[0] !== undefined ? String(monthDays[0]) : '',
    time,
    tz: typeof d.tz === 'string' && d.tz.trim() !== '' ? d.tz.trim() : defaults.tz,
    start,
    endMode: until !== '' ? 'date' : count !== '' ? 'count' : 'never',
    until,
    count,
  }
}

// ─── problems the server cannot see ───────────────────────────────────────────────────────────────────────────────────────────────

const LAST_DAY_OF: Readonly<Record<number, number>> = { 1: 31, 2: 29, 3: 31, 4: 30, 5: 31, 6: 30, 7: 31, 8: 31, 9: 30, 10: 31, 11: 30, 12: 31 }

/**
 * Mistakes the form itself can make that the server would read as "nothing given" and so never mention:
 *   - "ends on a date" with no date, "ends after a number of runs" with no number: the server sees no end and the schedule would run for ever;
 *   - a yearly day the month never has (30 February): the server accepts the rule and then finds nothing to run, which only shows when she switches it on.
 * Keyed like the server's own sentences (`trigger.rule.<field>`), and worded the same where the server has a sentence for it.
 */
export function ruleProblems(rule: RuleDraft): Record<string, string> {
  const out: Record<string, string> = {}
  const f = fieldsFor(rule.freq)
  if (f.ending && rule.endMode === 'date' && rule.until === '') {
    out['trigger.rule.until'] = 'Enter the last date as year-month-day, for example 2027-06-30, and use a real date.'
  }
  if (f.ending && rule.endMode === 'count' && rule.count.trim() === '') {
    out['trigger.rule.count'] = `The number of runs must be a whole number from 1 to ${new Intl.NumberFormat('en').format(MAX_RUN_COUNT)}.`
  }
  if (f.yearly) {
    const month = whole(rule.yearMonth)
    const day = whole(rule.yearDay)
    if (month !== null && day !== null && day > 0 && month >= 1 && month <= 12 && day > (LAST_DAY_OF[month] ?? 31)) {
      out['trigger.rule.bymonthday'] = `${MONTH_NAMES[month - 1]} never has a day ${day}, so this would never run.`
    }
  }

  return out
}

/** A note under the monthly days when a chosen day is missing from some months ("31"): the server skips that month, which is easy to be surprised by. */
export function shortMonthNote(days: readonly number[]): string | null {
  const long = days.filter((d) => d > 28).sort((a, b) => a - b)
  if (long.length === 0) return null
  const list = long.length === 1 ? String(long[0]) : `${long.slice(0, -1).join(', ')} or ${long[long.length - 1]}`

  return `In a month that has no day ${list}, that day is skipped.`
}

/** "Every 2 weeks", for a hint next to the number. */
export function everyWords(freq: ScheduleFrequency | '', interval: string): string {
  const n = whole(interval)
  if (freq === '' || freq === 'once' || n === null || n < 1) return ''

  return n === 1 ? `Every ${INTERVAL_LIMITS[freq].unit}` : `Every ${countOf(n, INTERVAL_LIMITS[freq].unit)}`
}

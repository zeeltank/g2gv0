/**
 * Five boxes (minute, hour, day of the month, month, day of the week) said in words: "Runs at 02:30 every day".
 *
 * ── WHAT IT PROMISES ────────────────────────────────────────────────────────
 *
 * It says a schedule plainly or it says "Custom schedule": it never guesses. The grammar it reads is the one the server accepts for a system job (a star, a number, a list
 * like `1,15`, a range like `1-5`, a step written as a star, a slash and a number, or a range with a step like `1-30/5`). A shape it cannot put into a plain sentence (a
 * step that does not divide the hour evenly, a day of the month AND a day of the week, which standard scheduling reads as "either") is "Custom schedule" rather than a
 * sentence that is nearly right. Where an administrator can type a number that no clock has (hour 25), it says so, because the server stores such a value and the job then
 * never runs, and nothing else would tell anyone.
 *
 * It does not name a time zone. The screen says which zone the job runs in, next to this sentence.
 *
 * Pure. Tested in lib/automation/cron-words.test.ts.
 */

export interface CronBoxes {
  minute: string
  hour: string
  day: string
  month: string
  day_of_week: string
}

export const CUSTOM_SCHEDULE = 'Custom schedule'

export type CronReading =
  /** Said in a plain sentence. */
  | { kind: 'plain'; text: string }
  /** A valid schedule this helper will not put into words. */
  | { kind: 'custom'; text: typeof CUSTOM_SCHEDULE }
  /** A box is empty. */
  | { kind: 'incomplete'; text: string }
  /** A box that no clock or calendar has: the job would never run. */
  | { kind: 'invalid'; text: string }

type Field =
  | { shape: 'any' }
  | { shape: 'single'; values: number[] }
  | { shape: 'list'; values: number[] }
  | { shape: 'range'; values: number[]; from: number; to: number }
  | { shape: 'step'; values: number[]; every: number; whole: boolean }
  | { shape: 'unknown' }
  | { shape: 'invalid'; reason: string }

interface BoxRule {
  name: string
  min: number
  max: number
}

const RULES: Record<keyof CronBoxes, BoxRule> = {
  minute: { name: 'minute', min: 0, max: 59 },
  hour: { name: 'hour', min: 0, max: 23 },
  day: { name: 'day of the month', min: 1, max: 31 },
  month: { name: 'month', min: 1, max: 12 },
  day_of_week: { name: 'day of the week', min: 0, max: 7 },
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const

const NUMBER = /^\d{1,3}$/

function parseField(raw: string, rule: BoxRule): Field {
  const text = raw.trim()
  if (text === '*') return { shape: 'any' }

  const outOfRange = (n: number) => n < rule.min || n > rule.max
  const wrong = (): Field => ({ shape: 'invalid', reason: `The ${rule.name} must be a number from ${rule.min} to ${rule.max}.` })

  if (NUMBER.test(text)) return outOfRange(Number(text)) ? wrong() : { shape: 'single', values: [Number(text)] }

  if (/^\d{1,3}(,\d{1,3})+$/.test(text)) {
    const values = text.split(',').map(Number)

    return values.some(outOfRange) ? wrong() : { shape: 'list', values }
  }

  const range = /^(\d{1,3})-(\d{1,3})(?:\/(\d{1,3}))?$/.exec(text)
  if (range) {
    const [from, to] = [Number(range[1]), Number(range[2])]
    if (outOfRange(from) || outOfRange(to)) return wrong()
    if (from > to) return { shape: 'invalid', reason: `A range of ${rule.name}s must go from the smaller number to the larger.` }
    const every = range[3] === undefined ? 1 : Number(range[3])
    if (every < 1) return { shape: 'invalid', reason: 'A step must be 1 or more.' }
    const values: number[] = []
    for (let n = from; n <= to; n += every) values.push(n)

    return range[3] === undefined ? { shape: 'range', values, from, to } : { shape: 'step', values, every, whole: false }
  }

  const step = /^\*\/(\d{1,3})$/.exec(text)
  if (step) {
    const every = Number(step[1])
    if (every < 1) return { shape: 'invalid', reason: 'A step must be 1 or more.' }
    const values: number[] = []
    for (let n = rule.min; n <= rule.max; n += every) values.push(n)

    return { shape: 'step', values, every, whole: true }
  }

  return { shape: 'unknown' }
}

// ─── pieces of a sentence ──────────────────────────────────────────────────────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, '0')

function ordinal(n: number): string {
  const lastTwo = n % 100
  if (lastTwo >= 11 && lastTwo <= 13) return `${n}th`

  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`
}

function listOf(parts: readonly string[]): string {
  if (parts.length <= 1) return parts[0] ?? ''

  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

const contiguous = (values: readonly number[]) => values.every((value, index) => index === 0 || value === values[index - 1] + 1)
const sortedUnique = (values: readonly number[]) => [...new Set(values)].sort((a, b) => a - b)

/** "09:00", or "08:00 and 17:00": the times of day the minute and hour boxes name together, or null when they name too many to say. */
function timesOfDay(minute: Field, hour: Field): string | null {
  if ((minute.shape !== 'single' && minute.shape !== 'list') || (hour.shape !== 'single' && hour.shape !== 'list')) return null
  const minutes = sortedUnique(minute.values)
  const hours = sortedUnique(hour.values)
  if (minutes.length * hours.length > 6) return null

  return listOf(hours.flatMap((h) => minutes.map((m) => `${pad(h)}:${pad(m)}`)))
}

/** Which days of the week, as a phrase that follows "at 09:00": "every Monday", "on weekdays (Monday to Friday)". Null when the box says "any". */
function weekdayPhrase(field: Field): string | null {
  if (field.shape === 'any') return null
  if (field.shape === 'unknown' || field.shape === 'invalid') return null

  const days = sortedUnique(field.values.map((n) => n % 7))
  if (days.length === 7) return 'every day'
  if (days.join() === '1,2,3,4,5') return 'on weekdays (Monday to Friday)'
  if (days.join() === '0,6') return 'on Saturdays and Sundays'

  // Monday first, Sunday last, the way a week is read here.
  const ordered = days.map((d) => (d === 0 ? 7 : d)).sort((a, b) => a - b)
  if (ordered.length >= 3 && contiguous(ordered)) return `from ${DAY_NAMES[ordered[0] % 7]} to ${DAY_NAMES[ordered[ordered.length - 1] % 7]}`

  return `every ${listOf(ordered.map((d) => DAY_NAMES[d % 7]))}`
}

function monthNames(field: Field): string | null {
  if (field.shape === 'any' || field.shape === 'unknown' || field.shape === 'invalid') return null
  const months = sortedUnique(field.values)
  if (months.length >= 3 && contiguous(months)) return `${MONTH_NAMES[months[0] - 1]} to ${MONTH_NAMES[months[months.length - 1] - 1]}`

  return listOf(months.map((m) => MONTH_NAMES[m - 1]))
}

/** Days of the month: "on the 1st", "on the 1st and 15th", "from the 1st to the 5th". Null for a day after the 28th: not every month has it, so it is not said plainly. */
function monthDayPhrase(field: Field): string | null {
  if (field.shape === 'any' || field.shape === 'unknown' || field.shape === 'invalid') return null
  const days = sortedUnique(field.values)
  if (days.some((d) => d > 28)) return null
  if (days.length >= 3 && contiguous(days)) return `from the ${ordinal(days[0])} to the ${ordinal(days[days.length - 1])}`

  return `on the ${listOf(days.map(ordinal))}`
}

// ─── the reading ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const custom: CronReading = { kind: 'custom', text: CUSTOM_SCHEDULE }
const plain = (text: string): CronReading => ({ kind: 'plain', text })

/** The five boxes said in words, or what is wrong with them. */
export function describeCron(boxes: CronBoxes): CronReading {
  const keys = ['minute', 'hour', 'day', 'month', 'day_of_week'] as const
  if (keys.some((key) => (boxes[key] ?? '').trim() === '')) return { kind: 'incomplete', text: 'Fill in all five boxes to see what this means.' }

  const [minute, hour, day, month, week] = keys.map((key) => parseField(boxes[key], RULES[key]))
  for (const field of [minute, hour, day, month, week]) if (field.shape === 'invalid') return { kind: 'invalid', text: field.reason }
  if ([minute, hour, day, month, week].some((field) => field.shape === 'unknown')) return custom

  const dayAny = day.shape === 'any'
  const monthAny = month.shape === 'any'
  const weekAny = week.shape === 'any'
  const dateAny = dayAny && monthAny && weekAny

  // Every minute, and every N minutes (only when N divides the hour, or the gap at the top of the hour is shorter than the others).
  if (minute.shape === 'any' && hour.shape === 'any' && dateAny) return plain('Runs every minute')
  if (minute.shape === 'step' && minute.whole && hour.shape === 'any' && dateAny) {
    if (minute.every === 1) return plain('Runs every minute')

    return 60 % minute.every === 0 ? plain(`Runs every ${minute.every} minutes`) : custom
  }

  // Once or twice an hour, every hour.
  if ((minute.shape === 'single' || minute.shape === 'list') && hour.shape === 'any' && dateAny) {
    const minutes = sortedUnique(minute.values)
    if (minutes.length === 1) return plain(minutes[0] === 0 ? 'Runs every hour, on the hour' : `Runs every hour, at ${minutes[0]} minutes past`)

    return plain(`Runs every hour, at ${listOf(minutes.map(String))} minutes past`)
  }

  // Every N hours, or every hour between two times.
  if (minute.shape === 'single' && dateAny) {
    const at = minute.values[0] === 0 ? 'on the hour' : `at ${minute.values[0]} minutes past`
    if (hour.shape === 'step' && hour.whole) return 24 % hour.every === 0 ? plain(`Runs every ${hour.every} hours, ${at}`) : custom
    if (hour.shape === 'range') return plain(`Runs every hour from ${pad(hour.from)}:${pad(minute.values[0])} to ${pad(hour.to)}:${pad(minute.values[0])}`)
  }

  // At fixed times of day, on every day or on chosen days.
  const times = timesOfDay(minute, hour)
  if (times === null) return custom
  if (!dayAny && !weekAny) return custom

  if (dateAny) return plain(`Runs at ${times} every day`)

  if (dayAny) {
    const months = monthNames(month)
    const weekdays = weekdayPhrase(week)
    if (weekdays !== null) return plain(`Runs at ${times} ${weekdays}${months ? ` in ${months}` : ''}`)

    return months ? plain(`Runs at ${times} every day in ${months}`) : custom
  }

  // A day of the month, in every month or in chosen months.
  const days = monthDayPhrase(day)
  if (days === null) return custom

  return plain(`Runs at ${times} ${days} of ${monthNames(month) ?? 'every month'}`)
}

/** The sentence alone, for a place that only wants words ("Custom schedule" included). */
export function cronWords(boxes: CronBoxes): string {
  return describeCron(boxes).text
}

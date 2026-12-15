/**
 * Times for the Workflows screens: always in a NAMED time zone, never in the browser's.
 *
 * ── WHY THIS IS NOT `toLocaleString()` ──────────────────────────────────────
 *
 * A workflow belongs to an organisation, and "Monday 9:00" means 9:00 on the organisation's clock, not on the laptop of whoever happens to be looking. The browser's zone is a
 * different answer for a person travelling, for a head office in another country, and for a screenshot sent to a colleague. So every time here is read in a zone the caller
 * names, and the label says which ("Fri 18 Dec 2026, 4:00 PM (Asia/Kolkata)"), the way the server's own run labels do.
 *
 * The words are built from numbers by hand rather than taken from `Intl`'s text: newer ICU puts a NARROW NO-BREAK SPACE before "PM", and a test (or a person copying the
 * label) that expected an ordinary space would fail for a reason nobody can see. `Intl.DateTimeFormat` is used for the one thing only it knows: what the wall clock of a zone
 * reads at an instant, daylight saving included.
 *
 * Pure: no React, no network. Tested in lib/automation/time.test.ts, with a daylight-saving day and a zone that is not the machine's.
 */

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

/** The names that all mean "no offset". A person is told "Universal time": the abbreviation is jargon, and the screens must not need it explained. */
const UNIVERSAL = new Set(['UTC', 'ETC/UTC', 'UCT', 'ETC/UCT', 'ZULU', 'ETC/ZULU', 'UNIVERSAL', 'ETC/UNIVERSAL'])

/** The zone as a person reads it: the zone's own name ("Asia/Kolkata"), and "Universal time" for the zone with no offset. */
export function zoneDisplayName(zone: string): string {
  return UNIVERSAL.has(zone.trim().toUpperCase()) ? 'Universal time' : zone
}

// ─── reading an instant ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const INSTANT = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i

/**
 * The moment a time from the server names, or null when it names none.
 *
 * It reads the three shapes the platform sends: ISO text with an offset (`2026-12-18T16:00:00+05:30`, `...Z`), the database's plain `2026-12-09 11:19:00.123` and a bare date.
 * A time with NO zone is UTC, because that is how the ledgers write them (the application runs in UTC). `new Date('2026-12-09 11:19:00')` would read it in the BROWSER's zone,
 * which is exactly the mistake this file exists to prevent, so nothing here hands such a string to `Date`.
 */
export function parseInstant(value: string | null | undefined): Date | null {
  if (typeof value !== 'string') return null
  const m = INSTANT.exec(value.trim())
  if (!m) return null

  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const [hour, minute, second] = [Number(m[4] ?? 0), Number(m[5] ?? 0), Number(m[6] ?? 0)]
  const millis = m[7] ? Number(`0.${m[7]}`) * 1000 : 0
  if (month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59) return null

  const calendar = new Date(Date.UTC(year, month - 1, day))
  if (calendar.getUTCFullYear() !== year || calendar.getUTCMonth() !== month - 1 || calendar.getUTCDate() !== day) return null

  let ms = Date.UTC(year, month - 1, day, hour, minute, second) + Math.floor(millis)
  const offset = m[8]
  if (offset && offset.toUpperCase() !== 'Z') {
    const digits = offset.replace(':', '')
    const sign = digits.startsWith('-') ? -1 : 1
    ms -= sign * (Number(digits.slice(1, 3)) * 60 + Number(digits.slice(3, 5))) * MINUTE
  }

  return new Date(ms)
}

/** An instant as the server writes it back: `2026-12-18T10:30:00Z`. */
function isoOf(ms: number): string {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')
}

// ─── zones ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const formatters = new Map<string, Intl.DateTimeFormat | null>()

/** One formatter per zone: building one costs far more than using it, and a list of 100 rows asks for hundreds of times. `null` remembers a name the runtime does not know. */
function formatterFor(zone: string): Intl.DateTimeFormat | null {
  if (formatters.has(zone)) return formatters.get(zone) ?? null
  let made: Intl.DateTimeFormat | null
  try {
    made = new Intl.DateTimeFormat('en-US', {
      timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    })
  } catch {
    made = null
  }
  formatters.set(zone, made)

  return made
}

export function isKnownZone(zone: string | null | undefined): zone is string {
  return typeof zone === 'string' && zone.trim() !== '' && formatterFor(zone.trim()) !== null
}

/**
 * The zone to use: the one asked for, or UTC when it is missing or unknown.
 *
 * UTC is the fallback rather than the browser's zone on purpose, and the label then NAMES it, so a wrong zone from the server shows as a visibly different zone and not as a
 * plausible time on somebody's laptop.
 */
export function zoneOrUniversal(zone: string | null | undefined): string {
  return isKnownZone(zone) ? zone.trim() : 'UTC'
}

interface WallClock {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

/** What a wall clock in `zone` reads at the instant `ms`. */
function wallClock(ms: number, zone: string): WallClock {
  const formatter = formatterFor(zone) ?? (formatterFor('UTC') as Intl.DateTimeFormat)
  const read: Record<string, number> = {}
  for (const part of formatter.formatToParts(new Date(ms))) {
    if (part.type !== 'literal') read[part.type] = Number(part.value)
  }

  return { year: read.year, month: read.month, day: read.day, hour: read.hour % 24, minute: read.minute, second: read.second }
}

/** How far the zone's wall clock is ahead of UTC at the instant `ms` (positive east of Greenwich), in milliseconds. */
function offsetMs(ms: number, zone: string): number {
  const w = wallClock(ms, zone)

  return Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second) - Math.floor(ms / 1000) * 1000
}

const pad = (n: number) => String(n).padStart(2, '0')

// ─── showing an instant ────────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface FormatOptions {
  /** `false` leaves out the clock time: "Fri 18 Dec 2026". */
  time?: boolean
  /** `false` leaves out the zone's name. It is on unless a caller has said the zone once already. */
  zoneName?: boolean
}

/**
 * An instant written in a zone: `Fri 18 Dec 2026, 4:00 PM (Asia/Kolkata)`. The same shape as the server's own labels, so a run's label and a workflow's next time look alike.
 * Null when the value names no moment. An unknown zone is written in Universal time, and the label says so.
 */
export function formatInZone(value: string | Date | null | undefined, zone: string | null | undefined, options: FormatOptions = {}): string | null {
  const at = value instanceof Date ? value : parseInstant(value)
  if (!at || Number.isNaN(at.getTime())) return null

  const z = zoneOrUniversal(zone)
  const w = wallClock(at.getTime(), z)
  const weekday = WEEKDAYS[new Date(Date.UTC(w.year, w.month - 1, w.day)).getUTCDay()]
  const date = `${weekday} ${w.day} ${MONTHS[w.month - 1]} ${w.year}`
  const clock = `${w.hour % 12 || 12}:${pad(w.minute)} ${w.hour < 12 ? 'AM' : 'PM'}`
  const text = options.time === false ? date : `${date}, ${clock}`

  return options.zoneName === false ? text : `${text} (${zoneDisplayName(z)})`
}

/** The calendar day of an instant in a zone, as `2026-12-18`. This is the day a run belongs under, and it differs from one zone to the next at the same instant. */
export function dayKeyInZone(value: string | Date | null | undefined, zone: string | null | undefined): string | null {
  const at = value instanceof Date ? value : parseInstant(value)
  if (!at || Number.isNaN(at.getTime())) return null
  const w = wallClock(at.getTime(), zoneOrUniversal(zone))

  return `${w.year}-${pad(w.month)}-${pad(w.day)}`
}

/**
 * The day in the `local` field the server writes (`2026-12-18T16:00:00+05:30`): its first ten characters are already the organisation's own day, so nothing needs converting
 * and the browser's zone cannot get in. Null for anything that does not begin with a date.
 */
export function dayKeyOfLocal(local: string | null | undefined): string | null {
  const m = typeof local === 'string' ? /^(\d{4}-\d{2}-\d{2})(?:T|\s|$)/.exec(local.trim()) : null

  return m ? m[1] : null
}

const dayParts = (key: string): [number, number, number] => {
  const [y, m, d] = key.split('-').map(Number)

  return [y, m, d]
}

/** A day key moved by whole calendar days. Calendar arithmetic on the date alone, so a 23-hour or 25-hour day cannot throw it off. */
export function addDaysToKey(key: string, days: number): string {
  const [y, m, d] = dayParts(key)
  const moved = new Date(Date.UTC(y, m - 1, d + days))

  return `${moved.getUTCFullYear()}-${pad(moved.getUTCMonth() + 1)}-${pad(moved.getUTCDate())}`
}

/**
 * The heading of a day: "Today", "Yesterday", or "Mon 21 Dec" (with the year when it is not this year). With no `todayKey` the day is always written out in full with its
 * year, because a heading that says "Today" without knowing today would be a guess.
 */
export function dayHeading(key: string, todayKey: string | null): string {
  if (todayKey !== null) {
    if (key === todayKey) return 'Today'
    if (key === addDaysToKey(todayKey, -1)) return 'Yesterday'
  }

  const [y, m, d] = dayParts(key)
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
  const sameYear = todayKey !== null && dayParts(todayKey)[0] === y

  return `${weekday} ${d} ${MONTHS[m - 1]}${sameYear ? '' : ` ${y}`}`
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** How far ahead of `now` a time may be and still read as "just now": two clocks (the server's and the one `now` came from) are not exactly together. */
const CLOCK_SKEW = 5 * MINUTE

/**
 * How long ago, in the words a colleague would use: "just now", "5 minutes ago", "2 hours ago", "yesterday", "3 days ago", then the date.
 *
 * Callers pass the SERVER's time as `now` (lib/automation/server-clock.ts), so the two clocks barely differ, and a time up to five minutes ahead is still "just now": a run
 * that finished a second before the answer was written can carry a time a hair past it. A time further ahead than that is NOT "just now" and never "ago": it is not in the
 * past, so it is given as the date it names. The calendar day for "yesterday" is the day in the zone given, not the browser's.
 *
 * A time more than 24 hours back that is still the same calendar day (the 25-hour day when the clocks go back) is counted in hours: "yesterday" would be wrong.
 */
export function relativePast(value: string | Date | null | undefined, now: Date, zone: string | null | undefined): string {
  const at = value instanceof Date ? value : parseInstant(value)
  if (!at || Number.isNaN(at.getTime())) return 'at an unknown time'

  const diff = now.getTime() - at.getTime()
  if (diff < -CLOCK_SKEW) return `on ${formatInZone(at, zone, { time: false, zoneName: false })}`
  if (diff < MINUTE) return 'just now'
  if (diff < HOUR) return `${plural(Math.floor(diff / MINUTE), 'minute', 'minutes')} ago`
  if (diff < DAY) return `${plural(Math.floor(diff / HOUR), 'hour', 'hours')} ago`

  const today = dayKeyInZone(now, zone)
  const then = dayKeyInZone(at, zone)
  const days = today && then ? Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${then}T00:00:00Z`)) / DAY) : Math.floor(diff / DAY)
  if (days <= 0) return `${plural(Math.floor(diff / HOUR), 'hour', 'hours')} ago`
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days} days ago`

  return `on ${formatInZone(at, zone, { time: false, zoneName: false })}`
}

/** True when the instant has passed. A next time that has passed means the clock did not start it: the screen says "was due", not "next". */
export function hasPassed(value: string | null | undefined, now: Date): boolean {
  const at = parseInstant(value)

  return at !== null && at.getTime() < now.getTime()
}

// ─── ranges ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The first instant of a calendar day in a zone, as UTC text for a `from` filter: the start of today (`daysBack` 0) or of an earlier day.
 *
 * The zone's offset is read twice. At the first guess the clocks may be on the other side of a change from the day itself (the offset of New York at midnight UTC is not the
 * offset at the start of the day when the clocks changed that night), so the second read is the one that holds. A day whose midnight does not exist (the clocks jump over it)
 * is walked forward to its first real instant.
 */
export function startOfDayUtc(zone: string | null | undefined, now: Date, daysBack = 0): string {
  const z = zoneOrUniversal(zone)
  const today = dayKeyInZone(now, z) as string
  const target = addDaysToKey(today, -daysBack)
  const [y, m, d] = dayParts(target)
  const wall = Date.UTC(y, m - 1, d, 0, 0, 0)

  let guess = wall - offsetMs(wall, z)
  guess = wall - offsetMs(guess, z)
  for (let step = 0; step < 8 && (dayKeyInZone(new Date(guess), z) as string) < target; step += 1) guess += 30 * MINUTE

  return isoOf(guess)
}

// ─── lengths of time ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** How long something took: "under a second", "3 seconds", "2 minutes 5 seconds", "1 hour 5 minutes". */
export function durationWords(ms: number | null | undefined): string | null {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) return null
  if (ms < 1000) return 'under a second'

  const total = Math.round(ms / 1000)
  if (total < 60) return plural(total, 'second', 'seconds')

  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  if (minutes < 60) return seconds === 0 ? plural(minutes, 'minute', 'minutes') : `${plural(minutes, 'minute', 'minutes')} ${plural(seconds, 'second', 'seconds')}`

  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60

  return rest === 0 ? plural(hours, 'hour', 'hours') : `${plural(hours, 'hour', 'hours')} ${plural(rest, 'minute', 'minutes')}`
}

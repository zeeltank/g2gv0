/**
 * The client of the PUBLIC "Book a call" page (Outreach, 31 Dec 2026). A sibling of lib/interview-guest-api.ts and, like it, deliberately separate from every staff service.
 *
 * The visitor has no account of ours. They hold a link, `/book/<token>`, from an Outreach e-mail, and this file is the whole of what that page says to the server
 * (contract: hp_erp docs/agentic-crm/briefs/OUTREACH-BOOKING-CONTRACT.md section 3; every answer is the envelope `{ success, message, code, data }`):
 *
 *   GET  /gtm/booking/{token}                 ->  the organisation, the person's first name, the free days and times, and the call they already have (or null)
 *   POST /gtm/booking/{token}/book            {start, note?}  ->  the booked call and whether the confirmation e-mail went ("sent" or "skipped")
 *   POST /gtm/booking/{token}/cancel          ->  nothing left to show
 *   GET  /gtm/booking/{token}/calendar.ics    ->  a file for the person's calendar (an address the page links to, never fetched here)
 *
 * THE RULES THIS FILE KEEPS
 *   - The token travels in the PATH (the link carries it), never in a header and never in a cookie. Nothing here sets `Authorization`, and `credentials` is `omit`, so a signed-in employee's
 *     own session in the same browser is neither sent nor used. `referrerPolicy: no-referrer` and `cache: no-store` on every call.
 *   - ONE sentence for every way the link can fail (HTTP 404, code `link_invalid`): BOOKING_INVALID_SENTENCE. Nothing here can tell a bad link from an old one from a person who has gone.
 *   - A time that was just taken (409 `slot_taken`) and a time that was never on offer (422 `slot_unavailable`) are their own kinds, so the page can refresh the days and keep the person's note.
 *   - A limit (429) says how long to wait. A dropped connection says so. Anything else is one calm "Something went wrong".
 *   - No third-party script, no analytics, no font from elsewhere.
 */

import { resolveApiBaseUrl } from '@/lib/api-config'

/** The one thing a visitor is ever told when the link does not work: the server's own words. */
export const BOOKING_INVALID_SENTENCE = 'This link did not work, or it has ended. Please ask us for a new one.'

export const BOOKING_OFFLINE_SENTENCE = 'We could not reach the server. Check your connection and try again.'

export const BOOKING_FAULT_SENTENCE = 'Something went wrong. Please try again in a moment.'

export const BOOKING_TAKEN_SENTENCE = 'That time was just taken. Here are the times that are still free.'

export const BOOKING_UNAVAILABLE_SENTENCE = 'That time is not on offer any more. Here are the times that are free now.'

/** The longest note the server accepts. */
export const BOOKING_NOTE_MAX = 500

/**
 * What went wrong, in a word the screen can act on:
 *   invalid      the link does not work (bad, ended, person gone, nothing to cancel): one calm card, no detail
 *   taken        someone else got that time first: refresh the days, keep the note
 *   unavailable  that was never a time on offer: refresh the days, keep the note
 *   wait         too many tries: `waitMinutes` says how long
 *   network      no connection
 *   fault        anything else
 */
export type BookingFailureKind = 'invalid' | 'taken' | 'unavailable' | 'wait' | 'network' | 'fault'

export class BookingError extends Error {
  constructor(
    message: string,
    readonly kind: BookingFailureKind,
    readonly status: number,
    readonly waitMinutes?: number,
    readonly code?: string,
  ) {
    super(message)
    this.name = 'BookingError'
  }
}

export interface BookingSlot {
  /** ISO-8601 with the organisation's offset, e.g. `2027-01-04T10:15:00+05:30`. Sent back as it came. */
  start: string
  /** The time as the person reads it, e.g. `10:15`. */
  label: string
}

export interface BookingDay {
  /** `2027-01-04`, in the organisation's time zone. */
  date: string
  /** `Monday` */
  weekday: string
  /** `Mon 4 Jan` */
  label: string
  slots: BookingSlot[]
}

export interface BookingRecord {
  id: number
  status: 'booked'
  starts_at: string
  ends_at: string
  /** `Tuesday 5 January 2027, 10:15 to 10:30 (IST)` */
  label: string
}

export interface BookingPageData {
  organisation: { name: string; logo_url: string | null }
  contact: { first_name: string | null }
  minutes: number
  timezone: string | null
  timezone_label: string | null
  office: { summary: string | null; source: 'hr' | 'default' | null }
  earliest_date: string | null
  /** Only days that have at least one free time, at most 14 calendar days. */
  days: BookingDay[]
  /** The call this person already has, or null. */
  booking: BookingRecord | null
}

/** What the server says about the e-mail that confirms a booking. `skipped` = no e-mail went (the person must keep the page). */
export type BookingConfirmation = 'sent' | 'skipped'

export interface BookedAnswer {
  booking: BookingRecord
  confirmation: BookingConfirmation
}

type Loose = Record<string, unknown>

const isObject = (value: unknown): value is Loose => typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null)
const whole = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null)

/**
 * The organisation's logo as the server sends it, put in an <img src> as it came: a web address, OR a PNG / JPEG / GIF picture embedded in the answer (`data:image/png;base64,...`: the server
 * embeds the file when it can read it, so the logo shows even when the file itself is not public). Nothing else is ever put in an <img>: no `javascript:`, no other kind of data address.
 */
const LOGO_DATA = /^data:image\/(?:png|jpe?g|gif);base64,[A-Za-z0-9+/]+={0,2}$/i
export const logoSource = (value: unknown): string | null => {
  const given = text(value)
  return given && (/^https?:\/\//i.test(given) || LOGO_DATA.test(given)) ? given : null
}

/** "Please try again in N minutes." from Retry-After or, failing that, from the server's own words. */
function waitFrom(body: unknown, retryAfter: string | null): number {
  const seconds = Number.parseInt(retryAfter ?? '', 10)
  if (Number.isFinite(seconds) && seconds > 0) return Math.max(1, Math.ceil(seconds / 60))

  const given = isObject(body) ? text(body.message) : null
  const fromWords = given ? /in (\d+) minute/.exec(given) : null

  return fromWords ? Number.parseInt(fromWords[1], 10) : 1
}

export function rateLimitSentence(minutes: number): string {
  return `You have tried this too many times. Please try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`
}

function normaliseBooking(raw: unknown): BookingRecord | null {
  if (!isObject(raw)) return null
  // a cancelled call is no call: the page offers times again
  if (typeof raw.status === 'string' && raw.status !== 'booked') return null

  const starts = text(raw.starts_at)
  if (!starts) return null

  return {
    id: whole(raw.id) ?? 0,
    status: 'booked',
    starts_at: starts,
    ends_at: text(raw.ends_at) ?? starts,
    label: text(raw.label) ?? starts,
  }
}

function normaliseDays(raw: unknown): BookingDay[] {
  if (!Array.isArray(raw)) return []

  const days: BookingDay[] = []
  for (const entry of raw) {
    if (!isObject(entry)) continue
    const date = text(entry.date)
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue

    const slots: BookingSlot[] = []
    for (const slot of Array.isArray(entry.slots) ? entry.slots : []) {
      if (!isObject(slot)) continue
      const start = text(slot.start)
      if (!start) continue
      // the time as written in the start itself when the server gave no label: 2027-01-04T10:15:00+05:30 -> 10:15
      slots.push({ start, label: text(slot.label) ?? start.slice(11, 16) })
    }

    // a day with nothing free is not a day
    if (slots.length === 0) continue
    days.push({ date, weekday: text(entry.weekday) ?? '', label: text(entry.label) ?? date, slots })
  }

  return days
}

export function normalisePage(data: unknown): BookingPageData {
  if (!isObject(data)) throw new BookingError(BOOKING_FAULT_SENTENCE, 'fault', 200)

  const organisation: Loose = isObject(data.organisation) ? data.organisation : {}
  const contact: Loose = isObject(data.contact) ? data.contact : {}
  const office: Loose = isObject(data.office) ? data.office : {}
  const minutes = whole(data.minutes)

  return {
    organisation: { name: text(organisation.name) ?? '', logo_url: logoSource(organisation.logo_url) },
    contact: { first_name: text(contact.first_name) },
    minutes: minutes && minutes > 0 ? minutes : 15,
    timezone: text(data.timezone),
    timezone_label: text(data.timezone_label),
    office: { summary: text(office.summary), source: office.source === 'hr' || office.source === 'default' ? office.source : null },
    earliest_date: text(data.earliest_date),
    days: normaliseDays(data.days),
    booking: normaliseBooking(data.booking),
  }
}

/** The address of one call of the booking API. The token is a path segment: it is encoded, so nothing in it can change the path. */
function addressOf(token: string, suffix = ''): string {
  return `${resolveApiBaseUrl()}/gtm/booking/${encodeURIComponent(token)}${suffix}`
}

async function call(token: string, method: 'GET' | 'POST', suffix: string, body?: Record<string, unknown>): Promise<unknown> {
  // an empty token is a link that cannot work: nothing is asked of the server
  if (token.trim() === '') throw new BookingError(BOOKING_INVALID_SENTENCE, 'invalid', 404, undefined, 'link_invalid')

  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body) headers['Content-Type'] = 'application/json'

  let response: Response

  try {
    response = await fetch(addressOf(token, suffix), {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
  } catch {
    throw new BookingError(BOOKING_OFFLINE_SENTENCE, 'network', 0)
  }

  let payload: unknown = null
  try {
    payload = await response.json()
  } catch {
    payload = null
  }

  const code = isObject(payload) ? (text(payload.code) ?? undefined) : undefined

  if (response.ok) {
    if (!isObject(payload) || payload.success === false) throw new BookingError(BOOKING_FAULT_SENTENCE, 'fault', response.status, undefined, code)
    return payload.data
  }

  if (response.status === 404 || code === 'link_invalid') throw new BookingError(BOOKING_INVALID_SENTENCE, 'invalid', response.status, undefined, 'link_invalid')

  if (response.status === 429) {
    const minutes = waitFrom(payload, response.headers.get('Retry-After'))
    throw new BookingError(rateLimitSentence(minutes), 'wait', 429, minutes, code)
  }

  if (response.status === 409 || code === 'slot_taken') throw new BookingError(BOOKING_TAKEN_SENTENCE, 'taken', response.status, undefined, code)
  if (response.status === 422 && (code === undefined || code === 'slot_unavailable')) throw new BookingError(BOOKING_UNAVAILABLE_SENTENCE, 'unavailable', 422, undefined, code)

  throw new BookingError(BOOKING_FAULT_SENTENCE, 'fault', response.status, undefined, code)
}

export const bookingApi = {
  /** The page: who is asking, which days and times are free, and the call this person already has. */
  async load(token: string): Promise<BookingPageData> {
    return normalisePage(await call(token, 'GET', ''))
  },

  /** Books one time. `start` is exactly the `start` of a slot the server offered. A person who books again replaces their earlier call. */
  async book(token: string, start: string, note: string): Promise<BookedAnswer> {
    const trimmed = note.trim().slice(0, BOOKING_NOTE_MAX)
    const data = await call(token, 'POST', '/book', trimmed === '' ? { start } : { start, note: trimmed })
    const booking = isObject(data) ? normaliseBooking(data.booking) : null
    if (!booking) throw new BookingError(BOOKING_FAULT_SENTENCE, 'fault', 201)

    return { booking, confirmation: isObject(data) && data.confirmation === 'sent' ? 'sent' : 'skipped' }
  },

  /** Cancels the person's call. A link with nothing to cancel answers `invalid`, like any link that does not work. */
  async cancel(token: string): Promise<void> {
    await call(token, 'POST', '/cancel')
  },

  /** Where the person's calendar file is. A plain link (the browser opens it), so it is only an address. */
  calendarUrl(token: string): string {
    return addressOf(token, '/calendar.ics')
  },
}

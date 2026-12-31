import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { resolveApiBaseUrl } from './api-config'
import {
  BOOKING_FAULT_SENTENCE,
  BOOKING_INVALID_SENTENCE,
  BOOKING_OFFLINE_SENTENCE,
  BOOKING_TAKEN_SENTENCE,
  BOOKING_UNAVAILABLE_SENTENCE,
  BookingError,
  bookingApi,
  normalisePage,
} from './booking-api'

/**
 * The public client of the "Book a call" page. `fetch` is MOCKED: these tests prove what the page sends and what it makes of each answer, never that the real server agrees
 * (the contract: hp_erp docs/agentic-crm/briefs/OUTREACH-BOOKING-CONTRACT.md section 3).
 */

const TOKEN = 'abc.DEF-123_xyz'

const record = (over: Record<string, unknown> = {}) => ({
  id: 12,
  status: 'booked',
  starts_at: '2027-01-05T10:15:00+05:30',
  ends_at: '2027-01-05T10:30:00+05:30',
  label: 'Tuesday 5 January 2027, 10:15 to 10:30 (IST)',
  ...over,
})

const pageData = (over: Record<string, unknown> = {}) => ({
  organisation: { name: 'Scholar Clone Pvt. Ltd.', logo_url: 'https://cdn.example.test/logo.jpg' },
  contact: { first_name: 'Meera' },
  minutes: 15,
  timezone: 'Asia/Kolkata',
  timezone_label: 'IST (UTC+05:30)',
  office: { summary: 'Monday to Saturday, 10:00 to 19:00', source: 'hr' },
  earliest_date: '2027-01-04',
  days: [
    {
      date: '2027-01-04',
      weekday: 'Monday',
      label: 'Mon 4 Jan',
      slots: [
        { start: '2027-01-04T10:00:00+05:30', label: '10:00' },
        { start: '2027-01-04T10:15:00+05:30', label: '10:15' },
      ],
    },
  ],
  booking: null,
  ...over,
})

const envelope = (data: unknown, status = 200, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify({ success: status < 400, message: 'ok', code: null, data, ...extra }), { status, headers: { 'Content-Type': 'application/json', ...headers } })

const failure = (status: number, code: string | null, message = 'No.', headers: Record<string, string> = {}) => envelope(null, status, { message, code }, headers)

interface Seen {
  url: string
  init: RequestInit
}

function answer(...responses: Array<Response | Error>) {
  const seen: Seen[] = []
  mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    seen.push({ url: String(url), init })
    const next = responses.shift() ?? new Error('unexpected extra call')
    if (next instanceof Error) throw next
    return next
  })

  return seen
}

const headersOf = (seen: Seen) => Object.fromEntries(Object.entries((seen.init.headers ?? {}) as Record<string, string>).map(([key, value]) => [key.toLowerCase(), value]))

async function kindOf(run: () => Promise<unknown>): Promise<BookingError> {
  try {
    await run()
  } catch (error) {
    assert.ok(error instanceof BookingError, `a BookingError, got ${String(error)}`)
    return error
  }
  assert.fail('expected a BookingError')
}

afterEach(() => mock.restoreAll())

describe('what the page says to the server', () => {
  it('asks for the page with the token in the PATH, and nothing that could identify an employee', async () => {
    const seen = answer(envelope(pageData()))
    await bookingApi.load(TOKEN)

    assert.equal(seen.length, 1)
    assert.equal(seen[0].url, `${resolveApiBaseUrl()}/gtm/booking/${TOKEN}`)
    assert.equal(seen[0].init.method, 'GET')
    assert.equal(seen[0].init.credentials, 'omit', 'no cookie is sent')
    assert.equal(seen[0].init.referrerPolicy, 'no-referrer')
    assert.equal(seen[0].init.cache, 'no-store')

    const headers = headersOf(seen[0])
    assert.equal(headers.authorization, undefined, 'no Authorization header')
    assert.equal(headers.cookie, undefined)
    assert.equal(headers['x-token'], undefined)
    assert.deepEqual(Object.keys(headers), ['accept'])
    assert.equal(seen[0].init.body, undefined)
  })

  it('encodes the token, so nothing in it can change the path', async () => {
    const seen = answer(envelope(pageData()))
    await bookingApi.load('a b/c?d#e')

    assert.ok(seen[0].url.endsWith('/gtm/booking/a%20b%2Fc%3Fd%23e'), seen[0].url)
  })

  it('books with the slot\'s own start and the note, trimmed, and nothing else', async () => {
    const seen = answer(envelope({ booking: record(), confirmation: 'sent' }, 201))
    const booked = await bookingApi.book(TOKEN, '2027-01-05T10:15:00+05:30', '  Please call after the exam week.  ')

    assert.equal(seen[0].url, `${resolveApiBaseUrl()}/gtm/booking/${TOKEN}/book`)
    assert.equal(seen[0].init.method, 'POST')
    assert.equal(headersOf(seen[0])['content-type'], 'application/json')
    assert.equal(headersOf(seen[0]).authorization, undefined)
    assert.deepEqual(JSON.parse(String(seen[0].init.body)), { start: '2027-01-05T10:15:00+05:30', note: 'Please call after the exam week.' })
    assert.equal(booked.confirmation, 'sent')
    assert.equal(booked.booking.label, 'Tuesday 5 January 2027, 10:15 to 10:30 (IST)')
  })

  it('sends no note at all when none was typed, and never more than 500 characters', async () => {
    const seen = answer(envelope({ booking: record(), confirmation: 'sent' }, 201), envelope({ booking: record(), confirmation: 'sent' }, 201))
    await bookingApi.book(TOKEN, '2027-01-05T10:15:00+05:30', '   ')
    await bookingApi.book(TOKEN, '2027-01-05T10:15:00+05:30', 'x'.repeat(900))

    assert.deepEqual(JSON.parse(String(seen[0].init.body)), { start: '2027-01-05T10:15:00+05:30' })
    assert.equal(JSON.parse(String(seen[1].init.body)).note.length, 500)
  })

  it('cancels with a POST and no body, and links the calendar file as a plain address', async () => {
    const seen = answer(envelope({ booking: null }))
    await bookingApi.cancel(TOKEN)

    assert.equal(seen[0].url, `${resolveApiBaseUrl()}/gtm/booking/${TOKEN}/cancel`)
    assert.equal(seen[0].init.method, 'POST')
    assert.equal(seen[0].init.body, undefined)
    assert.equal(bookingApi.calendarUrl(TOKEN), `${resolveApiBaseUrl()}/gtm/booking/${TOKEN}/calendar.ics`)
  })

  it('asks nothing of the server for an empty token', async () => {
    const seen = answer()
    const error = await kindOf(() => bookingApi.load('  '))

    assert.equal(error.kind, 'invalid')
    assert.equal(seen.length, 0)
  })
})

describe('what the page makes of each answer', () => {
  it('reads a booking as "booked" only when it says so, and reads `confirmation` as sent or skipped', async () => {
    answer(envelope({ booking: record(), confirmation: 'skipped' }, 201), envelope({ booking: record(), confirmation: 'nonsense' }, 201), envelope({ confirmation: 'sent' }, 201))

    assert.equal((await bookingApi.book(TOKEN, 's', '')).confirmation, 'skipped')
    assert.equal((await bookingApi.book(TOKEN, 's', '')).confirmation, 'skipped', 'only the word "sent" is called sent')
    assert.equal((await kindOf(() => bookingApi.book(TOKEN, 's', ''))).kind, 'fault', 'a booking with no call in it is a fault')
  })

  it('every link that does not work is the same answer: 404, whatever its message', async () => {
    answer(failure(404, 'link_invalid', 'Person 172 is unsubscribed.'), failure(404, null, 'Not Found'), failure(404, 'link_invalid'))

    for (const run of [() => bookingApi.load(TOKEN), () => bookingApi.cancel(TOKEN), () => bookingApi.book(TOKEN, 's', '')]) {
      const error = await kindOf(run)
      assert.equal(error.kind, 'invalid')
      assert.equal(error.message, BOOKING_INVALID_SENTENCE, 'the server\'s own detail never reaches the page')
    }
  })

  it('tells a time that was just taken (409) from one that was never offered (422)', async () => {
    answer(failure(409, 'slot_taken'), failure(422, 'slot_unavailable'))

    const taken = await kindOf(() => bookingApi.book(TOKEN, 's', ''))
    assert.equal(taken.kind, 'taken')
    assert.equal(taken.message, BOOKING_TAKEN_SENTENCE)

    const unavailable = await kindOf(() => bookingApi.book(TOKEN, 's', ''))
    assert.equal(unavailable.kind, 'unavailable')
    assert.equal(unavailable.message, BOOKING_UNAVAILABLE_SENTENCE)
  })

  it('says how long to wait after too many tries, from Retry-After or from the server\'s own words', async () => {
    answer(failure(429, 'rate_limited', 'Too Many Attempts.', { 'Retry-After': '120' }), failure(429, 'rate_limited', 'Please try again in 3 minutes.'), failure(429, 'rate_limited'))

    const first = await kindOf(() => bookingApi.load(TOKEN))
    assert.equal(first.kind, 'wait')
    assert.equal(first.waitMinutes, 2)
    assert.equal(first.message, 'You have tried this too many times. Please try again in 2 minutes.')

    assert.equal((await kindOf(() => bookingApi.load(TOKEN))).waitMinutes, 3)

    const last = await kindOf(() => bookingApi.load(TOKEN))
    assert.equal(last.waitMinutes, 1)
    assert.match(last.message, /in 1 minute\.$/)
  })

  it('says so when there is no connection, and is calm about everything else', async () => {
    answer(new TypeError('Failed to fetch'), failure(500, null, 'SQLSTATE[HY000] secret detail'), envelope(null, 200, { success: false }), new Response('<html>bad gateway</html>', { status: 502 }))

    const offline = await kindOf(() => bookingApi.load(TOKEN))
    assert.equal(offline.kind, 'network')
    assert.equal(offline.message, BOOKING_OFFLINE_SENTENCE)

    for (let attempt = 0; attempt < 3; attempt++) {
      const fault = await kindOf(() => bookingApi.load(TOKEN))
      assert.equal(fault.kind, 'fault')
      assert.equal(fault.message, BOOKING_FAULT_SENTENCE, 'no server detail is shown to a visitor')
    }
  })
})

describe('the page the server sends is read defensively', () => {
  it('reads every field of the contract', () => {
    const page = normalisePage(pageData({ booking: record() }))

    assert.deepEqual(page.organisation, { name: 'Scholar Clone Pvt. Ltd.', logo_url: 'https://cdn.example.test/logo.jpg' })
    assert.equal(page.contact.first_name, 'Meera')
    assert.equal(page.minutes, 15)
    assert.equal(page.timezone_label, 'IST (UTC+05:30)')
    assert.deepEqual(page.office, { summary: 'Monday to Saturday, 10:00 to 19:00', source: 'hr' })
    assert.equal(page.earliest_date, '2027-01-04')
    assert.equal(page.days.length, 1)
    assert.equal(page.days[0].slots[1].start, '2027-01-04T10:15:00+05:30')
    assert.equal(page.booking?.id, 12)
  })

  it('drops a day with nothing free, a call that is cancelled, and a logo that is not a web address', () => {
    const page = normalisePage(
      pageData({
        organisation: { name: 'Green Valley School', logo_url: 'javascript:alert(1)' },
        days: [{ date: '2027-01-04', weekday: 'Monday', label: 'Mon 4 Jan', slots: [] }, { date: 'soon', slots: [{ start: 'x', label: 'x' }] }],
        booking: record({ status: 'cancelled' }),
      }),
    )

    assert.equal(page.organisation.logo_url, null)
    assert.deepEqual(page.days, [])
    assert.equal(page.booking, null)
  })

  it("takes the organisation's logo as the server sent it: a web address, or a PNG / JPEG / GIF picture embedded in the answer", () => {
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
    const jpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA='
    const gif = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
    const logo = (value: unknown) => normalisePage(pageData({ organisation: { name: 'Scholar Clone Pvt. Ltd.', logo_url: value } })).organisation.logo_url

    assert.equal(logo('https://cdn.example.test/logo.jpg'), 'https://cdn.example.test/logo.jpg')
    assert.equal(logo('http://intranet.example.test/logo.png'), 'http://intranet.example.test/logo.png')
    for (const embedded of [png, jpeg, gif]) assert.equal(logo(embedded), embedded, 'an embedded picture reaches <img src> untouched')
    assert.equal(logo(`  ${png}  `), png, 'only the spaces around it go')

    for (const refused of ['javascript:alert(1)', 'data:text/html;base64,PHNjcmlwdD4=', 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', 'data:image/png,not-base64', 'ftp://x.test/logo.png', '//cdn.example.test/logo.png', '', '   ', null, 12]) {
      assert.equal(logo(refused), null, String(refused))
    }
  })

  it("keeps the organisation's name exactly as sent, and an empty name stays empty", () => {
    assert.equal(normalisePage(pageData({ organisation: { name: '  Green Valley School  ', logo_url: null } })).organisation.name, 'Green Valley School')
    assert.equal(normalisePage(pageData({ organisation: { name: '', logo_url: null } })).organisation.name, '')
    assert.equal(normalisePage(pageData({ organisation: {} })).organisation.name, '')
  })

  it('fills in what a thin answer leaves out', () => {
    const page = normalisePage({ days: [{ date: '2027-01-04', slots: [{ start: '2027-01-04T10:15:00+05:30' }] }] })

    assert.equal(page.organisation.name, '')
    assert.equal(page.contact.first_name, null)
    assert.equal(page.minutes, 15)
    assert.equal(page.office.source, null)
    assert.equal(page.days[0].slots[0].label, '10:15', 'the time is read from the start itself')
    assert.equal(page.days[0].weekday, '')
    assert.equal(page.booking, null)
  })

  it('treats an answer that is not an object as a fault', () => {
    for (const bad of [null, 'text', 12, ['x']]) {
      assert.throws(() => normalisePage(bad), (error: unknown) => error instanceof BookingError && error.kind === 'fault')
    }
  })
})

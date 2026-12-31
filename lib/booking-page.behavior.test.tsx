import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from './scaffolds/dom-test-kit'
import { BOOKING_FAULT_SENTENCE, BookingError, type BookingPageData, type BookingRecord } from './booking-api'

/**
 * The public "Book a call" page, rendered for real in a fake browser. The API client is MOCKED: these tests prove what the page shows and sends, never that the server agrees.
 */

const slot = (date: string, time: string) => ({ start: `${date}T${time}:00+05:30`, label: time })

const record = (over: Partial<BookingRecord> = {}): BookingRecord => ({
  id: 12,
  status: 'booked',
  starts_at: '2027-01-05T10:15:00+05:30',
  ends_at: '2027-01-05T10:30:00+05:30',
  label: 'Tuesday 5 January 2027, 10:15 to 10:30 (IST)',
  ...over,
})

const pageData = (over: Partial<BookingPageData> = {}): BookingPageData => ({
  organisation: { name: 'Scholar Clone Pvt. Ltd.', logo_url: null },
  contact: { first_name: 'Meera' },
  minutes: 15,
  timezone: 'Asia/Kolkata',
  timezone_label: 'IST (UTC+05:30)',
  office: { summary: 'Monday to Saturday, 10:00 to 19:00', source: 'hr' },
  earliest_date: '2027-01-04',
  days: [
    { date: '2027-01-04', weekday: 'Monday', label: 'Mon 4 Jan', slots: ['10:00', '10:15', '10:30'].map((time) => slot('2027-01-04', time)) },
    { date: '2027-01-05', weekday: 'Tuesday', label: 'Tue 5 Jan', slots: ['10:15', '10:30'].map((time) => slot('2027-01-05', time)) },
  ],
  booking: null,
  ...over,
})

type K = Awaited<ReturnType<typeof kit>>

async function mount(options: { load?: () => Promise<BookingPageData>; book?: (token: string, start: string, note: string) => Promise<unknown>; cancel?: () => Promise<void> } = {}) {
  const k = await kit()
  const { bookingApi } = await import('./booking-api')
  const { BookingPage } = await import('@/components/domain/booking/booking-page')

  const calls = { load: 0, book: [] as Array<{ token: string; start: string; note: string }>, cancel: 0 }
  mock.method(bookingApi, 'load', async () => {
    calls.load++
    return (options.load ?? (async () => pageData()))()
  })
  mock.method(bookingApi, 'book', async (token: string, start: string, note: string) => {
    calls.book.push({ token, start, note })
    return (options.book ?? (async () => ({ booking: record(), confirmation: 'sent' })))(token, start, note)
  })
  mock.method(bookingApi, 'cancel', async () => {
    calls.cancel++
    return (options.cancel ?? (async () => undefined))()
  })

  await k.render(k.h(BookingPage, { token: 'tok.en' }))
  await k.tick(10)

  return { k, calls }
}

const button = (k: K, text: string) => k.withText(text) as HTMLButtonElement
const buttonStarting = (k: K, text: string) => k.all('button').find((el) => (el.textContent ?? '').trim().startsWith(text)) as HTMLButtonElement | undefined
const type = async (k: K, selector: string, value: string) => {
  const el = k.one(selector) as HTMLTextAreaElement
  await k.act(async () => {
    Object.getOwnPropertyDescriptor(k.w.HTMLTextAreaElement.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new k.w.Event('input', { bubbles: true }))
  })
}

describe('the picker', () => {
  afterEach(async () => {
    mock.restoreAll()
    await disposeAll()
  })

  it('greets by name, says which clock the times are on, and opens on the first free day', async () => {
    const { k } = await mount()

    assert.equal(k.one('h1')?.textContent, 'Hi Meera, pick a time for a 15-minute call')
    assert.match(k.bodyText(), /Scholar Clone Pvt\. Ltd\./)
    assert.match(k.bodyText(), /Times are shown in IST \(UTC\+05:30\)\./)
    assert.match(k.bodyText(), /We take calls Monday to Saturday, 10:00 to 19:00\./)

    const monday = k.one('button[aria-label="Monday 4 Jan, 3 free times"]')!
    assert.equal(monday.getAttribute('aria-pressed'), 'true', 'the first day is open')
    assert.equal(k.one('button[aria-label="Tuesday 5 Jan, 2 free times"]')!.getAttribute('aria-pressed'), 'false')
    assert.ok(k.all('h2').some((el) => el.textContent === 'Times on Monday 4 Jan'), 'the times are headed with the open day')
    assert.deepEqual(k.all('section[aria-labelledby] button').map((el) => el.textContent), ['10:00', '10:15', '10:30'])
    assert.equal(buttonStarting(k, 'Book'), undefined, 'nothing to book until a time is chosen')
    assert.equal(k.one('textarea'), null)
  })

  it('shows only the times of the open day, and choosing another day clears the chosen time', async () => {
    const { k } = await mount()

    await k.click(button(k, '10:15'))
    assert.ok(buttonStarting(k, 'Book Monday 4 Jan, 10:15'))

    await k.click(k.one('button[aria-label="Tuesday 5 Jan, 2 free times"]')!)
    assert.deepEqual(k.all('section[aria-labelledby] button').map((el) => el.textContent), ['10:15', '10:30'])
    assert.equal(buttonStarting(k, 'Book'), undefined, 'the time belonged to the other day')
  })

  it('names the consequence on the button, marks the chosen time without colour alone, and announces it', async () => {
    const { k } = await mount()
    await k.click(button(k, '10:30'))

    const chosen = k.all('section[aria-labelledby] button').find((el) => el.textContent === '10:30')!
    assert.equal(chosen.getAttribute('aria-pressed'), 'true')
    assert.ok(chosen.querySelector('svg'), 'a check mark, not only a colour')
    assert.ok(buttonStarting(k, 'Book Monday 4 Jan, 10:30'))
    assert.match(k.one('[aria-live="polite"]')?.textContent ?? '', /Monday 4 Jan, 10:30 chosen/)
    assert.ok(k.one('textarea'), 'the note box appears with the time')
  })

  it('books the chosen time with the note, and shows the booked call with the confirmation sentence', async () => {
    const { k, calls } = await mount()
    await k.click(button(k, '10:15'))
    await type(k, 'textarea', 'Please call after the exam week')
    await k.click(buttonStarting(k, 'Book Monday 4 Jan, 10:15')!)
    await k.tick(10)

    assert.deepEqual(calls.book, [{ token: 'tok.en', start: '2027-01-04T10:15:00+05:30', note: 'Please call after the exam week' }])
    assert.equal(k.one('h1')?.textContent, 'Your call is booked')
    assert.match(k.bodyText(), /Tuesday 5 January 2027, 10:15 to 10:30 \(IST\)/)
    assert.match(k.bodyText(), /A confirmation e-mail is on its way\./)
    assert.match(k.bodyText(), /A 15-minute call with Scholar Clone Pvt\. Ltd\.(?!\.)/, 'a name that ends in a full stop gets no second one')
    assert.match(k.bodyText(), /Your note: Please call after the exam week/)
    assert.equal(k.w.document.activeElement, k.one('h1'), 'focus moves to the success heading')
    assert.equal(k.one('textarea'), null)

    const calendar = k.one('a[download]') as HTMLAnchorElement
    assert.equal(calendar.textContent?.trim(), 'Add to calendar')
    assert.match(calendar.getAttribute('href') ?? '', /\/gtm\/booking\/tok\.en\/calendar\.ics$/)
    assert.ok(button(k, 'Change or cancel'))
  })

  it('says the call is booked but no e-mail went, when the server skipped it', async () => {
    const { k } = await mount({ book: async () => ({ booking: record(), confirmation: 'skipped' }) })
    await k.click(button(k, '10:15'))
    await k.click(buttonStarting(k, 'Book')!)
    await k.tick(10)

    assert.equal(k.one('h1')?.textContent, 'Your call is booked')
    assert.doesNotMatch(k.bodyText(), /on its way/)
    assert.match(k.bodyText(), /No confirmation e-mail was sent, so please keep this page\./)
  })

  it('when the time was just taken: fetches the days again, keeps the note, drops the time and says so calmly', async () => {
    let loads = 0
    const { k, calls } = await mount({
      load: async () => (++loads === 1 ? pageData() : pageData({ days: [{ date: '2027-01-04', weekday: 'Monday', label: 'Mon 4 Jan', slots: [slot('2027-01-04', '10:00'), slot('2027-01-04', '10:30')] }] })),
      book: async () => {
        throw new BookingError('That time was just taken. Here are the times that are still free.', 'taken', 409, undefined, 'slot_taken')
      },
    })
    await k.click(button(k, '10:15'))
    await type(k, 'textarea', 'Call after lunch')
    await k.click(buttonStarting(k, 'Book')!)
    await k.tick(10)

    assert.equal(calls.load, 2, 'the days were fetched again')
    assert.match(k.bodyText(), /That time was just taken\. Here are the times that are still free\./)
    assert.deepEqual(k.all('section[aria-labelledby] button').map((el) => el.textContent), ['10:00', '10:30'], '10:15 is gone')
    assert.equal(buttonStarting(k, 'Book'), undefined, 'the chosen time was dropped')
    assert.equal(k.one('h1')?.textContent, 'Hi Meera, pick a time for a 15-minute call', 'still the picker')

    await k.click(button(k, '10:30'))
    assert.equal((k.one('textarea') as HTMLTextAreaElement).value, 'Call after lunch', 'what the person typed is still there')
    assert.equal(k.all('[role="status"]').some((el) => /just taken/.test(el.textContent ?? '')), true)
  })

  it('when a limit or a fault stops the booking: says so by the button, keeps the choice and the note, and lets the person press it again', async () => {
    const { k, calls } = await mount({
      book: async () => {
        throw new BookingError('You have tried this too many times. Please try again in 2 minutes.', 'wait', 429, 2, 'rate_limited')
      },
    })
    await k.click(button(k, '10:15'))
    await type(k, 'textarea', 'Hello')
    await k.click(buttonStarting(k, 'Book')!)
    await k.tick(10)

    assert.equal(k.one('[role="alert"]')?.textContent, 'You have tried this too many times. Please try again in 2 minutes.')
    assert.ok(buttonStarting(k, 'Book Monday 4 Jan, 10:15'), 'the choice is kept')
    assert.equal(buttonStarting(k, 'Book Monday 4 Jan, 10:15')!.disabled, false)
    assert.equal((k.one('textarea') as HTMLTextAreaElement).value, 'Hello')

    await k.click(buttonStarting(k, 'Book')!)
    await k.tick(10)
    assert.equal(calls.book.length, 2)
  })

  it('stops the note at 500 characters and counts them', async () => {
    const { k } = await mount()
    await k.click(button(k, '10:15'))
    await type(k, 'textarea', 'x'.repeat(600))

    assert.equal((k.one('textarea') as HTMLTextAreaElement).value.length, 500)
    assert.match(k.bodyText(), /500 of 500/)
  })
})

describe('the states around the picker', () => {
  afterEach(async () => {
    mock.restoreAll()
    await disposeAll()
  })

  it('shows the shape of the page while it loads', async () => {
    const k = await kit()
    const { bookingApi } = await import('./booking-api')
    const { BookingPage } = await import('@/components/domain/booking/booking-page')
    mock.method(bookingApi, 'load', () => new Promise(() => undefined))
    await k.render(k.h(BookingPage, { token: 'tok' }))
    await k.tick(5)

    assert.ok(k.one('[aria-busy="true"]'))
    assert.match(k.bodyText(), /Loading the times/)
    assert.equal(k.one('h1'), null)
    assert.match(k.one('header')!.className, /\bbg-brand-navy\b/, 'the band is there while loading')
  })

  it('shows ONE calm card for a link that does not work, with no detail and nothing to press', async () => {
    const { k } = await mount({
      load: async () => {
        throw new BookingError('This link did not work, or it has ended. Please ask us for a new one.', 'invalid', 404, undefined, 'link_invalid')
      },
    })

    assert.equal(k.one('h1')?.textContent, 'We could not open this page')
    assert.match(k.bodyText(), /This link did not work, or it has ended\. Please ask us for a new one\./)
    assert.equal(k.all('button').length, 0)
    assert.doesNotMatch(k.bodyText(), /Scholar Clone/)
  })

  it('offers Retry when the server cannot be reached, and loads the page when it works the second time', async () => {
    let tries = 0
    const { k } = await mount({
      load: async () => {
        if (++tries === 1) throw new BookingError('We could not reach the server. Check your connection and try again.', 'network', 0)
        return pageData()
      },
    })

    assert.match(k.bodyText(), /We could not reach the server\. Check your connection and try again\./)
    await k.click(button(k, 'Retry'))
    await k.tick(10)

    assert.equal(k.one('h1')?.textContent, 'Hi Meera, pick a time for a 15-minute call')
  })

  it('says it plainly when no day has a free time, and shows no picker', async () => {
    const { k } = await mount({ load: async () => pageData({ days: [] }) })

    assert.match(k.bodyText(), /There are no free times in the next 14 days\. Please reply to our e-mail and we will find a time\./)
    assert.equal(k.one('textarea'), null)
    assert.equal(k.all('section[aria-labelledby] button').length, 0)
  })

  it("shows the organisation's logo on a white chip in the navy band, with its name in white beside it", async () => {
    const { k } = await mount({ load: async () => pageData({ organisation: { name: 'Scholar Clone Pvt. Ltd.', logo_url: 'https://cdn.example.test/logo.jpg' } }) })

    const band = k.one('header')!
    assert.match(band.className, /\bbg-brand-navy\b/, 'the flat navy band')
    assert.doesNotMatch(band.className, /gradient/)
    const logo = band.querySelector('img') as HTMLImageElement
    assert.equal(logo.getAttribute('src'), 'https://cdn.example.test/logo.jpg')
    assert.equal(logo.getAttribute('alt'), 'Scholar Clone Pvt. Ltd. logo')
    assert.equal(logo.getAttribute('referrerpolicy'), 'no-referrer')
    assert.match(logo.parentElement!.className, /\bbg-white\b/, 'a white chip, so any logo reads on navy')
    const name = band.querySelector('p')!
    assert.equal(name.textContent, 'Scholar Clone Pvt. Ltd.')
    assert.match(name.className, /\btext-white\b/)
  })

  it('puts a logo that the server embedded in the answer (a data: picture) straight into the image, untouched', async () => {
    const embedded = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
    const { k } = await mount({ load: async () => pageData({ organisation: { name: 'Green Valley School', logo_url: embedded } }) })

    assert.equal((k.one('header img') as HTMLImageElement).getAttribute('src'), embedded)
    assert.equal(k.one('header span[aria-hidden="true"]'), null, 'no initials while there is a logo')
  })

  it('stands in the initials, on a tile in the G2G blue, for a logo that does not load', async () => {
    const { k } = await mount({ load: async () => pageData({ organisation: { name: 'Scholar Clone Pvt. Ltd.', logo_url: 'https://cdn.example.test/logo.jpg' } }) })

    await k.act(async () => {
      ;(k.one('header img') as HTMLImageElement).dispatchEvent(new k.w.Event('error'))
    })
    assert.equal(k.one('img'), null)
    const tile = k.one('header span[aria-hidden="true"]')!
    assert.equal(tile.textContent, 'SC')
    assert.match(tile.className, /\bbg-primary\b/)
    assert.doesNotMatch(tile.className, /teal|emerald|green/)
    assert.equal(k.one('header p')?.textContent, 'Scholar Clone Pvt. Ltd.', 'the name stays')
  })

  it('shows the initials too when there is no logo at all', async () => {
    const { k } = await mount({ load: async () => pageData({ organisation: { name: 'Green Valley School', logo_url: null } }) })

    assert.equal(k.one('header img'), null)
    assert.equal(k.one('header span[aria-hidden="true"]')?.textContent, 'GV')
  })

  it('shows no name, and no tile, when the organisation has neither a name nor a logo: nothing is made up', async () => {
    const { k } = await mount({ load: async () => pageData({ organisation: { name: '', logo_url: null } }) })

    assert.equal(k.one('header p'), null)
    assert.equal(k.one('header img'), null)
    assert.equal(k.one('header span'), null)
    assert.equal(k.one('h1')?.textContent, 'Hi Meera, pick a time for a 15-minute call', 'the page still works')
  })

  it('shows the logo without a name when the name is empty', async () => {
    const { k } = await mount({ load: async () => pageData({ organisation: { name: '', logo_url: 'https://cdn.example.test/logo.jpg' } }) })

    assert.ok(k.one('header img'))
    assert.equal(k.one('header p'), null)
    assert.equal((k.one('header img') as HTMLImageElement).getAttribute('alt'), 'Logo')
  })

  it('has the same navy band in every state, and names nobody in the states that do not know who is asking', async () => {
    const invalid = await mount({
      load: async () => {
        throw new BookingError('x', 'invalid', 404, undefined, 'link_invalid')
      },
    })
    assert.match(invalid.k.one('header')!.className, /\bbg-brand-navy\b/)
    assert.equal(invalid.k.one('header')!.textContent, '')
    await disposeAll()
    mock.restoreAll()

    const booked = await mount({ load: async () => pageData({ booking: record() }) })
    assert.match(booked.k.one('header')!.className, /\bbg-brand-navy\b/)
    assert.equal(booked.k.one('header p')?.textContent, 'Scholar Clone Pvt. Ltd.')
  })

  it('is just the organisation\'s own name: no product brand anywhere on the page', async () => {
    const { k } = await mount()
    assert.doesNotMatch(k.bodyText(), /GapstoGrowth|Gaps to Growth|G2G|Triz/i)
  })
})

describe('a person who already has a call', () => {
  afterEach(async () => {
    mock.restoreAll()
    await disposeAll()
  })

  it('opens on the booked card, and does not claim an e-mail it cannot know about', async () => {
    const { k } = await mount({ load: async () => pageData({ booking: record() }) })

    assert.equal(k.one('h1')?.textContent, 'Your call is booked')
    assert.match(k.bodyText(), /Tuesday 5 January 2027, 10:15 to 10:30 \(IST\)/)
    assert.doesNotMatch(k.bodyText(), /on its way/)
    assert.match(k.bodyText(), /Keep this page, or the link in our e-mail/)
  })

  it('cancels in two presses: the first only asks, the second cancels, and the person is offered times again', async () => {
    let loads = 0
    const { k, calls } = await mount({ load: async () => (++loads === 1 ? pageData({ booking: record() }) : pageData({ booking: null })) })

    await k.click(button(k, 'Change or cancel'))
    assert.equal(calls.cancel, 0)
    await k.click(button(k, 'Cancel this call'))
    assert.equal(calls.cancel, 0, 'one press cancels nothing')
    assert.match(k.bodyText(), /Cancel your call on Tuesday 5 January 2027, 10:15 to 10:30 \(IST\)\?/)

    await k.click(button(k, 'Yes, cancel the call'))
    await k.tick(10)

    assert.equal(calls.cancel, 1)
    assert.equal(k.one('h1')?.textContent, 'Hi Meera, pick a time for a 15-minute call')
    assert.match(k.bodyText(), /Your call is cancelled\. You can pick another time whenever you like\./)
  })

  it('"Keep my call" cancels nothing and closes the question', async () => {
    const { k, calls } = await mount({ load: async () => pageData({ booking: record() }) })

    await k.click(button(k, 'Change or cancel'))
    await k.click(button(k, 'Cancel this call'))
    await k.click(button(k, 'Keep my call'))

    assert.equal(calls.cancel, 0)
    assert.equal(k.one('h1')?.textContent, 'Your call is booked')
    assert.equal(button(k, 'Change or cancel').getAttribute('aria-expanded'), 'false')
  })

  it('"Pick a different time" shows the picker with a way back, and booking there replaces the call', async () => {
    const { k, calls } = await mount({ load: async () => pageData({ booking: record() }), book: async () => ({ booking: record({ label: 'Monday 4 January 2027, 10:30 to 10:45 (IST)' }), confirmation: 'sent' }) })

    await k.click(button(k, 'Change or cancel'))
    await k.click(button(k, 'Pick a different time'))
    assert.equal(k.one('h1')?.textContent, 'Hi Meera, pick a time for a 15-minute call')
    assert.match(k.bodyText(), /You have a call on Tuesday 5 January 2027, 10:15 to 10:30 \(IST\)\. A new time replaces it\./)

    await k.click(button(k, '10:30'))
    await k.click(buttonStarting(k, 'Book')!)
    await k.tick(10)

    assert.equal(calls.book.length, 1)
    assert.equal(k.one('h1')?.textContent, 'Your call is booked')
    assert.match(k.bodyText(), /Monday 4 January 2027, 10:30 to 10:45 \(IST\)/)
  })

  it('"Keep my call" in the picker goes back to the booked card', async () => {
    const { k } = await mount({ load: async () => pageData({ booking: record() }) })

    await k.click(button(k, 'Change or cancel'))
    await k.click(button(k, 'Pick a different time'))
    await k.click(button(k, 'Keep my call'))

    assert.equal(k.one('h1')?.textContent, 'Your call is booked')
  })

  it('a failed cancel says so inside the question, and the call is still shown', async () => {
    const { k } = await mount({
      load: async () => pageData({ booking: record() }),
      cancel: async () => {
        throw new BookingError(BOOKING_FAULT_SENTENCE, 'fault', 500)
      },
    })

    await k.click(button(k, 'Change or cancel'))
    await k.click(button(k, 'Cancel this call'))
    await k.click(button(k, 'Yes, cancel the call'))
    await k.tick(10)

    assert.equal(k.one('[role="alert"]')?.textContent, BOOKING_FAULT_SENTENCE)
    assert.equal(k.one('h1')?.textContent, 'Your call is booked')
  })
})

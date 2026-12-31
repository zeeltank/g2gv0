import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { afterEach, describe, it } from 'node:test'
import { periodLabel, todayIn, visibleRange } from './outreach-calls-model'
import { cleanup, outreachKit } from './outreach-screen-kit'
import type { CallsData, CallsQuery, OutreachCall, OutreachCallsApi } from '../../services/signals/outreach-calls'

// The Calls view in a fake browser: the real components and the real FullCalendar, the calls API as a fake that records every question and every cancellation. The calendar's style
// sheet cannot be loaded by the test runner, so any .css that is required is answered with an empty module.
createRequire(import.meta.url).extensions['.css'] = (module: { exports: unknown }) => { module.exports = {} }

const OFFICE: CallsData['office'] = {
  summary: 'Monday to Saturday, 10:00 to 19:00', source: 'hr', timezone: 'Asia/Kolkata',
  business_hours: [{ days_of_week: [1, 2, 3, 4, 5, 6], start_time: '10:00', end_time: '19:00' }],
}

function call(overrides: Partial<OutreachCall> = {}): OutreachCall {
  return {
    id: 12, status: 'booked', starts_at: '2027-01-05T10:15:00+05:30', ends_at: '2027-01-05T10:30:00+05:30', minutes: 15, note: 'Please call after the exam week',
    contact: { id: 172, name: 'Meera Shah', email: 'meera@school.example', phone: '+91 98xxxxxx', company: 'Green Valley School' },
    confirmation: 'sent', confirmation_note: null, created_at: '2027-01-02T16:00:00+05:30', cancelled_at: null, cancelled_by: null, ...overrides,
  }
}

interface World {
  calls?: OutreachCall[]
  office?: Partial<CallsData['office']>
  /** Fails the n-th question (1 is the first) with this reason. */
  failAsk?: { at: number; reason: Error }
  failCancel?: Error
}

function fakeCalls(world: World = {}) {
  const asked: CallsQuery[] = []
  const cancelled: Array<{ id: number; reason: string | undefined }> = []
  const held = { calls: world.calls ?? [call()] }
  const service: OutreachCallsApi = {
    calls: async (query) => {
      asked.push(query)
      if (world.failAsk && asked.length === world.failAsk.at) throw world.failAsk.reason
      return { status: 1, data: { calls: held.calls, office: { ...OFFICE, ...world.office }, minutes: 15, earliest_date: '2027-01-04' } }
    },
    cancelCall: async (id, reason) => {
      cancelled.push({ id, reason })
      if (world.failCancel) throw world.failCancel
      const next = { ...held.calls.find((entry) => entry.id === id)!, status: 'cancelled' as const, cancelled_at: '2027-01-03T09:10:00+05:30', cancelled_by: 'staff' }
      held.calls = held.calls.map((entry) => (entry.id === id ? next : entry))
      return { status: 1, data: { call: next } }
    },
  }
  return { service, asked, cancelled, held }
}

async function open(world: World = {}, props: { initialDay?: string; refreshMs?: number } = {}) {
  const s = await outreachKit()
  const fake = fakeCalls(world)
  const { OutreachCalls } = await import('../../components/domain/signals/outreach/outreach-calls')
  await s.mount(s.k.h(OutreachCalls, { service: fake.service, initialDay: '2027-01-05', ...props }), 120)
  const chip = (id = 12) => s.k.one(`[data-outreach-call-id="${id}"]`)
  const chips = () => s.k.all('[data-outreach-call-id]')
  const panel = () => s.k.one('[data-call-panel]')
  const text = () => s.k.bodyText().replace(/\s+/g, ' ')
  const named = (label: string, within: ParentNode = s.k.w.document) => Array.from(within.querySelectorAll('button')).find((b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label) as HTMLButtonElement | undefined
  return { ...s, ...fake, chip, chips, panel, text, named }
}

describe('the Calls view: the calendar', () => {
  afterEach(cleanup)

  it('opens on the week of the day it is given, asks the server for exactly those days, and draws the call as a chip', async () => {
    const s = await open()
    assert.deepEqual(s.asked, [{ from: '2027-01-04', to: '2027-01-10' }])
    const chip = s.chip()
    assert.ok(chip, `the call is on the calendar: ${s.text().slice(0, 400)}`)
    assert.equal(chip.getAttribute('role'), 'button')
    assert.equal(chip.getAttribute('aria-label'), 'Meera Shah, Tuesday 5 January, 10:15 to 10:30')
    assert.match(chip.textContent ?? '', /10:15/)
    assert.match(chip.textContent ?? '', /Meera Shah/)
    assert.ok(s.k.one('[role="region"][aria-label="Calls calendar, 4 - 10 Jan 2027"]'), 'the calendar is named by its period')
    assert.equal(s.k.one('h2')?.textContent, '4 - 10 Jan 2027')
    // The column heads are the organisation's days, whatever zone the computer is in.
    assert.deepEqual(s.k.all('.fc-col-header-cell').map((el) => el.textContent), ['Mon4', 'Tue5', 'Wed6', 'Thu7', 'Fri8', 'Sat9', 'Sun10'])
  })

  it('draws the grid from the first office hour to the last, in 15-minute slots', async () => {
    const s = await open()
    const labels = s.k.all('.fc-timegrid-slot-label').map((el) => el.getAttribute('data-time'))
    assert.equal(labels[0], '10:00:00')
    assert.equal(labels[labels.length - 1], '18:45:00', 'the last slot is the one that ends at 19:00')
    assert.equal(labels.length, 36, '9 hours of 4 slots')
  })

  it('says in one quiet line when calls can be booked and where that is changed', async () => {
    const s = await open()
    const line = s.k.one('[data-calls-office]')!
    assert.equal(line.textContent?.replace(/\s+/g, ' ').trim(), 'Calls can be booked Monday to Saturday, 10:00 to 19:00, from tomorrow, in 15-minute slots. These hours come from HR. Change in HR')
    const link = line.querySelector('a')!
    assert.equal(link.textContent, 'Change in HR')
    assert.equal(link.getAttribute('href'), '/module/hrit-solutions/attendance-management/manage-employee-attendance?tab=shifts')
  })

  it('says plainly that HR has no office hours when the server fell back to its own', async () => {
    const s = await open({ office: { source: 'default', summary: 'Monday to Friday, 09:00 to 18:00', business_hours: [{ days_of_week: [1, 2, 3, 4, 5], start_time: '09:00', end_time: '18:00' }] } })
    const line = s.k.one('[data-calls-office]')!.textContent!.replace(/\s+/g, ' ')
    assert.match(line, /^Calls can be booked Monday to Friday, 09:00 to 18:00, from tomorrow, in 15-minute slots\./)
    assert.match(line, /No office hours are set in HR, so Monday to Friday, 09:00 to 18:00 is used\./)
    assert.doesNotMatch(line, /These hours come from HR/)
    assert.equal(s.k.all('.fc-timegrid-slot-label')[0].getAttribute('data-time'), '09:00:00')
  })

  it('hides cancelled calls until "Show cancelled" is turned on, and strikes them through when they show', async () => {
    const s = await open({ calls: [call(), call({ id: 13, status: 'cancelled', starts_at: '2027-01-05T11:00:00+05:30', ends_at: '2027-01-05T11:15:00+05:30', contact: { id: 9, name: 'Ravi Nair', email: null, phone: null, company: null } })] })
    assert.ok(s.chip(12))
    assert.equal(s.chip(13), null, 'the cancelled call is hidden')
    const toggle = s.k.one('input[role="switch"]') as HTMLInputElement
    assert.equal(toggle.checked, false)
    assert.match(s.text(), /Show cancelled\s*\(1\)/, 'the toggle says how many it would show')
    await s.press(toggle, 60)
    const shown = s.chip(13)
    assert.ok(shown, 'the cancelled call is shown')
    assert.match(shown.getAttribute('aria-label') ?? '', /cancelled$/)
    assert.ok(shown.querySelector('.line-through'), 'its words are struck through')
    assert.equal(shown.querySelector('.line-through') !== null && s.chip(12)!.querySelector('.line-through') === null, true, 'a booked call is not')
  })

  it('cannot be used to make a call: no chip is draggable and an empty slot is not a button', async () => {
    const s = await open()
    assert.equal(s.chip()!.classList.contains('fc-event-draggable'), false)
    assert.equal(s.k.all('.fc-event-draggable').length, 0)
    const slot = s.k.one('.fc-timegrid-col')!
    await s.k.click(slot)
    assert.equal(s.panel(), null, 'nothing opened')
    assert.deepEqual(s.cancelled, [])
  })

  it('moves between Month, Week and Day and asks the server for the days of each', async () => {
    const s = await open()
    await s.press(s.named('Month'), 80)
    assert.deepEqual(s.asked[s.asked.length - 1], { from: '2026-12-28', to: '2027-02-07' })
    assert.equal(s.k.one('h2')?.textContent, 'January 2027')
    assert.ok(s.k.one('.fc-dayGridMonth-view'), 'the month grid is on screen')
    assert.ok(s.chip(12), 'the call is on the month too')
    await s.press(s.named('Day'), 80)
    assert.deepEqual(s.asked[s.asked.length - 1], { from: '2027-01-05', to: '2027-01-05' })
    assert.equal(s.k.one('h2')?.textContent, 'Tuesday 5 January 2027')
    assert.ok(s.k.one('.fc-timeGridDay-view'))
    await s.press(s.named('Week'), 80)
    assert.deepEqual(s.asked[s.asked.length - 1], { from: '2027-01-04', to: '2027-01-10' })
  })

  it('steps to the next and the previous period, and Today comes back to the organisation\'s today', async () => {
    const s = await open()
    await s.press(s.named('Next week'), 80)
    assert.deepEqual(s.asked[s.asked.length - 1], { from: '2027-01-11', to: '2027-01-17' })
    assert.equal(s.k.one('h2')?.textContent, '11 - 17 Jan 2027')
    await s.press(s.named('Previous week'), 80)
    await s.press(s.named('Previous week'), 80)
    assert.deepEqual(s.asked[s.asked.length - 1], { from: '2026-12-28', to: '2027-01-03' })
    await s.press(s.named('Next week'), 80)
    await s.press(s.named('Today'), 80)
    // Today is the organisation's today: the zone the server named, not the computer's.
    const week = visibleRange('week', todayIn(new Date(), 'Asia/Kolkata'))
    assert.deepEqual(s.asked[s.asked.length - 1], week)
    assert.equal(s.k.one('h2')?.textContent, periodLabel('week', week.from))
  })

  it('says what will appear, and how to add the button, when nobody has booked yet', async () => {
    const s = await open({ calls: [] })
    const empty = s.k.one('[data-calls-empty]')!
    assert.match(empty.textContent!, /No calls yet\. When someone books from your e-mail, it appears here\./)
    assert.match(empty.textContent!, /To add the button, write Book a 15-minute call \| \{\{booking_link\}\} on its own line in a message\./)
    assert.ok(s.k.one('.fc'), 'the calendar is still drawn, with the office hours')
  })

  it('says so when every call of the period is cancelled and hidden', async () => {
    const s = await open({ calls: [call({ status: 'cancelled' })] })
    assert.match(s.k.one('[data-calls-empty]')!.textContent!, /No booked calls in this period\. 1 cancelled call is hidden/)
  })

  it('shows an error with Retry when the first read fails, and the calendar once it works', async () => {
    const s = await open({ failAsk: { at: 1, reason: new Error('The server had a problem.') } })
    assert.match(s.text(), /The calls could not be loaded/)
    assert.match(s.text(), /The server had a problem\./)
    assert.equal(s.chip(), null)
    await s.press(s.named('Retry'), 120)
    assert.ok(s.chip(), 'the call is on the calendar now')
    assert.equal(s.asked.length, 2)
  })

  it('asks again by itself while it is open, and keeps what it shows when an asking fails', async () => {
    const s = await open({ failAsk: { at: 2, reason: new Error('The server is busy.') } }, { refreshMs: 1100 })
    assert.equal(s.asked.length, 1)
    await s.settle(1500)
    assert.ok(s.asked.length >= 2, `it asked again: ${s.asked.length}`)
    assert.ok(s.chip(), 'the calendar stays when the refresh failed')
    const alert = s.k.all('[role="alert"]').find((el) => /The server is busy\./.test(el.textContent ?? ''))
    assert.ok(alert, 'and says so, quietly, with a way to try again')
    assert.ok(s.named('Retry', alert))
  })

  it('tells a screen reader what the period holds, in one polite line', async () => {
    const s = await open()
    const live = s.k.all('[role="status"][aria-live="polite"]').find((el) => /booked/.test(el.textContent ?? ''))
    assert.equal(live?.textContent, '1 call booked, in 4 - 10 Jan 2027.')
  })
})

describe('the Calls view: one call', () => {
  afterEach(cleanup)

  it('opens a panel with everything about the call when its chip is clicked', async () => {
    const s = await open()
    await s.press(s.chip(), 80)
    const panel = s.panel()!
    assert.ok(panel, 'the panel is open')
    const text = panel.textContent!.replace(/\s+/g, ' ')
    assert.match(text, /Booked/)
    assert.match(text, /Meera Shah/)
    assert.match(text, /Green Valley School/)
    assert.match(text, /Tuesday 5 January 2027, 10:15 to 10:30, India Standard Time \(UTC\+05:30\)/)
    assert.match(text, /\+91 98xxxxxx/)
    assert.match(text, /Please call after the exam week/)
    assert.match(text, /Confirmation e-mail sent/)
    assert.match(text, /2 January 2027, 16:00/)
    assert.match(text, /the person is told by e-mail/i)
    assert.equal(panel.querySelector('a[href="mailto:meera@school.example"]')?.textContent, 'meera@school.example')
    assert.ok(s.named('Cancel call', panel))
  })

  it('opens from the keyboard too, and the chip is a focusable button', async () => {
    const s = await open()
    const chip = s.chip()!
    assert.equal(chip.getAttribute('tabindex'), '0', 'it is in the tab order')
    await s.k.press('Enter', chip)
    await s.settle(80)
    assert.ok(s.panel(), 'Enter opened it')
  })

  it('says why the confirmation e-mail was not sent', async () => {
    const s = await open({ calls: [call({ confirmation: 'skipped', confirmation_note: 'The e-mail switch is off for this organisation.' })] })
    await s.press(s.chip(), 80)
    assert.match(s.panel()!.textContent!, /Not sent: The e-mail switch is off for this organisation/)
  })

  it('asks twice before it cancels, takes an optional reason, and sends nothing on the first click', async () => {
    const s = await open()
    await s.press(s.chip(), 80)
    await s.press(s.named('Cancel call', s.panel()!), 60)
    assert.deepEqual(s.cancelled, [], 'the first click only asks')
    assert.ok(s.k.one('[role="group"][aria-label="Cancel this call"]'), 'the question is on screen')
    const reason = s.field('Reason (optional)') ?? s.k.one('#call-cancel-reason') as HTMLTextAreaElement
    assert.equal(reason.getAttribute('maxlength'), '200')
    await s.press(s.named('Keep the call')!, 60)
    assert.deepEqual(s.cancelled, [], 'keeping the call sends nothing')
    assert.ok(s.named('Cancel call', s.panel()!), 'the button is back')
  })

  it('lets Escape close the question first and the panel second', async () => {
    const s = await open()
    await s.press(s.chip(), 80)
    await s.press(s.named('Cancel call', s.panel()!), 60)
    assert.ok(s.k.one('#call-cancel-reason'), 'the question is open')
    await s.k.press('Escape', s.k.one('#call-cancel-reason')!)
    await s.settle(60)
    assert.equal(s.k.one('#call-cancel-reason'), null, 'the question closed')
    assert.ok(s.panel(), 'the panel is still open')
    assert.deepEqual(s.cancelled, [])
    await s.k.press('Escape', s.panel()!)
    await s.settle(300)
    assert.equal(s.panel(), null, 'the second Escape closed the panel')
  })

  it('cancels the call with the reason, shows Cancelled in the panel and takes the call off the calendar', async () => {
    const s = await open()
    await s.press(s.chip(), 80)
    await s.press(s.named('Cancel call', s.panel()!), 60)
    await s.type(s.k.one('#call-cancel-reason'), '  The exam week moved.  ')
    await s.press(s.named('Yes, cancel this call')!, 100)
    assert.deepEqual(s.cancelled, [{ id: 12, reason: '  The exam week moved.  ' }], 'the server was asked once, with the reason')
    const panel = s.panel()!
    assert.equal(panel.querySelector('[data-call-status]')?.textContent, 'Cancelled')
    assert.match(panel.textContent!, /The call with Meera Shah was cancelled\./)
    assert.match(panel.textContent!, /Cancelled on 3 January 2027, 09:10, by your team\./)
    assert.match(panel.textContent!, /The person is told by e-mail and gets a new link to pick another time/)
    assert.equal(s.named('Cancel call', panel), undefined, 'there is nothing left to cancel')
    assert.equal(s.chip(), null, 'cancelled calls are hidden on the calendar')
    assert.ok(s.asked.length >= 2, 'the calendar was read again')
  })

  it('keeps the call on the calendar, struck through and named as cancelled, when cancelled calls are shown', async () => {
    const s = await open()
    await s.press(s.k.one('input[role="switch"]'), 40)
    await s.press(s.chip(), 80)
    await s.press(s.named('Cancel call', s.panel()!), 60)
    await s.press(s.named('Yes, cancel this call')!, 100)
    const chip = s.chip()!
    assert.ok(chip, 'the chip is still there')
    assert.equal(chip.getAttribute('aria-label'), 'Meera Shah, Tuesday 5 January, 10:15 to 10:30, cancelled')
    assert.ok(chip.querySelector('.line-through'))
  })

  it('shows the server\'s own sentence when the cancellation fails, and keeps the question open', async () => {
    const s = await open({ failCancel: new Error('This call was already cancelled.') })
    await s.press(s.chip(), 80)
    await s.press(s.named('Cancel call', s.panel()!), 60)
    await s.press(s.named('Yes, cancel this call')!, 100)
    assert.match(s.k.one('[data-call-failure]')!.textContent!, /This call was already cancelled\./)
    assert.ok(s.named('Yes, cancel this call'), 'it can be tried again')
    assert.equal(s.panel()!.querySelector('[data-call-status]')?.textContent, 'Booked')
    assert.ok(s.chip(), 'the call is still on the calendar')
  })

  it('gives focus back to the chip when the panel is closed', async () => {
    const s = await open()
    const chip = s.chip()!
    await s.press(chip, 80)
    assert.ok(s.panel())
    await s.k.press('Escape', s.panel()!)
    await s.settle(300)
    assert.equal(s.panel(), null, 'the panel closed')
    assert.equal(s.k.w.document.activeElement, s.chip(), 'focus is on the chip again')
  })
})

describe('the Calls view: the Outreach page', () => {
  afterEach(cleanup)

  it('is the fourth tab: opened by ?view=calls, built only then, with no header button', async () => {
    const s = await outreachKit({ search: 'view=calls' })
    const fake = fakeCalls()
    const { OutreachPage } = await import('../../components/domain/signals/outreach/outreach-page')
    await s.mount(s.k.h(OutreachPage, { service: s.service, callsService: fake.service, messages: s.k.h('p', null, 'queue'), messageDeps: s.messageDeps }), 200)
    const tabs = s.k.all('[role="tablist"][aria-label="Outreach sections"] [role="tab"]')
    assert.deepEqual(tabs.map((t) => t.textContent), ['Companies', 'All people', 'Messages', 'Calls'])
    assert.deepEqual(tabs.filter((t) => t.getAttribute('aria-selected') === 'true').map((t) => t.textContent), ['Calls'])
    assert.equal(s.calls.companies.length, 0, 'the companies were not read')
    assert.equal(fake.asked.length, 1, 'the calls were read once')
    assert.ok(s.k.one('[data-outreach-calls]'))
    assert.equal(s.k.all('button').filter((b) => ['Add company', 'Import list', 'Add person'].includes(b.textContent?.trim() ?? '')).length, 0)
  })

  it('does not read the calls while another tab is open', async () => {
    const s = await outreachKit()
    const fake = fakeCalls()
    const { OutreachPage } = await import('../../components/domain/signals/outreach/outreach-page')
    await s.mount(s.k.h(OutreachPage, { service: s.service, callsService: fake.service, messages: s.k.h('p', null, 'queue'), messageDeps: s.messageDeps }), 80)
    assert.equal(fake.asked.length, 0)
    const tab = s.k.all('[role="tab"]').find((t) => t.textContent === 'Calls')!
    await s.press(tab, 200)
    assert.equal(s.router.lastSearch(), 'view=calls')
    assert.equal(fake.asked.length, 1)
  })
})

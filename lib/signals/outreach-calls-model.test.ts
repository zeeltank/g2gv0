import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  BOOKING_LINE, addDays, addMonths, businessHoursInput, callWindow, callerName, callsInRange, cancelledByWords, cancelledWords, chipAriaLabel, chipTooltip, confirmationWords, dateToDay, hasBookingButton,
  happenedAt, longDay, normaliseCalls, nowOnWall, officeSentence, periodAnnouncement, periodLabel, shownCalls, slotRange, stepAnchor, toCalendarEvent, toCalendarEvents, todayIn, visibleRange,
  wallClock, wallClockOf, weekStart, whenSentence, withBookingButton, zoneLabel, type CallEventProps,
} from './outreach-calls-model'
import type { OutreachCall } from '../../services/signals/outreach-calls'

/** The words and rules of the Calls view of the Outreach tab, with no browser. Every time here is read in the organisation's time zone, so none of these depend on the computer's own. */

const KOLKATA = 'Asia/Kolkata'

function call(overrides: Partial<OutreachCall> = {}): OutreachCall {
  return {
    id: 12, status: 'booked', starts_at: '2027-01-05T10:15:00+05:30', ends_at: '2027-01-05T10:30:00+05:30', minutes: 15, note: 'Please call after the exam week',
    contact: { id: 172, name: 'Meera Shah', email: 'meera@school.example', phone: '+91 98xxxxxx', company: 'Green Valley School' },
    confirmation: 'sent', confirmation_note: null, created_at: '2027-01-02T16:00:00+05:30', cancelled_at: null, cancelled_by: null, ...overrides,
  }
}

describe('days and the periods on screen', () => {
  it('does day arithmetic on the calendar, never slipping a day', () => {
    assert.equal(addDays('2027-01-31', 1), '2027-02-01')
    assert.equal(addDays('2027-03-01', -1), '2027-02-28')
    assert.equal(addDays('2027-12-31', 1), '2028-01-01')
    assert.equal(addMonths('2027-01-31', 1), '2027-02-28', 'a month that is shorter keeps its last day')
    assert.equal(addMonths('2027-03-31', -1), '2027-02-28')
    assert.equal(addMonths('2027-12-15', 1), '2028-01-15')
    assert.equal(dateToDay(new Date(Date.UTC(2027, 0, 5))), '2027-01-05')
  })

  it('starts the week on Monday', () => {
    assert.equal(weekStart('2027-01-05'), '2027-01-04', 'Tuesday 5 January 2027: the Monday before')
    assert.equal(weekStart('2027-01-04'), '2027-01-04')
    assert.equal(weekStart('2027-01-10'), '2027-01-04', 'a Sunday belongs to the week that began on the Monday before it')
    assert.equal(weekStart('2027-01-01'), '2026-12-28')
  })

  it('asks for exactly the days on screen: a day, Monday to Sunday, or the six weeks of the month grid', () => {
    assert.deepEqual(visibleRange('day', '2027-01-05'), { from: '2027-01-05', to: '2027-01-05' })
    assert.deepEqual(visibleRange('week', '2027-01-05'), { from: '2027-01-04', to: '2027-01-10' })
    // January 2027 begins on a Friday, so its grid begins on Monday 28 December and runs 42 days.
    assert.deepEqual(visibleRange('month', '2027-01-20'), { from: '2026-12-28', to: '2027-02-07' })
    assert.deepEqual(visibleRange('month', '2027-02-01'), { from: '2027-02-01', to: '2027-03-14' })
  })

  it('names the period in words', () => {
    assert.equal(periodLabel('month', '2027-01-20'), 'January 2027')
    assert.equal(periodLabel('week', '2027-01-05'), '4 - 10 Jan 2027')
    assert.equal(periodLabel('week', '2027-01-30'), '25 - 31 Jan 2027')
    assert.equal(periodLabel('week', '2027-02-02'), '1 - 7 Feb 2027')
    assert.equal(periodLabel('week', '2027-01-29'), '25 - 31 Jan 2027')
    assert.equal(periodLabel('week', '2027-01-01'), '28 Dec 2026 - 3 Jan 2027')
    assert.equal(periodLabel('day', '2027-01-05'), 'Tuesday 5 January 2027')
    assert.equal(longDay('2027-01-05'), 'Tuesday 5 January 2027')
  })

  it('steps by a month, a week or a day', () => {
    assert.equal(stepAnchor('month', '2027-01-31', 1), '2027-02-28')
    assert.equal(stepAnchor('week', '2027-01-05', 1), '2027-01-12')
    assert.equal(stepAnchor('week', '2027-01-05', -1), '2026-12-29')
    assert.equal(stepAnchor('day', '2027-01-05', 1), '2027-01-06')
    assert.equal(stepAnchor('day', '2027-01-01', -1), '2026-12-31')
  })
})

describe("the organisation's clock", () => {
  it('reads an instant in the organisation\'s zone, whatever zone the server wrote it in', () => {
    assert.equal(wallClockOf('2027-01-05T10:15:00+05:30', KOLKATA), '2027-01-05T10:15:00')
    assert.equal(wallClockOf('2027-01-05T04:45:00Z', KOLKATA), '2027-01-05T10:15:00', 'a UTC time is converted')
    assert.equal(wallClockOf('2027-01-05T10:15:00+05:30', 'America/New_York'), '2027-01-04T23:45:00', 'and so is another zone, across midnight')
    assert.equal(wallClockOf('2027-01-05T00:00:00+05:30', KOLKATA), '2027-01-05T00:00:00', 'midnight is 00, not 24')
  })

  it('keeps the digits the server wrote when the zone is not known, and gives nothing for something that is not a time', () => {
    assert.equal(wallClockOf('2027-01-05T10:15:00+05:30', ''), '2027-01-05T10:15:00')
    assert.equal(wallClockOf('2027-01-05T10:15:00+05:30', 'Not/AZone'), '2027-01-05T10:15:00')
    assert.equal(wallClockOf('2027-01-05 10:15', null), '2027-01-05T10:15:00')
    assert.equal(wallClockOf('soon', KOLKATA), null)
    assert.equal(wallClockOf(null, KOLKATA), null)
  })

  it("says which day it is for the organisation, which is not always the day it is for the computer", () => {
    const instant = new Date('2027-01-04T20:00:00Z') // 01:30 on 5 January in Kolkata, 15:00 on 4 January in New York
    assert.equal(todayIn(instant, KOLKATA), '2027-01-05')
    assert.equal(todayIn(instant, 'America/New_York'), '2027-01-04')
    assert.equal(wallClock(instant, KOLKATA), '2027-01-05T01:30:00')
  })

  it('gives the grid the organisation\'s clock as a UTC date', () => {
    assert.equal(nowOnWall(new Date('2027-01-04T20:00:00Z'), KOLKATA).toISOString(), '2027-01-05T01:30:00.000Z')
  })

  it('writes the zone in words and as an offset', () => {
    assert.equal(zoneLabel(new Date('2027-01-05T04:45:00Z'), KOLKATA), 'India Standard Time (UTC+05:30)')
    assert.equal(zoneLabel(new Date('2027-01-05T04:45:00Z'), 'UTC'), 'Coordinated Universal Time (UTC)')
    assert.equal(zoneLabel(new Date('2027-01-05T04:45:00Z'), null), '')
  })
})

describe('a call as a chip and as an event', () => {
  it('names the person, falling back to the e-mail and then to a plain sentence', () => {
    assert.equal(callerName(call()), 'Meera Shah')
    assert.equal(callerName(call({ contact: { id: 1, name: '  ', email: 'm@x.example', phone: null, company: null } })), 'm@x.example')
    assert.equal(callerName(call({ contact: { id: 1, name: null, email: null, phone: null, company: null } })), 'Name not given')
  })

  it('reads the window of a call, and fills a missing end from the length of the call', () => {
    assert.deepEqual(callWindow(call(), KOLKATA), { start: '2027-01-05T10:15:00', end: '2027-01-05T10:30:00' })
    assert.deepEqual(callWindow(call({ ends_at: 'soon' }), KOLKATA), { start: '2027-01-05T10:15:00', end: '2027-01-05T10:30:00' })
    assert.equal(callWindow(call({ starts_at: 'soon' }), KOLKATA), null)
  })

  it('has an accessible name that says who, the day and the time', () => {
    assert.equal(chipAriaLabel(call(), KOLKATA), 'Meera Shah, Tuesday 5 January, 10:15 to 10:30')
    assert.equal(chipAriaLabel(call({ status: 'cancelled' }), KOLKATA), 'Meera Shah, Tuesday 5 January, 10:15 to 10:30, cancelled')
    assert.equal(chipTooltip(call(), KOLKATA), 'Meera Shah, Green Valley School\nTuesday 5 January, 10:15 to 10:30')
    assert.equal(chipTooltip(call({ status: 'cancelled', contact: { id: 1, name: 'Ravi', email: null, phone: null, company: null } }), KOLKATA), 'Ravi\nTuesday 5 January, 10:15 to 10:30\nCancelled')
  })

  it('hands the grid the organisation\'s own digits with no offset, and nothing that can be dragged', () => {
    const event = toCalendarEvent(call(), KOLKATA)!
    assert.equal(event.id, '12')
    assert.equal(event.start, '2027-01-05T10:15:00')
    assert.equal(event.end, '2027-01-05T10:30:00')
    assert.equal(event.allDay, false)
    assert.equal(event.editable, false)
    assert.equal(event.startEditable, false)
    assert.equal(event.durationEditable, false)
    assert.deepEqual(event.classNames, ['g2g-call', 'g2g-call--booked'])
    const props = event.extendedProps as CallEventProps
    assert.deepEqual([props.callId, props.status, props.time, props.name, props.company], [12, 'booked', '10:15', 'Meera Shah', 'Green Valley School'])
    assert.equal(props.ariaLabel, 'Meera Shah, Tuesday 5 January, 10:15 to 10:30')
  })

  it('leaves cancelled calls out unless they are asked for, and a call with no readable time off for good', () => {
    const calls = [call({ id: 1 }), call({ id: 2, status: 'cancelled' }), call({ id: 3, starts_at: 'soon' })]
    assert.deepEqual(toCalendarEvents(calls, KOLKATA, false).map((event) => event.id), ['1'])
    assert.deepEqual(toCalendarEvents(calls, KOLKATA, true).map((event) => event.id), ['1', '2'])
    assert.deepEqual(shownCalls(calls, false).map((entry) => entry.id), [1, 3])
    assert.deepEqual((toCalendarEvents(calls, KOLKATA, true)[1].classNames), ['g2g-call', 'g2g-call--cancelled'])
  })

  it('keeps only the calls on the days on screen', () => {
    const calls = [call({ id: 1 }), call({ id: 2, starts_at: '2027-01-11T10:00:00+05:30', ends_at: '2027-01-11T10:15:00+05:30' }), call({ id: 3, starts_at: '2027-01-10T18:45:00+05:30', ends_at: '2027-01-10T19:00:00+05:30' })]
    assert.deepEqual(callsInRange(calls, { from: '2027-01-04', to: '2027-01-10' }, KOLKATA).map((entry) => entry.id), [1, 3])
  })
})

describe('the details panel\'s sentences', () => {
  it('says when the call is, with the zone', () => {
    assert.equal(whenSentence(call(), KOLKATA), 'Tuesday 5 January 2027, 10:15 to 10:30, India Standard Time (UTC+05:30)')
    assert.equal(whenSentence(call(), null), 'Tuesday 5 January 2027, 10:15 to 10:30', 'no zone is invented when it is not known')
  })

  it('says when something happened on the organisation\'s clock', () => {
    assert.equal(happenedAt('2027-01-02T16:00:00+05:30', KOLKATA), '2 January 2027, 16:00')
    assert.equal(happenedAt(null, KOLKATA), '')
  })

  it('says what became of the confirmation e-mail', () => {
    assert.equal(confirmationWords({ confirmation: 'sent', confirmation_note: null }), 'Confirmation e-mail sent')
    assert.equal(confirmationWords({ confirmation: 'skipped', confirmation_note: 'The e-mail switch is off for this organisation.' }), 'Not sent: The e-mail switch is off for this organisation')
    assert.equal(confirmationWords({ confirmation: 'skipped', confirmation_note: null }), 'Not sent')
    assert.equal(confirmationWords({ confirmation: null, confirmation_note: '' }), 'Not sent')
  })

  it('says who cancelled only when it reads well', () => {
    assert.equal(cancelledByWords('staff'), 'by your team')
    assert.equal(cancelledByWords('visitor'), 'by the person')
    assert.equal(cancelledByWords('Asha Rao'), 'by Asha Rao')
    assert.equal(cancelledByWords(42), '')
    assert.equal(cancelledByWords('42'), '')
    assert.equal(cancelledByWords(null), '')
    assert.equal(cancelledWords({ cancelled_at: '2027-01-03T09:10:00+05:30', cancelled_by: 'staff' }, KOLKATA), 'Cancelled on 3 January 2027, 09:10, by your team.')
    assert.equal(cancelledWords({ cancelled_at: null, cancelled_by: null }, KOLKATA), 'Cancelled.')
  })

  it('counts the period for a screen reader', () => {
    assert.equal(periodAnnouncement('4 - 10 Jan 2027', []), 'No calls booked, in 4 - 10 Jan 2027.')
    assert.equal(periodAnnouncement('4 - 10 Jan 2027', [call()]), '1 call booked, in 4 - 10 Jan 2027.')
    assert.equal(periodAnnouncement('4 - 10 Jan 2027', [call({ id: 1 }), call({ id: 2 }), call({ id: 3, status: 'cancelled' })]), '2 calls booked, 1 cancelled, in 4 - 10 Jan 2027.')
  })
})

describe('the office hours', () => {
  const office = { business_hours: [{ days_of_week: [1, 2, 3, 4, 5, 6], start_time: '10:00', end_time: '19:00' }] }

  it('draws the grid from the first office hour to the last', () => {
    assert.deepEqual(slotRange(office, [], KOLKATA), { min: '10:00:00', max: '19:00:00' })
    assert.deepEqual(slotRange({ business_hours: [{ days_of_week: [1], start_time: '09:30', end_time: '18:15' }] }, [], KOLKATA), { min: '09:00:00', max: '19:00:00' }, 'rounded out to whole hours')
    assert.deepEqual(slotRange({ business_hours: [{ days_of_week: [1], start_time: '10:00', end_time: '14:00' }, { days_of_week: [6], start_time: '08:00', end_time: '12:00' }] }, [], KOLKATA), { min: '08:00:00', max: '14:00:00' }, 'the widest of the groups')
  })

  it('falls back to 09:00 to 18:00 when the server sent no usable hours', () => {
    assert.deepEqual(slotRange({ business_hours: [] }, [], KOLKATA), { min: '09:00:00', max: '18:00:00' })
    assert.deepEqual(slotRange(null, [], KOLKATA), { min: '09:00:00', max: '18:00:00' })
    assert.deepEqual(slotRange({ business_hours: [{ days_of_week: [1], start_time: 'late', end_time: '??' }] }, [], KOLKATA), { min: '09:00:00', max: '18:00:00' })
  })

  it('widens the grid for a call outside the hours, so no call is hidden above or below it', () => {
    const early = call({ starts_at: '2027-01-05T08:45:00+05:30', ends_at: '2027-01-05T09:00:00+05:30' })
    const late = call({ starts_at: '2027-01-05T19:30:00+05:30', ends_at: '2027-01-05T19:45:00+05:30' })
    assert.deepEqual(slotRange(office, [early], KOLKATA), { min: '08:00:00', max: '19:00:00' })
    assert.deepEqual(slotRange(office, [late], KOLKATA), { min: '10:00:00', max: '20:00:00' })
    assert.deepEqual(slotRange(office, [call()], KOLKATA), { min: '10:00:00', max: '19:00:00' }, 'a call inside the hours changes nothing')
  })

  it('hands FullCalendar the business hours, or none', () => {
    assert.deepEqual(businessHoursInput(office), [{ daysOfWeek: [1, 2, 3, 4, 5, 6], startTime: '10:00', endTime: '19:00' }])
    assert.equal(businessHoursInput({ business_hours: [] }), false)
    assert.equal(businessHoursInput(null), false)
  })

  it('says when calls can be booked, and that the hours come from HR only when they do', () => {
    assert.equal(
      officeSentence({ office: { summary: 'Monday to Saturday, 10:00 to 19:00', source: 'hr' }, minutes: 15 }),
      'Calls can be booked Monday to Saturday, 10:00 to 19:00, from tomorrow, in 15-minute slots. These hours come from HR.',
    )
    assert.equal(
      officeSentence({ office: { summary: 'Monday to Friday, 09:00 to 18:00', source: 'default' }, minutes: 15 }),
      'Calls can be booked Monday to Friday, 09:00 to 18:00, from tomorrow, in 15-minute slots.',
    )
    assert.equal(officeSentence({ office: { summary: '', source: 'default' }, minutes: 0 }), 'Calls can be booked from tomorrow, in 15-minute slots.')
  })

  it('reads an odd answer without falling over', () => {
    const answer = normaliseCalls({ calls: [call(), { id: 'x' } as never, null as never], office: undefined })
    assert.equal(answer.calls.length, 1)
    assert.deepEqual(answer.office, { summary: '', source: 'default', timezone: '', business_hours: [] })
    assert.equal(answer.minutes, 15)
    assert.deepEqual(normaliseCalls(null).calls, [])
    assert.equal(normaliseCalls({ calls: [{ ...call(), contact: undefined as never }] }).calls[0].contact.name, null)
  })
})

describe('the booking button in the send box', () => {
  it('adds the line on its own line at the end, after a blank line', () => {
    const next = withBookingButton('Hello Meera,\nWe would like to talk about the new campus.')
    assert.equal(next.added, true)
    assert.equal(next.text, `Hello Meera,\nWe would like to talk about the new campus.\n\n${BOOKING_LINE}`)
    assert.equal(BOOKING_LINE, 'Book a 15-minute call | {{booking_link}}')
  })

  it('does not stack blank lines on a message that already ends with some, and starts an empty message with the line', () => {
    assert.equal(withBookingButton('Hello Meera.\n\n\n').text, `Hello Meera.\n\n${BOOKING_LINE}`)
    assert.equal(withBookingButton('').text, BOOKING_LINE)
    assert.equal(withBookingButton('   \n').text, BOOKING_LINE)
  })

  it('adds it once: a message that has the link already is left exactly as it is', () => {
    const once = withBookingButton('Hello Meera.')
    const twice = withBookingButton(once.text)
    assert.equal(twice.added, false)
    assert.equal(twice.text, once.text)
    assert.equal(withBookingButton('Pick a time: {{ booking_link }}').added, false, 'the word with spaces inside the braces counts too')
    assert.equal(withBookingButton('Pick a time: {{BOOKING_LINK}}').added, false)
    assert.equal(hasBookingButton('Hello'), false)
    assert.equal(hasBookingButton(BOOKING_LINE), true)
  })
})

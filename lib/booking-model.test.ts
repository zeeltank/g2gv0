import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { BookingDay, BookingSlot } from './booking-api'
import { bookButtonLabel, chosenLabel, dateParts, dayChip, dayWords, findDay, findSlot, groupSlots, headingFor, initialsOf, partOf, settleDate, shortDate, timesWord, weekdayOf } from './booking-model'

const slot = (time: string, date = '2027-01-04'): BookingSlot => ({ start: `${date}T${time}:00+05:30`, label: time })
const day = (date: string, times: string[], weekday = ''): BookingDay => ({ date, weekday, label: date, slots: times.map((time) => slot(time, date)) })

describe('dates are read as written, never through the visitor\'s own clock', () => {
  it('splits a date and refuses what is not one', () => {
    assert.deepEqual(dateParts('2027-01-04'), { year: 2027, month: 1, day: 4 })
    for (const bad of ['', '4 Jan', '2027-13-01', '2027-00-10', '2027-01-32', '2027-1-4']) assert.equal(dateParts(bad), null, bad)
  })

  it('names the day: the server\'s word, or worked out from the date', () => {
    assert.equal(weekdayOf({ date: '2027-01-04', weekday: 'Monday' }), 'Monday')
    assert.equal(weekdayOf({ date: '2027-01-04', weekday: '' }), 'Monday')
    assert.equal(weekdayOf({ date: '2027-01-05', weekday: '' }), 'Tuesday')
    assert.equal(weekdayOf({ date: '2027-12-31', weekday: ' ' }), 'Friday')
    assert.equal(weekdayOf({ date: 'nonsense', weekday: '' }), '')
  })

  it('writes a short date and a day in words', () => {
    assert.equal(shortDate('2027-01-04'), '4 Jan')
    assert.equal(shortDate('2027-12-25'), '25 Dec')
    assert.equal(shortDate('nonsense'), 'nonsense')
    assert.equal(dayWords({ date: '2027-01-05', weekday: 'Tuesday' }), 'Tuesday 5 Jan')
  })
})

describe('the chip of a day, the chosen time and the button', () => {
  it('counts the free times in plain words', () => {
    assert.equal(timesWord(1), '1 time')
    assert.equal(timesWord(6), '6 times')
  })

  it('gives a chip a weekday, a date and a count, and a screen reader the whole sentence', () => {
    const chip = dayChip(day('2027-01-04', ['10:00', '10:15', '10:30'], 'Monday'))
    assert.deepEqual(chip, { weekday: 'Mon', date: '4 Jan', count: '3 times', spoken: 'Monday 4 Jan, 3 free times' })
    assert.equal(dayChip(day('2027-01-05', ['10:00'], 'Tuesday')).spoken, 'Tuesday 5 Jan, 1 free time')
  })

  it('names what the button does, as in "Book Tuesday 5 Jan, 10:15"', () => {
    const tuesday = day('2027-01-05', ['10:15'], 'Tuesday')
    assert.equal(chosenLabel(tuesday, tuesday.slots[0]), 'Tuesday 5 Jan, 10:15')
    assert.equal(bookButtonLabel(tuesday, tuesday.slots[0]), 'Book Tuesday 5 Jan, 10:15')
  })
})

describe('the times of a day', () => {
  it('puts a time in the morning, the afternoon or the evening by the hour written in it', () => {
    assert.equal(partOf(slot('09:45')), 'morning')
    assert.equal(partOf(slot('11:45')), 'morning')
    assert.equal(partOf(slot('12:00')), 'afternoon')
    assert.equal(partOf(slot('16:45')), 'afternoon')
    assert.equal(partOf(slot('17:00')), 'evening')
    // the visitor's own clock is not asked: the hour written in the string is the organisation's
    assert.equal(partOf({ start: '2027-01-04T10:15:00-08:00', label: '10:15' }), 'morning')
  })

  it('keeps a short day as one run, and splits a long one by the part of the day', () => {
    const short = groupSlots(['10:00', '10:15', '14:00'].map((time) => slot(time)))
    assert.equal(short.length, 1)
    assert.equal(short[0].title, '')
    assert.equal(short[0].slots.length, 3)

    const times: string[] = []
    for (let hour = 9; hour < 19; hour++) for (const minute of ['00', '15', '30', '45']) times.push(`${String(hour).padStart(2, '0')}:${minute}`)
    const long = groupSlots(times.map((time) => slot(time)))
    assert.deepEqual(long.map((group) => group.title), ['Morning', 'Afternoon', 'Evening'])
    assert.equal(long.reduce((all, group) => all + group.slots.length, 0), times.length, 'no time is lost or repeated')
    assert.equal(long[0].slots[0].label, '09:00')
    assert.equal(long[2].slots[long[2].slots.length - 1].label, '18:45')
  })
})

describe('which day is open', () => {
  const days = [day('2027-01-04', ['10:00']), day('2027-01-05', ['10:00']), day('2027-01-07', ['10:00'])]

  it('opens the first day, and keeps the one the person was on when it is still offered', () => {
    assert.equal(settleDate(days, null), '2027-01-04')
    assert.equal(settleDate(days, '2027-01-05'), '2027-01-05')
    assert.equal(settleDate(days, '2027-01-06'), '2027-01-04', 'a day that is gone falls back to the first')
    assert.equal(settleDate([], '2027-01-05'), null)
  })

  it('finds a day and a time by what the server sent, and never invents one', () => {
    assert.equal(findDay(days, '2027-01-05')?.date, '2027-01-05')
    assert.equal(findDay(days, '2027-02-01'), null)
    assert.equal(findDay(days, null), null)
    assert.equal(findSlot(days[0], days[0].slots[0].start)?.label, '10:00')
    assert.equal(findSlot(days[0], '2027-01-04T10:07:00+05:30'), null)
    assert.equal(findSlot(null, 'x'), null)
  })
})

describe('the big line and the initials tile', () => {
  it('greets by first name when there is one, and still reads well when there is not', () => {
    assert.equal(headingFor('Meera', 15), 'Hi Meera, pick a time for a 15-minute call')
    assert.equal(headingFor(null, 15), 'Pick a time for a 15-minute call')
    assert.equal(headingFor('Meera', 30), 'Hi Meera, pick a time for a 30-minute call')
  })

  it('takes the first letter of the first two words of the name, capital', () => {
    assert.equal(initialsOf('Scholar Clone Pvt. Ltd.'), 'SC')
    assert.equal(initialsOf('  green valley school'), 'GV')
    assert.equal(initialsOf('Acme'), 'A')
    assert.equal(initialsOf("St. Xavier's"), 'SX')
    assert.equal(initialsOf('& Co'), 'C', 'a word that starts with a sign is not an initial')
  })

  it('makes nothing up for a name that is empty', () => {
    assert.equal(initialsOf(''), '')
    assert.equal(initialsOf('   '), '')
    assert.equal(initialsOf('& - ...'), '')
  })
})

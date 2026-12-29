import { strict as assert } from 'node:assert'
import { describe, it } from 'node:test'
import { MIN_LEAD_MS, dateForTime, isFarEnough, joinLocal, matchingQuickChoice, minDay, parseLocal, quickChoices, splitLocal, toInstant, toLocalValue } from './composer-dates'

// Local dates are built with the Date(y, m, d, h, mi) constructor, so the tests hold in any time zone the machine runs in.
const local = (y: number, m: number, d: number, h = 0, mi = 0) => new Date(y, m - 1, d, h, mi, 0, 0)

describe('quick choices', () => {
  it('Tomorrow 9:00 am and Next Monday 9:00 am', () => {
    // Tuesday 29 December 2026
    const [tomorrow, monday] = quickChoices(local(2026, 12, 29, 15, 20))
    assert.equal(tomorrow.label, 'Tomorrow 9:00 am')
    assert.equal(toLocalValue(tomorrow.date), '2026-12-30T09:00')
    assert.equal(monday.label, 'Next Monday 9:00 am')
    assert.equal(toLocalValue(monday.date), '2027-01-04T09:00')
  })

  it('on a Monday, "next Monday" is the Monday after', () => {
    // Monday 4 January 2027
    assert.equal(toLocalValue(quickChoices(local(2027, 1, 4, 8, 0))[1].date), '2027-01-11T09:00')
  })

  it('on a Sunday, tomorrow and next Monday are the same day', () => {
    // Sunday 3 January 2027
    const [tomorrow, monday] = quickChoices(local(2027, 1, 3, 22, 0))
    assert.equal(toLocalValue(tomorrow.date), '2027-01-04T09:00')
    assert.equal(toLocalValue(monday.date), '2027-01-04T09:00')
  })

  it('crosses a year end', () => {
    assert.equal(toLocalValue(quickChoices(local(2026, 12, 31, 23, 59))[0].date), '2027-01-01T09:00')
  })

  it('knows which quick choice a value is', () => {
    const now = local(2026, 12, 29, 15, 20)
    assert.equal(matchingQuickChoice('2026-12-30T09:00', now), 'tomorrow')
    assert.equal(matchingQuickChoice('2027-01-04T09:00', now), 'monday')
    assert.equal(matchingQuickChoice('2027-01-04T09:05', now), null)
    assert.equal(matchingQuickChoice('', now), null)
  })
})

describe('local values', () => {
  it('splits and joins a date field and a time field', () => {
    assert.deepEqual(splitLocal('2027-01-12T10:30'), { date: '2027-01-12', time: '10:30' })
    assert.deepEqual(splitLocal(''), { date: '', time: '' })
    assert.equal(joinLocal('2027-01-12', '10:30'), '2027-01-12T10:30')
    assert.equal(joinLocal('2027-01-12', ''), '2027-01-12T09:00', 'a date with no time takes 9:00')
    assert.equal(joinLocal('', '10:30'), '', 'no date, no value')
  })

  it('reads only real dates and times', () => {
    assert.equal(toLocalValue(parseLocal('2027-01-12T10:30')), '2027-01-12T10:30')
    assert.equal(parseLocal(''), null)
    assert.equal(parseLocal('2027-02-30T10:30'), null)
    assert.equal(parseLocal('2027-01-12T25:00'), null)
    assert.equal(parseLocal('2027-01-12'), null)
    assert.equal(toInstant(''), null)
    assert.equal(toInstant('2027-01-12T10:30'), local(2027, 1, 12, 10, 30).toISOString())
  })

  it('a time typed before any date goes on today when it is still ahead, else on tomorrow', () => {
    const now = local(2026, 12, 29, 15, 20)
    assert.equal(dateForTime('17:00', now), '2026-12-29')
    assert.equal(dateForTime('15:20', now), '2026-12-30')
    assert.equal(dateForTime('09:00', now), '2026-12-30')
    assert.equal(dateForTime('09:00', local(2026, 12, 31, 23, 0)), '2027-01-01')
  })

  it('wants a time at least a minute away, never the past', () => {
    const now = local(2026, 12, 29, 15, 20)
    assert.equal(MIN_LEAD_MS, 60_000)
    assert.equal(isFarEnough('2026-12-29T15:20', now), false)
    assert.equal(isFarEnough('2026-12-29T15:21', now), true)
    assert.equal(isFarEnough('2026-12-29T14:00', now), false)
    assert.equal(isFarEnough('2027-01-12T10:30', now), true)
    assert.equal(isFarEnough('', now), false)
    assert.equal(minDay(now), '2026-12-29')
  })
})

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { formatDay, formatDayFull, isDay, isTodayOrLater, monthShort, nextCycleStart, parseDay } from './dates'

describe('days as people read them', () => {
  it('reads a plain day and refuses a day that is not one', () => {
    assert.deepEqual(parseDay('2027-04-01'), { y: 2027, m: 4, d: 1 })
    assert.equal(parseDay('2027-02-30'), null)
    assert.equal(parseDay('1 April 2027'), null)
    assert.equal(parseDay(null), null)
    assert.equal(isDay('2026-12-21'), true)
  })

  it('writes the year only when it is not the year of today', () => {
    assert.equal(formatDay('2026-12-12', '2026-12-21'), '12 Dec')
    assert.equal(formatDay('2027-04-01', '2026-12-21'), '1 Apr 2027')
    assert.equal(formatDay('2027-04-01'), '1 Apr 2027')
    assert.equal(formatDayFull('2026-12-12'), '12 Dec 2026')
    assert.equal(formatDay('nonsense', '2026-12-21'), 'nonsense')
    assert.equal(formatDay(null), '')
  })

  it('names a month in three letters', () => {
    assert.equal(monthShort('2027-04'), 'Apr')
    assert.equal(monthShort('2026-12'), 'Dec')
  })

  it('finds the start of the next leave year, strictly after today', () => {
    assert.equal(nextCycleStart('2026-12-21', 4), '2027-04-01')
    assert.equal(nextCycleStart('2026-03-31', 4), '2026-04-01')
    // On the first day itself, the next one is a year on.
    assert.equal(nextCycleStart('2026-04-01', 4), '2027-04-01')
    assert.equal(nextCycleStart('2026-04-02', 4), '2027-04-01')
    assert.equal(nextCycleStart('2026-12-21', 1), '2027-01-01')
    assert.equal(nextCycleStart('2026-12-21', 0), null)
    assert.equal(nextCycleStart('2026-12-21', 13), null)
    assert.equal(nextCycleStart('not a day', 4), null)
  })

  it('knows a day is today or later, and never an earlier one', () => {
    assert.equal(isTodayOrLater('2026-12-21', '2026-12-21'), true)
    assert.equal(isTodayOrLater('2027-01-01', '2026-12-21'), true)
    assert.equal(isTodayOrLater('2026-12-20', '2026-12-21'), false)
    assert.equal(isTodayOrLater('', '2026-12-21'), false)
  })
})

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { format } from 'date-fns'
import {
  MAX_YEAR,
  MIN_YEAR,
  addDays,
  addDaysToText,
  civilFromDays,
  dateOfDay,
  dayOfDate,
  dayWords,
  daysFromCivil,
  daysInMonth,
  diffDays,
  diffDaysText,
  formatDay,
  formatFull,
  formatLong,
  formatMonth,
  formatMonthYear,
  formatShort,
  formatSpan,
  formatYear,
  isDayString,
  isLeapYear,
  isValidCivil,
  isWeekend,
  narrowWeekday,
  normalizeWeekday,
  normalizeWeekdays,
  parseDay,
  startOfMonth,
  startOfNextMonth,
  startOfNextYear,
  startOfWeek,
  startOfYear,
  todayDay,
  weekday,
} from './dates'

/**
 * Calendar days for the Gantt (WP-B2, 15 Dec 2026).
 *
 * Run three times, once per zone the brief names (and a fourth, a zone that has no midnight on one day of the year):
 *   PowerShell:  $env:TZ='America/Los_Angeles'; node --import tsx --test lib/gantt/dates.test.ts
 *                $env:TZ='Asia/Kolkata';        node --import tsx --test lib/gantt/dates.test.ts
 *                (unset TZ: the machine's own zone)
 * Set TZ BEFORE the process starts. Git Bash rewrites some TZ values, which is why the first test below checks that the zone asked for is the zone the process is in: a
 * zone-dependent assertion must not pass quietly in the wrong zone.
 */

/** Minutes west of UTC (what getTimezoneOffset reports) on 8 Dec 2026, for the zones a run may ask for. */
const OFFSET_OF: Record<string, number> = {
  'Asia/Kolkata': -330,
  UTC: 0,
  'America/Los_Angeles': 480,
  'America/Havana': 300,
  'Pacific/Auckland': -780,
  'Australia/Lord_Howe': -660,
}

const d = (text: string): number => {
  const parsed = parseDay(text)
  assert.notEqual(parsed, null, `${text} should parse`)
  return parsed as number
}

describe('the zone this run is in', () => {
  it('is the one TZ asked for, so a zone-dependent assertion cannot pass in the wrong zone', () => {
    const asked = process.env.TZ
    if (!asked) return
    assert.ok(asked in OFFSET_OF, `TZ=${asked} is not one of the zones this test knows`)
    assert.equal(new Date(2026, 11, 8).getTimezoneOffset(), OFFSET_OF[asked], `TZ=${asked} did not take effect: the process runs in another zone`)
  })
})

describe('parseDay: yyyy-MM-dd and nothing else', () => {
  it('reads real days to the day number of the epoch arithmetic', () => {
    assert.equal(d('1970-01-01'), 0)
    assert.equal(d('1970-01-02'), 1)
    assert.equal(d('1969-12-31'), -1)
    assert.equal(d('2000-01-01'), 10957)
    assert.equal(d('2026-12-22'), 20809)
    assert.equal(d('2026-12-22') - d('2026-12-15'), 7)
  })

  it('accepts the leap days that exist and refuses the ones that do not', () => {
    for (const ok of ['2024-02-29', '2000-02-29', '2400-02-29', '2026-02-28']) assert.notEqual(parseDay(ok), null, ok)
    for (const bad of ['2026-02-29', '1900-02-29', '2100-02-29', '2023-02-29']) assert.equal(parseDay(bad), null, bad)
  })

  it('refuses everything that is not exactly four-digit year, two-digit month, two-digit day', () => {
    const refused: unknown[] = [
      '', ' 2026-12-22', '2026-12-22 ', '2026-12-22T00:00:00', '2026-12-22T18:30:00.000Z', '2026-12-22 00:00:00', '2026-1-5', '2026-01-5', '22-12-2026', '2026/12/22', '20261222',
      '2026-12-32', '2026-13-01', '2026-00-10', '2026-12-00', '2026-04-31', '2026-02-30',
      '0000-00-00', '0000-01-01', '0999-12-31', '10000-01-01', '999-12-31', '-001-01-01',
      null, undefined, 20261222, 0, true, {}, [], new Date(2026, 11, 22),
    ]
    for (const value of refused) assert.equal(parseDay(value), null, JSON.stringify(value))
  })

  it('knows the first and last supported days', () => {
    assert.notEqual(parseDay(`${MIN_YEAR}-01-01`), null)
    assert.notEqual(parseDay(`${MAX_YEAR}-12-31`), null)
    assert.equal(isDayString('2026-12-22'), true)
    assert.equal(isDayString('2026-12-22T00:00'), false)
  })
})

describe('formatDay', () => {
  it('writes zero-padded yyyy-MM-dd and round-trips', () => {
    for (const text of ['2026-01-05', '2026-12-22', '2024-02-29', '1000-01-01', '9999-12-31', '1999-09-09', '1970-01-01', '2026-10-01']) {
      assert.equal(formatDay(d(text)), text)
    }
  })

  it('throws for a number that is not a day, instead of writing NaN-NaN-NaN into a request', () => {
    assert.throws(() => formatDay(Number.NaN), RangeError)
    assert.throws(() => formatDay(1.5), RangeError)
    assert.throws(() => formatDay(Number.POSITIVE_INFINITY), RangeError)
    assert.throws(() => formatDay(d('9999-12-31') + 1), RangeError)
    assert.throws(() => formatDay(d('1000-01-01') - 1), RangeError)
  })
})

describe('the calendar arithmetic against the platform\'s own calendar', () => {
  it('agrees with Date.UTC on every day from 1900 to 2100', () => {
    const first = Date.UTC(1900, 0, 1) / 86_400_000
    const last = Date.UTC(2100, 11, 31) / 86_400_000
    for (let day = first; day <= last; day++) {
      const reference = new Date(day * 86_400_000)
      const civil = civilFromDays(day)
      assert.deepEqual(civil, { year: reference.getUTCFullYear(), month: reference.getUTCMonth() + 1, day: reference.getUTCDate() }, `day number ${day}`)
      assert.equal(daysFromCivil(civil.year, civil.month, civil.day), day)
      assert.equal(weekday(day), reference.getUTCDay(), `weekday of day number ${day}`)
    }
  })

  it('agrees with Date.UTC across the whole supported range, every 13th day', () => {
    const first = Date.UTC(1000, 0, 1) / 86_400_000
    const last = Date.UTC(9999, 11, 31) / 86_400_000
    for (let day = first; day <= last; day += 13) {
      const reference = new Date(day * 86_400_000)
      assert.deepEqual(civilFromDays(day), { year: reference.getUTCFullYear(), month: reference.getUTCMonth() + 1, day: reference.getUTCDate() }, `day number ${day}`)
    }
    // The ends exactly (a stride can skip them).
    assert.deepEqual(civilFromDays(first), { year: 1000, month: 1, day: 1 })
    assert.deepEqual(civilFromDays(last), { year: 9999, month: 12, day: 31 })
  })

  it('has the month lengths and leap years right', () => {
    assert.equal(isLeapYear(2024), true)
    assert.equal(isLeapYear(1900), false)
    assert.equal(isLeapYear(2000), true)
    assert.equal(isLeapYear(2026), false)
    assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => daysInMonth(2026, m)), [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31])
    assert.equal(daysInMonth(2024, 2), 29)
    assert.equal(isValidCivil(2026, 2, 29), false)
    assert.equal(isValidCivil(2026, 12, 31), true)
    assert.equal(isValidCivil(2026.5, 12, 31), false)
  })
})

describe('addDays and diffDays: exact across every daylight-saving change', () => {
  it('adds and subtracts calendar days, across month, year and leap boundaries', () => {
    assert.equal(formatDay(addDays(d('2026-12-22'), 10)), '2027-01-01')
    assert.equal(formatDay(addDays(d('2027-01-01'), -1)), '2026-12-31')
    assert.equal(formatDay(addDays(d('2024-02-28'), 1)), '2024-02-29')
    assert.equal(formatDay(addDays(d('2026-02-28'), 1)), '2026-03-01')
    assert.equal(formatDay(addDays(d('2026-03-08'), 0)), '2026-03-08')
    assert.equal(diffDays(d('2026-12-15'), d('2026-12-22')), 7)
    assert.equal(diffDays(d('2026-12-22'), d('2026-12-15')), -7)
    assert.equal(diffDays(d('2026-01-01'), d('2027-01-01')), 365)
    assert.equal(diffDays(d('2024-01-01'), d('2025-01-01')), 366)
  })

  it('refuses a fractional number of days: a half day would put NaN into every pixel position', () => {
    assert.throws(() => addDays(d('2026-12-22'), 0.5), RangeError)
    assert.throws(() => addDays(d('2026-12-22'), Number.NaN), RangeError)
    assert.throws(() => addDaysToText('2026-12-22', 1.2), RangeError)
  })

  it('does the same on text, and is null for a day that is not one', () => {
    assert.equal(addDaysToText('2026-12-22', 3), '2026-12-25')
    assert.equal(addDaysToText('2026-12-30', 3), '2027-01-02')
    assert.equal(addDaysToText('2026-12-22T00:00:00', 3), null)
    assert.equal(addDaysToText('9999-12-31', 1), null)
    assert.equal(diffDaysText('2026-12-15', '2026-12-22'), 7)
    assert.equal(diffDaysText('2026-12-15', 'nope'), null)
  })

  it('counts exactly 1 between two consecutive local midnights, on every day of 2026 and 2027 in whatever zone this run is in', () => {
    let previous = dayOfDate(new Date(2026, 0, 1))
    for (let offset = 1; offset < 730; offset++) {
      const current = dayOfDate(new Date(2026, 0, 1 + offset))
      assert.equal(diffDays(previous, current), 1, `local day ${offset} after 2026-01-01`)
      previous = current
    }
    assert.equal(previous, d('2026-01-01') + 729)
  })

  it('is not the millisecond arithmetic it replaces: 23-hour and 25-hour days still count as one', () => {
    // The two clock-change days of 2026 in Los Angeles. In a zone without a change the day has 24 hours and the test still holds: the point is that the result never depends on it.
    for (const [month, day] of [[2, 8], [10, 1], [2, 29], [9, 25]] as const) {
      const start = new Date(2026, month, day)
      const next = new Date(2026, month, day + 1)
      assert.equal(diffDays(dayOfDate(start), dayOfDate(next)), 1, `${month + 1}/${day}`)
      assert.equal(formatDay(addDays(dayOfDate(start), 1)), formatDay(dayOfDate(next)))
    }
  })
})

describe('dayOfDate, todayDay and dateOfDay: the two edges where a Date is involved', () => {
  it('reads the calendar day on the wall, whatever the time of day: never the UTC day', () => {
    const wall = d('2026-12-22')
    assert.equal(dayOfDate(new Date(2026, 11, 22, 0, 0, 0, 0)), wall, 'midnight (a UTC conversion gives the 21st east of Greenwich)')
    assert.equal(dayOfDate(new Date(2026, 11, 22, 0, 30)), wall)
    assert.equal(dayOfDate(new Date(2026, 11, 22, 12, 0)), wall)
    assert.equal(dayOfDate(new Date(2026, 11, 22, 23, 30)), wall, '23:30 (a UTC conversion gives the 23rd west of Greenwich)')
    assert.equal(dayOfDate(new Date(2026, 11, 22, 23, 59, 59, 999)), wall)
  })

  it('takes today from the clock it is given', () => {
    assert.equal(todayDay(new Date(2026, 11, 15, 17, 20)), d('2026-12-15'))
    assert.equal(todayDay(new Date(2026, 11, 31, 23, 59)), d('2026-12-31'))
    assert.equal(todayDay(new Date(2027, 0, 1, 0, 0)), d('2027-01-01'))
  })

  it('refuses an invalid Date', () => {
    assert.throws(() => dayOfDate(new Date(Number.NaN)), RangeError)
    assert.throws(() => todayDay(new Date(Number.POSITIVE_INFINITY)), RangeError)
  })

  it('gives a Date that shows the same calendar day back, for every day of 2026 and 2027 (including a day with no midnight where the zone has one)', () => {
    const first = d('2026-01-01')
    for (let day = first; day < first + 730; day++) {
      const date = dateOfDay(day)
      assert.equal(dayOfDate(date), day, formatDay(day))
      assert.equal(date.getDate(), civilFromDays(day).day, `getDate of ${formatDay(day)}`)
    }
  })

  it('refuses a day outside the supported years rather than building a two-digit-year Date', () => {
    assert.throws(() => dateOfDay(d('1000-01-01') - 400), RangeError)
  })
})

describe('weekdays, weekends and week starts', () => {
  it('numbers the week as JavaScript and FullCalendar do: 0 = Sunday, 1 = Monday', () => {
    assert.equal(weekday(d('1970-01-01')), 4, 'a Thursday')
    assert.equal(weekday(d('2000-01-01')), 6, 'a Saturday')
    assert.equal(weekday(d('2026-12-25')), 5, 'a Friday')
    assert.equal(weekday(d('2026-12-20')), 0, 'a Sunday')
    assert.equal(weekday(d('2026-12-21')), 1, 'a Monday')
    assert.equal(weekday(d('1969-12-31')), 3, 'a Wednesday, before the epoch')
    assert.equal(weekday(d('1600-01-01')), 6, 'a Saturday, far before the epoch')
  })

  it('reads the weekday numbers of the feed: 0 to 6, and 7 for Sunday', () => {
    assert.equal(normalizeWeekday(0), 0)
    assert.equal(normalizeWeekday(6), 6)
    assert.equal(normalizeWeekday(7), 0)
    for (const bad of [8, -1, 1.5, '6', null, undefined, Number.NaN]) assert.equal(normalizeWeekday(bad), null, String(bad))
    assert.deepEqual(normalizeWeekdays([6, 0]), [0, 6])
    assert.deepEqual(normalizeWeekdays([6, 7]), [0, 6], 'an ISO-numbered weekend is the same weekend')
    assert.deepEqual(normalizeWeekdays([5, 6, 5, 'x', 9]), [5, 6])
    assert.equal(normalizeWeekdays([]), null)
    assert.equal(normalizeWeekdays([9, 'a']), null)
    assert.equal(normalizeWeekdays('6,0'), null)
  })

  it('finds a weekend with the default, and with a tenant that rests on Friday and Saturday', () => {
    assert.equal(isWeekend(d('2026-12-19')), true, 'Saturday')
    assert.equal(isWeekend(d('2026-12-20')), true, 'Sunday')
    assert.equal(isWeekend(d('2026-12-21')), false, 'Monday')
    assert.equal(isWeekend(d('2026-12-25')), false, 'Friday by default')
    assert.equal(isWeekend(d('2026-12-25'), [5, 6]), true, 'Friday for a Friday-Saturday weekend')
    assert.equal(isWeekend(d('2026-12-20'), [5, 6]), false)
  })

  it('starts the week on the day asked: Monday for the Task Calendar, Sunday and Saturday too', () => {
    // 22 Dec 2026 is a Tuesday.
    assert.equal(formatDay(startOfWeek(d('2026-12-22'))), '2026-12-21', 'Monday by default')
    assert.equal(formatDay(startOfWeek(d('2026-12-22'), 1)), '2026-12-21')
    assert.equal(formatDay(startOfWeek(d('2026-12-22'), 0)), '2026-12-20', 'Sunday')
    assert.equal(formatDay(startOfWeek(d('2026-12-22'), 7)), '2026-12-20', 'ISO Sunday')
    assert.equal(formatDay(startOfWeek(d('2026-12-22'), 6)), '2026-12-19', 'Saturday')
    assert.equal(formatDay(startOfWeek(d('2026-12-21'), 1)), '2026-12-21', 'a Monday is its own week start')
    assert.equal(formatDay(startOfWeek(d('2026-12-20'), 1)), '2026-12-14', 'a Sunday belongs to the week that began on the Monday before')
    assert.throws(() => startOfWeek(d('2026-12-22'), 9), RangeError)
  })

  it('walks to month and year starts across the year end', () => {
    assert.equal(formatDay(startOfMonth(d('2026-12-22'))), '2026-12-01')
    assert.equal(formatDay(startOfNextMonth(d('2026-12-22'))), '2027-01-01')
    assert.equal(formatDay(startOfNextMonth(d('2026-01-31'))), '2026-02-01')
    assert.equal(formatDay(startOfNextMonth(d('2024-02-10'))), '2024-03-01')
    assert.equal(formatDay(startOfYear(d('2026-12-22'))), '2026-01-01')
    assert.equal(formatDay(startOfNextYear(d('2026-12-22'))), '2027-01-01')
    assert.equal(startOfNextMonth(d('2024-02-10')) - startOfMonth(d('2024-02-10')), 29)
  })
})

describe('words for a day: the way the Task Calendar writes them', () => {
  it('writes d MMM, d MMM yyyy, and the pieces', () => {
    const day = d('2026-12-22')
    assert.equal(formatShort(day), '22 Dec')
    assert.equal(formatLong(day), '22 Dec 2026')
    assert.equal(formatFull(day), 'Tue 22 Dec 2026')
    assert.equal(formatMonthYear(day), 'Dec 2026')
    assert.equal(formatMonth(day), 'Dec')
    assert.equal(formatYear(day), '2026')
    assert.deepEqual(dayWords(day), { weekday: 'Tue', day: '22', month: 'Dec', year: '2026' })
    assert.equal(formatShort(d('2026-01-05')), '5 Jan', 'no zero padding')
    assert.equal(narrowWeekday(d('2026-12-21')), 'M')
  })

  it('spells every day of 2026 exactly as date-fns writes it for the Task Calendar (so September is "Sep", whatever the platform\'s locale data says)', () => {
    const first = d('2026-01-01')
    for (let day = first; day < first + 365; day++) {
      const local = new Date(2026, 0, 1 + (day - first))
      assert.equal(formatShort(day), format(local, 'd MMM'), formatDay(day))
      assert.equal(formatLong(day), format(local, 'd MMM yyyy'), formatDay(day))
      assert.equal(formatFull(day), format(local, 'EEE d MMM yyyy'), formatDay(day))
    }
  })

  it('builds the name of a day once and hands the same frozen answer back, and still gives the right words after the cache has been emptied', () => {
    const day = d('2026-12-22')
    assert.equal(dayWords(day), dayWords(day))
    assert.ok(Object.isFrozen(dayWords(day)))
    // Fill the cache past its limit with other days, then ask again.
    for (let n = 0; n < 20_500; n++) dayWords(day + 1 + n)
    assert.deepEqual(dayWords(day), { weekday: 'Tue', day: '22', month: 'Dec', year: '2026' })
    assert.equal(formatFull(day + 1 + 20_499), formatFull(day + 1 + 20_499))
    assert.equal(formatShort(d('2026-01-05')), '5 Jan')
  })

  it('does not depend on the zone: the same words for the same day in every zone', () => {
    // The carrier is a UTC midnight read back in UTC, so a local zone cannot move it. 22 Dec 2026 is a Tuesday everywhere.
    assert.equal(formatFull(d('2026-12-22')), 'Tue 22 Dec 2026')
    assert.equal(formatFull(d('2026-03-08')), 'Sun 8 Mar 2026')
    assert.equal(formatFull(d('2026-11-01')), 'Sun 1 Nov 2026')
  })
})

describe('formatSpan: a span as a person says it', () => {
  it('says one day as a day, a span inside a month once, and a span over a month end with both', () => {
    assert.equal(formatSpan(d('2026-12-22'), d('2026-12-22')), '22 Dec')
    assert.equal(formatSpan(d('2026-12-22'), d('2026-12-24')), '22 to 24 Dec')
    assert.equal(formatSpan(d('2026-12-30'), d('2027-01-02')), '30 Dec 2026 to 2 Jan 2027', 'across a year: both years')
    assert.equal(formatSpan(d('2026-11-28'), d('2026-12-02')), '28 Nov to 2 Dec')
  })

  it('writes the year only when it is not the year being looked at', () => {
    assert.equal(formatSpan(d('2026-12-22'), d('2026-12-24'), 2026), '22 to 24 Dec')
    assert.equal(formatSpan(d('2027-01-05'), d('2027-01-07'), 2026), '5 to 7 Jan 2027')
    assert.equal(formatSpan(d('2027-01-05'), d('2027-01-05'), 2026), '5 Jan 2027')
    assert.equal(formatSpan(d('2026-12-22'), d('2026-12-22'), 2026), '22 Dec')
    assert.equal(formatSpan(d('2027-02-26'), d('2027-03-02'), 2026), '26 Feb to 2 Mar 2027')
  })

  it('reads a reversed pair as the same span', () => {
    assert.equal(formatSpan(d('2026-12-24'), d('2026-12-22')), '22 to 24 Dec')
  })
})

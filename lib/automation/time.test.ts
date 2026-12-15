import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { underMachineZone } from './machine-zone'
import {
  addDaysToKey, dayHeading, dayKeyInZone, dayKeyOfLocal, durationWords, formatInZone, hasPassed, isKnownZone, parseInstant, relativePast, startOfDayUtc,
  zoneDisplayName, zoneOrUniversal,
} from './time'

/**
 * Every expected string below was written by hand and checked against Python's zoneinfo (a different implementation of the time-zone database), not copied from this
 * file's output: the daylight-saving days of New York, London and Lord Howe (whose clock moves by half an hour), a zone 5:45 ahead, and an instant that is one day in India
 * and the day before in New York.
 */

describe('parseInstant', () => {
  it('reads ISO text with Z, with an offset, and without a zone (which is UTC, because the ledgers write it so)', () => {
    assert.equal(parseInstant('2026-12-18T10:30:00Z')?.toISOString(), '2026-12-18T10:30:00.000Z')
    assert.equal(parseInstant('2026-12-18T16:00:00+05:30')?.toISOString(), '2026-12-18T10:30:00.000Z')
    assert.equal(parseInstant('2026-12-18T16:00:00+0530')?.toISOString(), '2026-12-18T10:30:00.000Z')
    assert.equal(parseInstant('2026-12-18T06:00:00-04:30')?.toISOString(), '2026-12-18T10:30:00.000Z')
    assert.equal(parseInstant('2026-12-09 11:19:00')?.toISOString(), '2026-12-09T11:19:00.000Z', 'the database writes a space and no zone')
    assert.equal(parseInstant('2026-12-09 11:19:00.123')?.toISOString(), '2026-12-09T11:19:00.123Z')
    assert.equal(parseInstant('2026-12-09')?.toISOString(), '2026-12-09T00:00:00.000Z')
  })

  it('does not read a zoneless time in the zone of the machine it runs on', () => {
    // The whole point: new Date('2026-12-09 11:19:00') would use the machine's zone. This must not, whatever that zone is. `underMachineZone` fails when the machine's zone
    // did not really change, so this cannot pass for the wrong reason, and a version of parseInstant that handed the text to `Date` fails it.
    underMachineZone(() => {
      assert.equal(parseInstant('2026-12-09 11:19:00')?.toISOString(), '2026-12-09T11:19:00.000Z')
      assert.notEqual(new Date('2026-12-09 11:19:00').toISOString(), '2026-12-09T11:19:00.000Z', 'the machine really is somewhere else: Date would have been wrong')
    })
  })

  it('says null for what names no moment, including impossible dates', () => {
    for (const bad of [null, undefined, '', 'soon', '18/12/2026', '2026-13-01', '2026-02-30', '2026-12-18T25:00:00Z', '2026-12-18T10:61:00Z']) {
      assert.equal(parseInstant(bad as string | null | undefined), null, String(bad))
    }
    assert.equal(parseInstant('2028-02-29')?.toISOString(), '2028-02-29T00:00:00.000Z', 'a real leap day')
    assert.equal(parseInstant('2027-02-29'), null)
  })
})

describe('zones', () => {
  it('names the zone with no offset "Universal time" and leaves every other name alone', () => {
    for (const name of ['UTC', 'utc', 'Etc/UTC', 'Zulu']) assert.equal(zoneDisplayName(name), 'Universal time', name)
    assert.equal(zoneDisplayName('Asia/Kolkata'), 'Asia/Kolkata')
  })

  it('falls back to Universal time, never to the browser, for a missing or unknown zone', () => {
    assert.equal(isKnownZone('America/New_York'), true)
    assert.equal(isKnownZone('Not/AZone'), false)
    assert.equal(isKnownZone(''), false)
    assert.equal(isKnownZone(null), false)
    assert.equal(zoneOrUniversal('Not/AZone'), 'UTC')
    assert.equal(zoneOrUniversal(undefined), 'UTC')
    assert.equal(zoneOrUniversal(' Asia/Kolkata '), 'Asia/Kolkata')
  })
})

describe('formatInZone', () => {
  it('writes an instant in the zone it is given and names the zone, as the server labels do', () => {
    assert.equal(formatInZone('2026-12-18T10:30:00Z', 'Asia/Kolkata'), 'Fri 18 Dec 2026, 4:00 PM (Asia/Kolkata)')
    assert.equal(formatInZone('2026-12-18T10:30:00Z', 'Asia/Kathmandu'), 'Fri 18 Dec 2026, 4:15 PM (Asia/Kathmandu)', 'a zone 5 hours 45 minutes ahead')
  })

  it('is the same wherever the machine is: the answer is the zone given, and the machine\'s own hour would have been a different one', () => {
    underMachineZone(() => {
      assert.equal(formatInZone('2026-12-18T10:30:00Z', 'Asia/Kolkata'), 'Fri 18 Dec 2026, 4:00 PM (Asia/Kolkata)')
      assert.notEqual(new Date('2026-12-18T10:30:00Z').getHours(), 16, 'the machine\'s own clock does not read 4 PM, so an answer taken from it would show')
    })
  })

  it('follows daylight saving in New York: the clock jumps from 1:59 AM to 3:00 AM', () => {
    assert.equal(formatInZone('2026-03-08T06:59:59Z', 'America/New_York'), 'Sun 8 Mar 2026, 1:59 AM (America/New_York)')
    assert.equal(formatInZone('2026-03-08T07:00:00Z', 'America/New_York'), 'Sun 8 Mar 2026, 3:00 AM (America/New_York)')
  })

  it('shows 1:30 AM twice on the night the clocks go back, for two different instants', () => {
    assert.equal(formatInZone('2026-11-01T05:30:00Z', 'America/New_York'), 'Sun 1 Nov 2026, 1:30 AM (America/New_York)')
    assert.equal(formatInZone('2026-11-01T06:30:00Z', 'America/New_York'), 'Sun 1 Nov 2026, 1:30 AM (America/New_York)')
  })

  it('follows London, and Lord Howe whose daylight saving is half an hour', () => {
    assert.equal(formatInZone('2026-03-29T00:59:59Z', 'Europe/London'), 'Sun 29 Mar 2026, 12:59 AM (Europe/London)')
    assert.equal(formatInZone('2026-03-29T01:00:00Z', 'Europe/London'), 'Sun 29 Mar 2026, 2:00 AM (Europe/London)')
    assert.equal(formatInZone('2026-04-05T13:29:59Z', 'Australia/Lord_Howe'), 'Sun 5 Apr 2026, 11:59 PM (Australia/Lord_Howe)')
    assert.equal(formatInZone('2026-04-05T13:30:00Z', 'Australia/Lord_Howe'), 'Mon 6 Apr 2026, 12:00 AM (Australia/Lord_Howe)')
  })

  it('writes midnight as 12:00 AM and noon as 12:00 PM', () => {
    assert.equal(formatInZone('2026-12-18T00:00:00Z', 'UTC', { zoneName: false }), 'Fri 18 Dec 2026, 12:00 AM')
    assert.equal(formatInZone('2026-12-18T12:00:00Z', 'UTC', { zoneName: false }), 'Fri 18 Dec 2026, 12:00 PM')
  })

  it('can leave out the time or the zone name, and uses an ordinary space before AM and PM', () => {
    assert.equal(formatInZone('2026-12-18T10:30:00Z', 'Asia/Kolkata', { time: false }), 'Fri 18 Dec 2026 (Asia/Kolkata)')
    assert.equal(formatInZone('2026-12-18T10:30:00Z', 'Asia/Kolkata', { time: false, zoneName: false }), 'Fri 18 Dec 2026')
    assert.ok(!/[  ]/.test(formatInZone('2026-12-18T10:30:00Z', 'Asia/Kolkata') as string), 'no narrow or non-breaking space')
  })

  it('says Universal time, by name, for an unknown zone and for UTC, instead of using the browser', () => {
    assert.equal(formatInZone('2026-12-18T10:30:00Z', 'Not/AZone'), 'Fri 18 Dec 2026, 10:30 AM (Universal time)')
    assert.equal(formatInZone('2026-12-18T10:30:00Z', 'UTC'), 'Fri 18 Dec 2026, 10:30 AM (Universal time)')
  })

  it('is null for a value that names no moment', () => {
    assert.equal(formatInZone(null, 'Asia/Kolkata'), null)
    assert.equal(formatInZone('later', 'Asia/Kolkata'), null)
  })
})

describe('the day an instant belongs to', () => {
  it('differs between India and New York for one instant: 20:00 UTC is already tomorrow in India', () => {
    assert.equal(dayKeyInZone('2026-12-18T20:00:00Z', 'Asia/Kolkata'), '2026-12-19')
    assert.equal(dayKeyInZone('2026-12-18T20:00:00Z', 'America/New_York'), '2026-12-18')
    assert.equal(dayKeyInZone('2026-12-18T00:00:00Z', 'Asia/Kolkata'), '2026-12-18')
    assert.equal(dayKeyInZone('2026-12-18T00:00:00Z', 'America/New_York'), '2026-12-17')
  })

  it('reads the organisation\'s own day straight from the server\'s `local` text, whatever the offset', () => {
    assert.equal(dayKeyOfLocal('2026-12-19T01:30:00+05:30'), '2026-12-19')
    assert.equal(dayKeyOfLocal('2026-12-18T15:00:00-05:00'), '2026-12-18')
    assert.equal(dayKeyOfLocal('2026-12-18'), '2026-12-18')
    assert.equal(dayKeyOfLocal(null), null)
    assert.equal(dayKeyOfLocal('tomorrow'), null)
  })

  it('moves a day key by calendar days over month, year and leap-day boundaries', () => {
    assert.equal(addDaysToKey('2026-12-31', 1), '2027-01-01')
    assert.equal(addDaysToKey('2027-01-01', -1), '2026-12-31')
    assert.equal(addDaysToKey('2028-02-28', 1), '2028-02-29')
    assert.equal(addDaysToKey('2027-02-28', 1), '2027-03-01')
    assert.equal(addDaysToKey('2026-03-08', 0), '2026-03-08')
  })

  it('heads a day "Today", "Yesterday", or by date (with the year only when it is not this year)', () => {
    assert.equal(dayHeading('2026-12-18', '2026-12-18'), 'Today')
    assert.equal(dayHeading('2026-12-17', '2026-12-18'), 'Yesterday')
    assert.equal(dayHeading('2026-12-31', '2027-01-01'), 'Yesterday', 'across the new year')
    assert.equal(dayHeading('2026-12-14', '2026-12-18'), 'Mon 14 Dec')
    assert.equal(dayHeading('2026-12-14', '2027-01-02'), 'Mon 14 Dec 2026')
  })

  it('writes the full date, never "Today", when today is not known', () => {
    assert.equal(dayHeading('2026-12-18', null), 'Fri 18 Dec 2026')
  })
})

describe('relativePast', () => {
  const now = new Date('2026-12-18T10:30:00Z')

  it('says just now for under a minute, and for a time a few minutes ahead: the clocks may disagree by that much, and the run is not in the future', () => {
    assert.equal(relativePast('2026-12-18T10:29:30Z', now, 'Asia/Kolkata'), 'just now')
    assert.equal(relativePast('2026-12-18T10:30:00Z', now, 'Asia/Kolkata'), 'just now')
    assert.equal(relativePast('2026-12-18T10:33:00Z', now, 'Asia/Kolkata'), 'just now', 'three minutes ahead')
    assert.equal(relativePast('2026-12-18T10:35:00Z', now, 'Asia/Kolkata'), 'just now', 'exactly five minutes ahead is still within what two clocks can differ by')
  })

  it('does not say "just now" for a time that is really ahead: it gives the date instead, and never "ago"', () => {
    assert.equal(relativePast('2026-12-18T10:36:00Z', now, 'Asia/Kolkata'), 'on Fri 18 Dec 2026', 'six minutes ahead is not a clock difference')
    assert.equal(relativePast('2026-12-19T10:30:00Z', now, 'Asia/Kolkata'), 'on Sat 19 Dec 2026')
    assert.equal(relativePast('2026-12-25T10:30:00Z', now, 'UTC'), 'on Fri 25 Dec 2026', 'a week ahead')
    assert.ok(!/ago|just now/.test(relativePast('2027-01-30T10:30:00Z', now, 'UTC')))
  })

  it('counts minutes and hours, rounding down so it never overstates', () => {
    assert.equal(relativePast('2026-12-18T10:29:00Z', now, 'UTC'), '1 minute ago')
    assert.equal(relativePast('2026-12-18T10:15:00Z', now, 'UTC'), '15 minutes ago')
    assert.equal(relativePast('2026-12-18T09:30:00Z', now, 'UTC'), '1 hour ago')
    assert.equal(relativePast('2026-12-18T08:31:00Z', now, 'UTC'), '1 hour ago')
    assert.equal(relativePast('2026-12-18T08:30:00Z', now, 'UTC'), '2 hours ago')
    assert.equal(relativePast('2026-12-17T11:30:00Z', now, 'UTC'), '23 hours ago')
  })

  it('decides "yesterday" by the organisation\'s calendar, so one instant can be yesterday in New York and two days ago in India', () => {
    const later = new Date('2026-12-19T20:00:00Z')
    const at = '2026-12-18T18:00:00Z'
    assert.equal(relativePast(at, later, 'America/New_York'), 'yesterday')
    assert.equal(relativePast(at, later, 'Asia/Kolkata'), '2 days ago')
  })

  it('does not call a time on the SAME calendar day "yesterday" on a 25-hour day: the clocks went back in New York on 1 November 2026', () => {
    // That day runs from 04:00 UTC to 05:00 UTC the next day. 00:15 on it is 24 hours 15 minutes before 11:30 PM on it: more than a day, and still today.
    const lateThatDay = new Date('2026-11-02T04:30:00Z')
    assert.equal(relativePast('2026-11-01T04:15:00Z', lateThatDay, 'America/New_York'), '24 hours ago')
    assert.equal(relativePast('2026-11-01T04:00:00Z', lateThatDay, 'America/New_York'), '24 hours ago', 'the very first minute of the day')
  })

  it('still says "yesterday" for the day before, and "2 days ago" for the day before that, by the calendar of the zone', () => {
    const lateThatDay = new Date('2026-11-02T04:30:00Z')
    assert.equal(relativePast('2026-11-01T03:00:00Z', lateThatDay, 'America/New_York'), 'yesterday', '11 PM on 31 October')
    assert.equal(relativePast('2026-10-31T03:00:00Z', lateThatDay, 'America/New_York'), '2 days ago')
  })

  it('counts days up to a week, then gives the date', () => {
    assert.equal(relativePast('2026-12-15T10:30:00Z', now, 'UTC'), '3 days ago')
    assert.equal(relativePast('2026-12-12T10:30:00Z', now, 'UTC'), '6 days ago')
    assert.equal(relativePast('2026-12-11T10:30:00Z', now, 'UTC'), 'on Fri 11 Dec 2026')
    assert.equal(relativePast('2026-11-02T10:30:00Z', now, 'Asia/Kolkata'), 'on Mon 2 Nov 2026')
  })

  it('says it does not know for a value that names no moment', () => {
    assert.equal(relativePast(null, now, 'UTC'), 'at an unknown time')
  })
})

describe('hasPassed', () => {
  it('is true only for an instant before now', () => {
    const now = new Date('2026-12-18T10:30:00Z')
    assert.equal(hasPassed('2026-12-18T10:29:59Z', now), true)
    assert.equal(hasPassed('2026-12-18T10:30:01Z', now), false)
    assert.equal(hasPassed(null, now), false)
  })
})

describe('startOfDayUtc', () => {
  it('is local midnight written as UTC: 18:30 the evening before in India, 18:15 in Nepal', () => {
    const now = new Date('2026-12-18T10:30:00Z')
    assert.equal(startOfDayUtc('Asia/Kolkata', now), '2026-12-17T18:30:00Z')
    assert.equal(startOfDayUtc('Asia/Kathmandu', now), '2026-12-17T18:15:00Z')
    assert.equal(startOfDayUtc('UTC', now), '2026-12-18T00:00:00Z')
  })

  it('takes "today" in the zone given, not the machine\'s: at 20:00 UTC it is already the 19th in India', () => {
    const now = new Date('2026-12-18T20:00:00Z')
    assert.equal(startOfDayUtc('Asia/Kolkata', now), '2026-12-18T18:30:00Z')
    assert.equal(startOfDayUtc('America/New_York', now), '2026-12-18T05:00:00Z')
  })

  it('counts days back as calendar days: 7 days is today and the 6 before it', () => {
    const now = new Date('2026-12-18T10:30:00Z')
    assert.equal(startOfDayUtc('Asia/Kolkata', now, 6), '2026-12-11T18:30:00Z')
    assert.equal(startOfDayUtc('Asia/Kolkata', now, 29), '2026-11-18T18:30:00Z')
  })

  it('finds the real start of a 23-hour day (New York, 8 March 2026) and of the day after it', () => {
    assert.equal(startOfDayUtc('America/New_York', new Date('2026-03-08T15:00:00Z')), '2026-03-08T05:00:00Z')
    assert.equal(startOfDayUtc('America/New_York', new Date('2026-03-09T15:00:00Z')), '2026-03-09T04:00:00Z')
    assert.equal(startOfDayUtc('America/New_York', new Date('2026-03-09T15:00:00Z'), 1), '2026-03-08T05:00:00Z', 'one day back from the day after')
  })

  it('finds the real start of a 25-hour day (New York, 1 November 2026) and of the day after it', () => {
    assert.equal(startOfDayUtc('America/New_York', new Date('2026-11-01T15:00:00Z')), '2026-11-01T04:00:00Z')
    assert.equal(startOfDayUtc('America/New_York', new Date('2026-11-02T15:00:00Z')), '2026-11-02T05:00:00Z')
  })

  it('finds the start of a day across a half-hour daylight-saving change (Lord Howe)', () => {
    assert.equal(startOfDayUtc('Australia/Lord_Howe', new Date('2026-04-05T03:00:00Z')), '2026-04-04T13:00:00Z')
    assert.equal(startOfDayUtc('Australia/Lord_Howe', new Date('2026-04-06T03:00:00Z')), '2026-04-05T13:30:00Z')
  })

  it('finds the first real instant of a day whose midnight does not exist (Havana, 8 March 2026: 00:00 jumps to 01:00)', () => {
    assert.equal(startOfDayUtc('America/Havana', new Date('2026-03-08T15:00:00Z')), '2026-03-08T05:00:00Z')
    assert.equal(startOfDayUtc('America/Havana', new Date('2026-03-07T15:00:00Z')), '2026-03-07T05:00:00Z')
  })

  it('uses Universal time for a zone it does not know', () => {
    assert.equal(startOfDayUtc('Not/AZone', new Date('2026-12-18T10:30:00Z')), '2026-12-18T00:00:00Z')
  })
})

describe('durationWords', () => {
  it('says how long in whole units, and "under a second" below one second', () => {
    assert.equal(durationWords(0), 'under a second')
    assert.equal(durationWords(412), 'under a second')
    assert.equal(durationWords(1000), '1 second')
    assert.equal(durationWords(3400), '3 seconds')
    assert.equal(durationWords(60_000), '1 minute')
    assert.equal(durationWords(125_000), '2 minutes 5 seconds')
    assert.equal(durationWords(3_600_000), '1 hour')
    assert.equal(durationWords(3_900_000), '1 hour 5 minutes')
  })

  it('is null when there is no length to say', () => {
    assert.equal(durationWords(null), null)
    assert.equal(durationWords(undefined), null)
    assert.equal(durationWords(-5), null)
    assert.equal(durationWords(Number.NaN), null)
  })
})
